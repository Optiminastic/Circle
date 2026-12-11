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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Candidate } from '@/types';
import { useHrIdentity } from '@/features/employees/hooks';
import { emailTemplateById } from '@/lib/email-templates-catalog';
import {
  useEmailTemplateOverrides,
  resolveTemplate,
  renderTemplate,
} from '@/features/email-templates/hooks';

export type CultureFitMode = 'Online' | 'Offline';

export interface SendCultureFitResult {
  mode: CultureFitMode;
  /** Internal/HR recipient — always sent, for both modes. */
  to: string;
  subject: string;
  body: string;
  /** Only present (and only sent) when mode is 'Online'. */
  candidateEmail?: string;
  candidateSubject?: string;
  candidateBody?: string;
  /** Optional call slot, ISO-ish `datetime-local` value — only meaningful (and
   *  only shown to the candidate) when mode is 'Online'. */
  callAt?: string;
}

interface SendCultureFitModalProps {
  candidate: Candidate;
  /** The candidate-facing public link (already generated). */
  testUrl: string;
  onClose: () => void;
  onConfirm: (result: SendCultureFitResult) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_INTERNAL_TO = 'hr2@optiminastic.com';

const formatCallAt = (value: string): string => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

/** Collapse the blank line(s) left behind when an optional template line
 *  (e.g. {{call_time_note}}) renders to ''. */
const tidy = (text: string) => text.replace(/\n{3,}/g, '\n\n').trim();

/**
 * Compose-then-handoff sheet for the culture-fit follow-up. HR first picks
 * whether the follow-up is Online or Offline:
 *  - Offline: one email, to an internal "To" address (defaults to HR) — the
 *    candidate is never emailed.
 *  - Online: that same internal email, PLUS a separate email to the
 *    candidate (with the public link and an optional call-slot note).
 */
export function SendCultureFitModal({ candidate, testUrl, onClose, onConfirm }: SendCultureFitModalProps) {
  const position = candidate.appliedRole || candidate.department || 'the role';
  const hr = useHrIdentity();
  const [mode, setMode] = useState<CultureFitMode>('Offline');
  const [sending, setSending] = useState(false);

  const { data: overrides } = useEmailTemplateOverrides();

  /* ---------------------------- internal email ---------------------------- */
  const [to, setTo] = useState(DEFAULT_INTERNAL_TO);
  const internalTemplateDef = emailTemplateById('culture_fit_invite_internal');

  const internalComposedSubject = useMemo(() => {
    if (!internalTemplateDef) return '';
    const { subject: tpl } = resolveTemplate(internalTemplateDef, overrides);
    return renderTemplate(tpl, { candidate_name: candidate.fullName, role: position });
  }, [internalTemplateDef, overrides, candidate.fullName, position]);

  const internalComposedBody = useMemo(() => {
    if (!internalTemplateDef) return '';
    const { body: tpl } = resolveTemplate(internalTemplateDef, overrides);
    return tidy(
      renderTemplate(tpl, {
        candidate_name: candidate.fullName,
        role: position,
        test_url: testUrl,
        mode,
        hr_signoff: hr.signoff,
      }),
    );
  }, [internalTemplateDef, overrides, candidate.fullName, position, testUrl, mode, hr.signoff]);

  const [subject, setSubject] = useState(internalComposedSubject);
  const [body, setBody] = useState(internalComposedBody);
  const [internalEdited, setInternalEdited] = useState(false);
  useEffect(() => {
    if (!internalEdited) {
      setSubject(internalComposedSubject);
      setBody(internalComposedBody);
    }
  }, [internalComposedSubject, internalComposedBody, internalEdited]);

  /* ---------------------------- candidate email (Online only) ---------------------------- */
  const [candidateEmail, setCandidateEmail] = useState(candidate.email || '');
  const [callAt, setCallAt] = useState('');
  const candidateTemplateDef = emailTemplateById('culture_fit_invite');

  const callTimeNote = useMemo(() => {
    const formatted = callAt ? formatCallAt(callAt) : '';
    return formatted ? `We will call you on ${formatted} to discuss the next steps.\n` : '';
  }, [callAt]);

  const candidateComposedSubject = useMemo(() => {
    if (!candidateTemplateDef) return '';
    const { subject: tpl } = resolveTemplate(candidateTemplateDef, overrides);
    return renderTemplate(tpl, { candidate_name: candidate.fullName, role: position });
  }, [candidateTemplateDef, overrides, candidate.fullName, position]);

  const candidateComposedBody = useMemo(() => {
    if (!candidateTemplateDef) return '';
    const { body: tpl } = resolveTemplate(candidateTemplateDef, overrides);
    return tidy(
      renderTemplate(tpl, {
        candidate_name: candidate.fullName,
        role: position,
        test_url: testUrl,
        call_time_note: callTimeNote,
        hr_signoff: hr.signoff,
      }),
    );
  }, [candidateTemplateDef, overrides, candidate.fullName, position, testUrl, callTimeNote, hr.signoff]);

  const [candidateSubject, setCandidateSubject] = useState(candidateComposedSubject);
  const [candidateBody, setCandidateBody] = useState(candidateComposedBody);
  const [candidateEdited, setCandidateEdited] = useState(false);
  useEffect(() => {
    if (!candidateEdited) {
      setCandidateSubject(candidateComposedSubject);
      setCandidateBody(candidateComposedBody);
    }
  }, [candidateComposedSubject, candidateComposedBody, candidateEdited]);

  const internalError = !to.trim()
    ? 'A recipient email is required.'
    : !EMAIL_RE.test(to.trim())
      ? 'Please enter a valid email address.'
      : null;

  const candidateError =
    mode === 'Online'
      ? !candidateEmail.trim()
        ? 'Candidate email is required.'
        : !EMAIL_RE.test(candidateEmail.trim())
          ? 'Please enter a valid email address.'
          : null
      : null;

  const error = internalError || candidateError;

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
            <Label className="text-[11px] font-medium text-gray-600">Follow-up type</Label>
            <Select value={mode} onValueChange={v => setMode(v as CultureFitMode)}>
              <SelectTrigger className="mt-1 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Offline">Offline — in person</SelectItem>
                <SelectItem value="Online">Online — candidate is called</SelectItem>
              </SelectContent>
            </Select>
            <p className="mt-1 text-[11px] text-gray-500">
              {mode === 'Offline'
                ? "Offline: only the recipient below is emailed — the candidate isn't emailed."
                : 'Online: the recipient below AND the candidate are both emailed.'}
            </p>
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

          <div className="space-y-3 rounded-md border border-line bg-surface-sunken/50 p-3">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-gray-500">
              Recipient (always sent)
            </p>

            <div>
              <Label htmlFor="cf-to" className="text-[11px] font-medium text-gray-600">
                To <span className="text-accent-600">*</span>
              </Label>
              <Input
                id="cf-to"
                type="email"
                value={to}
                onChange={e => setTo(e.target.value)}
                placeholder={DEFAULT_INTERNAL_TO}
                className="mt-1"
              />
            </div>

            <div>
              <Label htmlFor="cf-subject" className="text-[11px] font-medium text-gray-600">
                Subject
              </Label>
              <Input
                id="cf-subject"
                value={subject}
                onChange={e => {
                  setInternalEdited(true);
                  setSubject(e.target.value);
                }}
                className="mt-1"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="cf-body" className="text-[11px] font-medium text-gray-600">
                  Message
                </Label>
                {internalEdited && (
                  <button
                    type="button"
                    onClick={() => {
                      setInternalEdited(false);
                      setSubject(internalComposedSubject);
                      setBody(internalComposedBody);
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
                  setInternalEdited(true);
                  setBody(e.target.value);
                }}
                rows={8}
                className="mt-1 font-mono text-[12px] leading-relaxed"
              />
            </div>
          </div>

          {mode === 'Online' && (
            <div className="space-y-3 rounded-md border border-line bg-surface-sunken/50 p-3">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-gray-500">
                Candidate email
              </p>

              <div>
                <Label htmlFor="cf-candidate-email" className="text-[11px] font-medium text-gray-600">
                  Candidate email <span className="text-accent-600">*</span>
                </Label>
                <Input
                  id="cf-candidate-email"
                  type="email"
                  value={candidateEmail}
                  onChange={e => setCandidateEmail(e.target.value)}
                  placeholder="candidate@email.com"
                  className="mt-1"
                />
              </div>

              <div>
                <Label htmlFor="cf-call-at" className="text-[11px] font-medium text-gray-600">
                  Call date &amp; time <span className="text-gray-400">(optional)</span>
                </Label>
                <Input
                  id="cf-call-at"
                  type="datetime-local"
                  value={callAt}
                  onChange={e => setCallAt(e.target.value)}
                  className="mt-1"
                />
                <p className="mt-1 text-[11px] text-gray-500">
                  {callAt
                    ? 'Mentioned in the candidate email below.'
                    : "Left blank — the candidate email won't mention a call time."}
                </p>
              </div>

              <div>
                <Label htmlFor="cf-candidate-subject" className="text-[11px] font-medium text-gray-600">
                  Subject (to the candidate)
                </Label>
                <Input
                  id="cf-candidate-subject"
                  value={candidateSubject}
                  onChange={e => {
                    setCandidateEdited(true);
                    setCandidateSubject(e.target.value);
                  }}
                  className="mt-1"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="cf-candidate-body" className="text-[11px] font-medium text-gray-600">
                    Message (to the candidate)
                  </Label>
                  {candidateEdited && (
                    <button
                      type="button"
                      onClick={() => {
                        setCandidateEdited(false);
                        setCandidateSubject(candidateComposedSubject);
                        setCandidateBody(candidateComposedBody);
                      }}
                      className="text-[10px] font-semibold text-accent-600 hover:underline"
                    >
                      Reset to template
                    </button>
                  )}
                </div>
                <Textarea
                  id="cf-candidate-body"
                  value={candidateBody}
                  onChange={e => {
                    setCandidateEdited(true);
                    setCandidateBody(e.target.value);
                  }}
                  rows={9}
                  className="mt-1 font-mono text-[12px] leading-relaxed"
                />
              </div>
            </div>
          )}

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
                onConfirm({
                  mode,
                  to: to.trim(),
                  subject: subject.trim(),
                  body,
                  ...(mode === 'Online'
                    ? {
                        candidateEmail: candidateEmail.trim(),
                        candidateSubject: candidateSubject.trim(),
                        candidateBody,
                        callAt: callAt || undefined,
                      }
                    : {}),
                });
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
