'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Plus, Trash2, ChevronDown, HeartHandshake, X, Star, Save, Loader2, Check, AlertTriangle } from 'lucide-react';
import { useToast } from '@/components/Toaster';
import { Button } from '@/components/ui/button';
import { blankCultureFitQuestion, blankCultureFitSection } from '@/lib/question-banks';
import type { CultureFitQuestion, CultureFitSection } from '@/types';
import { useCultureFitBank, useSaveCultureFitBank } from '@/features/question-banks/hooks';

const inputCls =
  'w-full rounded-md border border-line bg-surface-hover px-3 py-2 text-sm text-gray-900 transition focus:border-accent-400 focus:bg-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500';

const EXAMPLE_SECTIONS = ['Accountability', 'Candour', 'Resilience'];

/**
 * Single shared culture-fit bank (like IQ). HR creates topic sections freely
 * (e.g. Accountability, Candour, Resilience) and adds any number of choice or
 * free-text questions inside each one. Sent to a candidate after the physical
 * interview; answers are read by HR, never auto-scored.
 */
export function CultureFitQuestionEditor() {
  const toast = useToast();
  const { data: bank, isSuccess, isError: loadFailed } = useCultureFitBank();
  const save = useSaveCultureFitBank();
  const [sections, setSections] = useState<CultureFitSection[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  // Flip "loaded" (and so unlock Save) once the initial fetch settles,
  // whether it succeeded or failed — a permanently-unreachable backend must
  // not permanently disable Save with no explanation (HR can still try to
  // save and get a clear "Save failed" instead of a dead button).
  useEffect(() => {
    if (loaded || (!isSuccess && !loadFailed)) return;
    const seeded = bank?.sections ?? [];
    setSections(seeded);
    setOpen(Object.fromEntries(seeded.map(s => [s.id, true])));
    setLoaded(true);
  }, [isSuccess, loadFailed, bank, loaded]);

  // Debounced autosave to the backend — still runs on every edit, but a
  // failure (e.g. the backend being unreachable) is no longer silent, and
  // "Save" below lets HR force it immediately instead of waiting/guessing.
  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => {
      save.mutate(sections, {
        onError: () => toast.error('Could not save — your changes are not stored yet. Check your connection and try Save again.'),
      });
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections, loaded]);

  const saveNow = () => {
    save.mutate(sections, {
      onError: () => toast.error('Could not save — your changes are not stored yet. Check your connection and try again.'),
    });
  };

  const addSection = () => {
    const section = blankCultureFitSection(`CFS-${Date.now()}`);
    setSections(prev => [...prev, section]);
    setOpen(o => ({ ...o, [section.id]: true }));
  };

  const renameSection = (id: string, name: string) =>
    setSections(prev => prev.map(s => (s.id === id ? { ...s, name } : s)));

  const setSectionDescription = (id: string, description: string) =>
    setSections(prev => prev.map(s => (s.id === id ? { ...s, description } : s)));

  const removeSection = (id: string) => {
    setSections(prev => prev.filter(s => s.id !== id));
    toast.info('Section removed.');
  };

  const patchQuestions = (sectionId: string, fn: (qs: CultureFitQuestion[]) => CultureFitQuestion[]) =>
    setSections(prev =>
      prev.map(s => (s.id === sectionId ? { ...s, questions: fn(s.questions) } : s)),
    );

  const addQuestion = (sectionId: string) =>
    patchQuestions(sectionId, qs => [...qs, blankCultureFitQuestion(`CFQ-${Date.now()}`)]);

  const removeQuestion = (sectionId: string, id: string) =>
    patchQuestions(sectionId, qs => qs.filter(q => q.id !== id));

  const setQuestionText = (sectionId: string, id: string, text: string) =>
    patchQuestions(sectionId, qs => qs.map(q => (q.id === id ? { ...q, text } : q)));

  const setQuestionType = (sectionId: string, id: string, type: 'choice' | 'text' | 'rating') =>
    patchQuestions(sectionId, qs =>
      qs.map(q => (q.id === id ? { ...q, type, options: type === 'choice' ? (q.options?.length ? q.options : ['', '']) : undefined } : q)),
    );

  const setOption = (sectionId: string, id: string, idx: number, value: string) =>
    patchQuestions(sectionId, qs =>
      qs.map(q => {
        if (q.id !== id) return q;
        const options = [...(q.options ?? [])];
        options[idx] = value;
        return { ...q, options };
      }),
    );

  const addOption = (sectionId: string, id: string) =>
    patchQuestions(sectionId, qs =>
      qs.map(q => (q.id === id ? { ...q, options: [...(q.options ?? []), ''] } : q)),
    );

  const removeOption = (sectionId: string, id: string, idx: number) =>
    patchQuestions(sectionId, qs =>
      qs.map(q =>
        q.id === id ? { ...q, options: (q.options ?? []).filter((_, i) => i !== idx) } : q,
      ),
    );

  const totalQuestions = sections.reduce((n, s) => n + s.questions.length, 0);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/question-library"
            aria-label="Back to Question Library"
            title="Back to Question Library"
            className="shrink-0 text-gray-500 transition hover:text-accent-600"
          >
            <ArrowLeft size={18} />
          </Link>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-accent-50 text-accent-600">
            <HeartHandshake size={18} />
          </span>
          <h2 className="font-display text-base font-bold tracking-tight text-gray-900">
            Culture-fit Questions
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-surface-sunken px-3 py-1 font-mono text-[11px] font-semibold text-gray-600">
            {sections.length} section{sections.length === 1 ? '' : 's'} · {totalQuestions} question
            {totalQuestions === 1 ? '' : 's'}
          </span>
          {save.isPending ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500">
              <Loader2 size={13} className="animate-spin" /> Saving…
            </span>
          ) : save.isError ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600">
              <AlertTriangle size={13} /> Save failed
            </span>
          ) : save.isSuccess ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
              <Check size={13} /> Saved
            </span>
          ) : null}
          <Button size="sm" variant="outline" onClick={saveNow} disabled={!loaded || save.isPending} title="Save now">
            <Save /> Save
          </Button>
          <Button size="sm" onClick={addSection} title="Add a new topic section">
            <Plus /> Add section
          </Button>
        </div>
      </div>

      <p className="mx-auto w-full max-w-3xl text-[11px] text-gray-500">
        Create as many topic sections as you like — for example {EXAMPLE_SECTIONS.join(', ')} — and add
        choice or free-text questions inside each one. Sent to the candidate after the physical interview;
        HR reads the answers, nothing is auto-scored.
      </p>

      {loadFailed && (
        <div className="mx-auto flex w-full max-w-3xl items-center gap-2 rounded-md border border-red-100 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-600">
          <AlertTriangle size={14} className="shrink-0" />
          Couldn&apos;t load the saved culture-fit bank from the server. Any existing sections may not be
          shown, and Save is likely to fail until this is fixed — check your connection or try again later.
        </div>
      )}

      {sections.length === 0 ? (
        <div className="mx-auto w-full max-w-3xl rounded-md border border-dashed border-line bg-surface-sunken/60 py-10 text-center">
          <p className="text-[12px] text-gray-500">No sections yet — add the first one above.</p>
        </div>
      ) : (
        <div className="mx-auto w-full max-w-3xl space-y-4">
          {sections.map(section => {
            const isOpen = open[section.id] ?? true;
            return (
              <div
                key={section.id}
                className="overflow-hidden rounded-md border border-line bg-surface shadow-2xs"
              >
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setOpen(o => ({ ...o, [section.id]: !isOpen }))}
                    aria-expanded={isOpen}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <ChevronDown
                      size={16}
                      className={`shrink-0 text-gray-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                    <input
                      value={section.name}
                      onClick={e => e.stopPropagation()}
                      onChange={e => renameSection(section.id, e.target.value)}
                      placeholder="Section name — e.g. Accountability"
                      className="w-full min-w-0 bg-transparent text-[13px] font-bold text-gray-900 outline-none placeholder:font-normal placeholder:text-gray-400"
                    />
                  </button>
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-full bg-surface-hover px-2.5 py-0.5 font-mono text-[10px] font-semibold text-gray-600">
                      {section.questions.length}
                    </span>
                    <button
                      onClick={() => removeSection(section.id)}
                      title="Delete this section"
                      aria-label="Delete section"
                      className="shrink-0 rounded-sm p-1.5 text-gray-400 transition hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="space-y-2.5 border-t border-line-hover px-4 py-3">
                    <textarea
                      value={section.description ?? ''}
                      onChange={e => setSectionDescription(section.id, e.target.value)}
                      placeholder="Section description (optional) — shown to the candidate above these questions"
                      rows={1}
                      className={inputCls}
                    />
                    {section.questions.length === 0 ? (
                      <p className="py-2 text-center text-[11px] text-gray-500">
                        No questions yet — add the first one below.
                      </p>
                    ) : (
                      section.questions.map((q, i) => (
                        <div
                          key={q.id}
                          className="space-y-2.5 rounded-md border border-line bg-surface-sunken p-3"
                        >
                          <div className="flex items-start gap-2">
                            <span className="mt-2 w-5 shrink-0 text-right font-mono text-[11px] font-bold text-accent-700">
                              {i + 1}.
                            </span>
                            <textarea
                              value={q.text}
                              onChange={e => setQuestionText(section.id, q.id, e.target.value)}
                              placeholder="Enter the question"
                              rows={1}
                              className={inputCls}
                            />
                            <select
                              value={q.type}
                              onChange={e =>
                                setQuestionType(section.id, q.id, e.target.value as 'choice' | 'text' | 'rating')
                              }
                              className="mt-0.5 shrink-0 rounded-md border border-line bg-surface px-2 py-1.5 text-[11px] font-semibold text-gray-700 outline-none"
                              title="Answer type"
                            >
                              <option value="rating">Rating (1–5)</option>
                              <option value="text">Text</option>
                              <option value="choice">Choice</option>
                            </select>
                            <button
                              onClick={() => removeQuestion(section.id, q.id)}
                              title="Delete this question"
                              aria-label="Delete question"
                              className="mt-1 shrink-0 rounded-sm p-1.5 text-gray-400 transition hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>

                          {q.type === 'rating' && (
                            <div className="flex items-center gap-1 pl-7 text-gray-300">
                              {[1, 2, 3, 4, 5].map(n => (
                                <Star key={n} size={14} className="fill-surface-hover text-line-stronger" />
                              ))}
                              <span className="ml-1.5 text-[11px] font-medium text-gray-500">
                                Candidate rates this 1–5
                              </span>
                            </div>
                          )}

                          {q.type === 'choice' && (
                            <div className="space-y-1.5 pl-7">
                              {(q.options ?? []).map((opt, idx) => (
                                <div key={idx} className="flex items-center gap-2">
                                  <input
                                    value={opt}
                                    onChange={e => setOption(section.id, q.id, idx, e.target.value)}
                                    placeholder={`Option ${idx + 1}`}
                                    className={inputCls}
                                  />
                                  {(q.options?.length ?? 0) > 2 && (
                                    <button
                                      onClick={() => removeOption(section.id, q.id, idx)}
                                      title="Remove this option"
                                      aria-label="Remove option"
                                      className="shrink-0 rounded-sm p-1 text-gray-400 transition hover:bg-red-50 hover:text-red-600"
                                    >
                                      <X size={14} />
                                    </button>
                                  )}
                                </div>
                              ))}
                              <button
                                onClick={() => addOption(section.id, q.id)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-700 hover:text-accent-800"
                              >
                                <Plus size={12} /> Add option
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}

                    <div className="flex justify-center pt-1">
                      <button
                        onClick={() => addQuestion(section.id)}
                        className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface px-3 py-1.5 text-[12px] font-semibold text-gray-700 transition hover:bg-surface-hover"
                      >
                        <Plus size={14} /> Add question
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default CultureFitQuestionEditor;
