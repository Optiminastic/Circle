'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, AlertTriangle, Loader2, HeartHandshake, Star } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { BRAND } from '@/lib/brand';
import { ApiError } from '@/lib/http/client';
import { getCultureFitInvite, submitCultureFit, type PublicCultureFit } from '@/lib/api/public-culture-fit';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

type Phase = 'loading' | 'ready' | 'expired' | 'not-found' | 'done' | 'error';

export default function CultureFitPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? '';

  const [invite, setInvite] = useState<PublicCultureFit | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    getCultureFitInvite(token)
      .then(r => {
        setInvite(r);
        setPhase(r.status === 'Submitted' ? 'done' : 'ready');
      })
      .catch(e => {
        if (e instanceof ApiError && e.status === 410) setPhase('expired');
        else if (e instanceof ApiError && e.status === 404) setPhase('not-found');
        else setPhase('error');
      });
  }, [token]);

  const allQuestions = (invite?.sections ?? []).flatMap(s => s.questions);
  const canSubmit = allQuestions.length > 0 && allQuestions.every(q => (answers[q.id] ?? '').trim());

  const submit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError('');
    try {
      await submitCultureFit(token, answers);
      setPhase('done');
    } catch (e) {
      if (e instanceof ApiError && e.status === 410) setPhase('expired');
      else setError(e instanceof Error ? e.message : 'Could not submit — please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Shell>
      {phase === 'loading' && (
        <p className="flex items-center gap-2 py-10 text-[13px] text-gray-500">
          <Loader2 size={16} className="animate-spin" /> Loading…
        </p>
      )}

      {phase === 'not-found' && (
        <Notice
          icon={<AlertTriangle className="text-amber-500" size={28} />}
          title="This link is invalid"
          body="Please ask HR for a fresh link."
        />
      )}

      {phase === 'expired' && (
        <Notice
          icon={<AlertTriangle className="text-amber-500" size={28} />}
          title="This link has expired"
          body="Culture-fit links are valid for 48 hours. Please ask HR to resend."
        />
      )}

      {phase === 'error' && (
        <Notice
          icon={<AlertTriangle className="text-amber-500" size={28} />}
          title="Something went wrong"
          body="Please refresh the page, or ask HR for a fresh link."
        />
      )}

      {phase === 'done' && (
        <Notice
          icon={<CheckCircle2 className="text-emerald-500" size={30} />}
          title="Thank you!"
          body="We've received your answers. You can close this page now."
        />
      )}

      {phase === 'ready' && invite && (
        <div className="space-y-7">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-bold text-gray-900">
              <HeartHandshake size={20} className="text-accent-600" /> A few questions about you
            </h1>
            <p className="mt-1 text-[13px] text-gray-500">
              For {invite.candidateName ?? 'you'}{invite.position ? ` · ${invite.position}` : ''}. No time
              limit — answer whenever you're ready.
            </p>
          </div>

          {invite.sections.map(section => (
            <section key={section.id} className="space-y-4 border-t border-line-soft pt-6">
              <div>
                <h2 className="text-[13px] font-bold text-gray-900">{section.name || 'Questions'}</h2>
                {section.description && (
                  <p className="mt-0.5 text-[12px] text-gray-500">{section.description}</p>
                )}
              </div>
              {section.questions.map(q => (
                <div key={q.id}>
                  <Label className="mb-1.5 block text-[12.5px] font-semibold text-gray-700">{q.text}</Label>
                  {q.type === 'rating' ? (
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map(n => {
                        const on = Number(answers[q.id] ?? 0) >= n;
                        return (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setAnswers(a => ({ ...a, [q.id]: String(n) }))}
                            title={`${n} star${n > 1 ? 's' : ''}`}
                            aria-label={`${n} stars`}
                            className="p-0.5"
                          >
                            <Star
                              size={24}
                              className={
                                on
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'fill-transparent text-gray-300 transition hover:text-amber-300'
                              }
                            />
                          </button>
                        );
                      })}
                    </div>
                  ) : q.type === 'choice' ? (
                    <RadioGroup
                      value={answers[q.id] ?? ''}
                      onValueChange={v => setAnswers(a => ({ ...a, [q.id]: v }))}
                      className="space-y-1.5"
                    >
                      {(q.options ?? []).map((opt, idx) => (
                        <label key={idx} className="flex cursor-pointer items-center gap-2 text-[13px] text-gray-700">
                          <RadioGroupItem value={opt} /> {opt}
                        </label>
                      ))}
                    </RadioGroup>
                  ) : (
                    <Textarea
                      value={answers[q.id] ?? ''}
                      onChange={e => setAnswers(a => ({ ...a, [q.id]: e.target.value }))}
                      rows={3}
                      placeholder="Type your answer"
                    />
                  )}
                </div>
              ))}
            </section>
          ))}

          {error && <p className="text-[12px] text-red-600">{error}</p>}

          <button
            onClick={submit}
            disabled={!canSubmit || submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent-600 py-2.5 text-[13px] font-semibold text-white transition hover:bg-accent-700 disabled:opacity-50"
          >
            {submitting && <Loader2 size={16} className="animate-spin" />}
            {submitting ? 'Submitting…' : 'Submit'}
          </button>
        </div>
      )}
    </Shell>
  );
}

/* ------------------------------ chrome ------------------------------ */

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-surface-sunken px-4 py-8">
      <div className="mx-auto w-full max-w-xl">
        <div className="mb-5 flex items-center gap-2">
          <Logo size={26} />
          <span className="text-sm font-bold text-gray-800">{BRAND.name}</span>
        </div>
        <div className="rounded-lg border border-line bg-surface p-5 shadow-sm sm:p-6">{children}</div>
      </div>
    </div>
  );
}

function Notice({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-12 text-center">
      {icon}
      <p className="text-base font-bold text-gray-900">{title}</p>
      <p className="max-w-sm text-[12.5px] text-gray-500">{body}</p>
    </div>
  );
}
