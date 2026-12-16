'use client';

import React, { useState } from 'react';
import { Landmark, CheckCircle2 } from 'lucide-react';
import { useOnboardingEmails } from '@/features/onboarding/hooks';
import {
  checkSalaryAccount,
  DEFAULT_SALARY_BANK,
  DEFAULT_SALARY_IFSC,
  maskAccountNumber,
  type SalaryAccountInput,
} from '@/lib/salary-account';
import type { SalaryAccountDetails } from '@/types';
import { useToast } from './Toaster';

const inputCls =
  'w-full rounded-sm border border-line bg-surface px-2.5 py-1.5 text-[12px] text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500';
const labelCls = 'mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-gray-500';

/**
 * The company salary account for this joiner: whether it is open, and its
 * details.
 *
 * Beside the stepper rather than a step in it: opening the account is the
 * bank's timeline, and it must never hold up onboarding. Saved details reach
 * Avora on its next sync and become the person's salary account there; until
 * then Avora pays into the personal account they gave Circle.
 */
export function SalaryAccountCard({
  candidateId,
  candidateName,
  createdAt,
  account,
}: {
  candidateId: string;
  candidateName: string;
  createdAt: string | null | undefined;
  account: SalaryAccountDetails | null | undefined;
}) {
  const [editing, setEditing] = useState(false);
  const first = candidateName.split(' ')[0] || 'this joiner';

  return (
    <div className="rounded-lg border border-line bg-surface p-4 shadow-2xs">
      <div className="mb-1.5 flex items-center gap-1.5">
        <Landmark size={13} className="text-accent-600" />
        <h4 className="text-xs font-bold text-gray-900">Salary account</h4>
      </div>
      {editing ? (
        <SalaryAccountForm
          candidateId={candidateId}
          start={account ?? null}
          candidateName={candidateName}
          onDone={() => setEditing(false)}
        />
      ) : (
        <SalaryAccountSummary
          first={first}
          createdAt={createdAt}
          account={account ?? null}
          candidateId={candidateId}
          onEdit={() => setEditing(true)}
        />
      )}
    </div>
  );
}

function SalaryAccountSummary({
  first,
  createdAt,
  account,
  candidateId,
  onEdit,
}: {
  first: string;
  createdAt: string | null | undefined;
  account: SalaryAccountDetails | null;
  candidateId: string;
  onEdit: () => void;
}) {
  const toast = useToast();
  const { setSalaryAccountCreated } = useOnboardingEmails();

  if (!createdAt) {
    return (
      <>
        <p className="mb-3 text-[11px] leading-relaxed text-gray-500">
          Has the company salary account been opened for {first}? Until it is, Avora pays salary
          into the personal account they gave here.
        </p>
        <button
          type="button"
          onClick={onEdit}
          className="w-full cursor-pointer rounded-md bg-accent-600 py-2 text-xs font-semibold text-white transition hover:bg-accent-700"
        >
          Add salary account details
        </button>
      </>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-start gap-1.5 rounded-md bg-emerald-50 px-2.5 py-2 text-[11px] text-emerald-700">
        <CheckCircle2 size={13} className="mt-px shrink-0" />
        <span>Created {new Date(createdAt).toLocaleDateString()} · goes to Avora on the next sync</span>
      </div>
      {account ? (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
          <Detail label="Holder" value={account.holderName} />
          <Detail label="Bank" value={account.bankName} />
          <Detail label="Account" value={maskAccountNumber(account.accountNumber)} />
          <Detail label="IFSC" value={account.ifsc} />
        </dl>
      ) : (
        <p className="text-[11px] text-amber-700">
          Marked created, but no details yet - add them so Avora can pay into it.
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onEdit}
          className="flex-1 cursor-pointer rounded-md border border-line py-1.5 text-[11px] font-medium text-gray-700 transition hover:bg-surface-hover"
        >
          {account ? 'Edit details' : 'Add details'}
        </button>
        <button
          type="button"
          disabled={setSalaryAccountCreated.isPending}
          onClick={() =>
            setSalaryAccountCreated.mutate(
              { candidateId, created: false },
              {
                onSuccess: () => toast.success('Marked as not created yet.'),
                onError: () => toast.error('Could not save that - try again.'),
              },
            )
          }
          className="cursor-pointer rounded-md px-2 py-1.5 text-[11px] font-medium text-gray-500 transition hover:bg-surface-hover disabled:opacity-60"
        >
          Not created
        </button>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-gray-500">{label}</dt>
      <dd className="font-medium text-gray-900">{value || '—'}</dd>
    </div>
  );
}

function SalaryAccountForm({
  candidateId,
  candidateName,
  start,
  onDone,
}: {
  candidateId: string;
  candidateName: string;
  start: SalaryAccountDetails | null;
  onDone: () => void;
}) {
  const toast = useToast();
  const { saveSalaryAccount } = useOnboardingEmails();
  const [form, setForm] = useState<SalaryAccountInput>({
    holderName: start?.holderName ?? candidateName,
    bankName: start?.bankName ?? DEFAULT_SALARY_BANK,
    accountNumber: start?.accountNumber ?? '',
    ifsc: start?.ifsc ?? DEFAULT_SALARY_IFSC,
  });
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof SalaryAccountInput) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(prev => ({ ...prev, [key]: e.target.value }));

  const save = () => {
    const checked = checkSalaryAccount(form);
    if ('error' in checked) {
      setError(checked.error);
      return;
    }
    setError(null);
    saveSalaryAccount.mutate(
      { candidateId, account: checked.account },
      {
        onSuccess: () => {
          toast.success('Salary account saved. Avora picks it up on its next sync.');
          onDone();
        },
        onError: () => toast.error('Could not save the salary account - try again.'),
      },
    );
  };

  return (
    <div className="space-y-2.5">
      <label className="block">
        <span className={labelCls}>Account holder</span>
        <input className={inputCls} value={form.holderName} onChange={set('holderName')} />
      </label>
      <label className="block">
        <span className={labelCls}>Bank</span>
        <input className={inputCls} value={form.bankName} onChange={set('bankName')} />
      </label>
      <label className="block">
        <span className={labelCls}>Account number</span>
        <input
          className={inputCls}
          inputMode="numeric"
          autoComplete="off"
          value={form.accountNumber}
          onChange={set('accountNumber')}
          placeholder="6-20 digits"
        />
      </label>
      <label className="block">
        <span className={labelCls}>IFSC</span>
        <input className={inputCls} value={form.ifsc} onChange={set('ifsc')} />
      </label>
      {error && <p className="text-[11px] text-red-600">{error}</p>}
      <div className="flex gap-2 pt-1">
        <button
          type="button"
          disabled={saveSalaryAccount.isPending}
          onClick={save}
          className="flex-1 cursor-pointer rounded-md bg-accent-600 py-2 text-xs font-semibold text-white transition hover:bg-accent-700 disabled:opacity-60"
        >
          {saveSalaryAccount.isPending ? 'Saving…' : 'Save salary account'}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="cursor-pointer rounded-md border border-line px-3 py-2 text-xs font-medium text-gray-600 transition hover:bg-surface-hover"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
