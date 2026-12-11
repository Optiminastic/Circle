'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Send, Link2 } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetBody,
  SheetFooter,
} from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Candidate } from '@/types';
import { useHrIdentity } from '@/features/employees/hooks';
import { emailTemplateById } from '@/lib/email-templates-catalog';
import {
  useEmailTemplateOverrides,
  resolveTemplate,
  renderTemplate,
} from '@/features/email-templates/hooks';

export interface SendCultureFitResult {
  to: string;
  subject: string;
  body: string;
}

interface SendCultureFitModalProps {
  candidate: Candidate;
  /** The candidate-facing public link (already generated). */
  testUrl: string;
  onClose: () => void;
  onConfirm: (result: SendCultureFitResult) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** To/Subject/Body compose sheet for the culture-fit questionnaire invite —
 *  same compose-then-handoff pattern as SendTestModal, just without the MCQ /
 *  take-home branching this doesn't need. */
export function SendCultureFitModal({ candidate, testUrl, onClose, onConfirm }: SendCultureFitModalProps) {
  const position = candidate.appliedRole || candidate.department || 'the role';
  const hr = useHrIdentity();
  const [to, setTo] = useState(candidate.email || '');
  const [sending, setSending] = useState(false);

  const { data: overrides } = useEmailTemplateOverrides();
  const templateDef = emailTemplateById('culture_fit_invite');

  const composed = useMemo(() => {
    if (!templateDef) return '';
    const { body: tpl } = resolveTemplate(templateDef, overrides);
    return renderTemplate(tpl, {
      candidate_name: candidate.fullName,
      role: position,
      test_url: testUrl,
      hr_signoff: hr.signoff,
    });
  }, [templateDef, overrides, candidate.fullName, position, testUrl, hr.signoff]);

  const composedSubject = useMemo(() => {
    if (!templateDef) return '';
    const { subject: tpl } = resolveTemplate(templateDef, overrides);
    return renderTemplate(tpl, { candidate_name: candidate.fullName, role: position });
  }, [templateDef, overrides, candidate.fullName, position]);

  const [subject, setSubject] = useState(composedSubject);
  const [body, setBody] = useState(composed);
  const [edited, setEdited] = useState(false);
  useEffect(() => {
    if (!edited) {
      setSubject(composedSubject);
      setBody(composed);
    }
  }, [composed, composedSubject, edited]);

  const error = !to.trim()
    ? 'Candidate email is required.'
    : !EMAIL_RE.test(to.trim())
      ? 'Please enter a valid email address.'
      : null;

  return (
    <Sheet open onOpenChange={o => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-2xl">
        <SheetHeader className="text-left">
          <SheetTitle className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-gray-900">
            <Send size={15} className="text-accent-600" /> Send Culture-fit Questionnaire
          </SheetTitle>
          <SheetDescription>
            {candidate.fullName} · {position}
          </SheetDescription>
        </SheetHeader>

        <SheetBody className="space-y-4 text-xs">
          <div>
            <Label htmlFor="cf-to" className="text-[11px] font-medium text-gray-600">
              Candidate email <span className="text-accent-600">*</span>
            </Label>
            <Input
              id="cf-to"
              type="email"
              value={to}
              onChange={e => setTo(e.target.value)}
              placeholder="candidate@email.com"
              className="mt-1"
            />
          </div>

          <div>
            <Label className="flex items-center gap-1 text-[11px] font-medium text-gray-600">
              <Link2 size={12} /> Questionnaire link
            </Label>
            <a
              href={testUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 block truncate rounded-sm border border-input bg-secondary/40 px-3 py-2 text-sm text-accent-600 hover:underline"
            >
              {testUrl}
            </a>
            <p className="mt-1 text-[11px] text-gray-500">
              Untimed — no proctoring. Valid for 48 hours from the moment you hit Send.
            </p>
          </div>

          <div>
            <Label htmlFor="cf-subject" className="text-[11px] font-medium text-gray-600">
              Subject
            </Label>
            <Input
              id="cf-subject"
              value={subject}
              onChange={e => setSubject(e.target.value)}
              className="mt-1"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <Label htmlFor="cf-body" className="text-[11px] font-medium text-gray-600">
                Message
              </Label>
              {edited && (
                <button
                  type="button"
                  onClick={() => {
                    setEdited(false);
                    setBody(composed);
                  }}
                  className="text-[10px] font-semibold text-accent-600 hover:underline"
                >
                  Reset to template
                </button>
              )}
            </div>
            <Textarea
              id="cf-body"
              value={body}
              onChange={e => {
                setEdited(true);
                setBody(e.target.value);
              }}
              rows={11}
              className="mt-1 font-mono text-[12px] leading-relaxed"
            />
          </div>

          {error && (
            <p className="rounded-sm border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-600">
              {error}
            </p>
          )}
        </SheetBody>

        <SheetFooter className="justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={sending}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!!error || sending}
            onClick={async () => {
              setSending(true);
              try {
                onConfirm({ to: to.trim(), subject: subject.trim(), body });
              } finally {
                setSending(false);
              }
            }}
          >
            <Send size={14} /> {sending ? 'Preparing…' : 'Send'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export default SendCultureFitModal;
