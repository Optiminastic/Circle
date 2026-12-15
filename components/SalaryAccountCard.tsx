'use client';

import React from 'react';
import { Landmark, CheckCircle2 } from 'lucide-react';
import { useOnboardingEmails } from '@/features/onboarding/hooks';
import { useToast } from './Toaster';

/**
 * Whether the company salary account has been opened for this joiner.
 *
 * Deliberately beside the stepper rather than a step in it: opening the
 * account is the bank's timeline, not the joiner's, and it should never hold
 * up onboarding. Avora reads the answer to decide which account payroll pays
 * into until the salary account exists.
 */
export function SalaryAccountCard({
  candidateId,
  candidateName,
  createdAt,
}: {
  candidateId: string;
  candidateName: string;
  createdAt: string | null | undefined;
}) {
  const toast = useToast();
  const { setSalaryAccountCreated } = useOnboardingEmails();
  const created = Boolean(createdAt);
  const first = candidateName.split(' ')[0] || 'this joiner';

  const set = (next: boolean) =>
    setSalaryAccountCreated.mutate(
      { candidateId, created: next },
      {
        onSuccess: () =>
          toast.success(next ? 'Salary account marked as created.' : 'Marked as not created yet.'),
        onError: () => toast.error('Could not save that - try again.'),
      },
    );

  return (
    <div className="rounded-lg border border-line bg-surface p-4 shadow-2xs">
      <div className="mb-1.5 flex items-center gap-1.5">
        <Landmark size={13} className="text-accent-600" />
        <h4 className="text-xs font-bold text-gray-900">Salary account</h4>
      </div>
      <p className="mb-3 text-[11px] leading-relaxed text-gray-500">
        Has the company salary account been opened for {first}? Until it is, Avora pays salary into
        the personal account they gave here.
      </p>

      {created ? (
        <div className="space-y-2">
          <div className="flex items-start gap-1.5 rounded-md bg-emerald-50 px-2.5 py-2 text-[11px] text-emerald-700">
            <CheckCircle2 size={13} className="mt-px shrink-0" />
            <span>Created {new Date(createdAt as string).toLocaleDateString()}</span>
          </div>
          <button
            type="button"
            disabled={setSalaryAccountCreated.isPending}
            onClick={() => set(false)}
            className="w-full cursor-pointer rounded-md border border-line py-1.5 text-[11px] font-medium text-gray-600 transition hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            Mark as not created
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={setSalaryAccountCreated.isPending}
          onClick={() => set(true)}
          className="w-full cursor-pointer rounded-md bg-accent-600 py-2 text-xs font-semibold text-white transition hover:bg-accent-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {setSalaryAccountCreated.isPending ? 'Saving…' : 'Mark salary account created'}
        </button>
      )}
    </div>
  );
}
