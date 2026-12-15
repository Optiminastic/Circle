'use client';

import React, { useRef, useState } from 'react';
import { Select } from './Select';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { FileText, Eye, Pencil, Plus, X, Printer, Loader2, Trash2, AlertTriangle } from 'lucide-react';
import type { Candidate, LetterCompany, OfferLetterData } from '@/types';
import {
  blankOfferLetter,
  computeBreakup,
  formatINRNumber,
  offerBodyContradictsCtc,
  offerLetterFileBaseName,
  renderOfferLetterBody,
} from '@/lib/offer-letter';
import { OPTIMINASTIC_FOOTER, isAltOpti } from '@/lib/letter-company';
import { useCandidates } from '@/features/candidates/hooks';
import { useOnboardingEmails } from '@/features/onboarding/hooks';
import { nowISO } from '@/lib/utils';
import { DatePicker } from '@/components/ui/date-picker';
import { useToast } from './Toaster';
import { OfferLetterPaged } from './OfferLetterPaged';
import { LetterCompanyPicker } from './LetterCompanyPicker';

/** Upper bound for the annual CTC input: ₹1 crore. */
const MAX_ANNUAL_CTC = 10_000_000;

interface OfferLetterCardProps {
  candidateId: string;
  candidateName: string;
  offerLetter?: OfferLetterData;
}

const inputCls =
  'w-full rounded-sm border border-line bg-surface px-2.5 py-1.5 text-[12px] text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500';

export function OfferLetterCard({ candidateId, candidateName, offerLetter }: OfferLetterCardProps) {
  const toast = useToast();
  const { data: candidates = [] } = useCandidates();
  const candidate = candidates.find((c: Candidate) => c.id === candidateId);
  const { saveOfferLetter, deleteOfferLetter } = useOnboardingEmails();

  const [mode, setMode] = useState<'form' | 'preview' | null>(null);
  const [draft, setDraft] = useState<OfferLetterData | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pagesRootRef = useRef<HTMLDivElement>(null);

  // "Create letter" (no offer letter yet) asks which entity's letterhead to use
  // first. "Edit" (pencil, on an existing letter) reopens the form directly —
  // the entity was already chosen at creation time and stays fixed on the letter.
  const openEdit = () => {
    setDraft(offerLetter ?? blankOfferLetter(candidate, candidateName, nowISO()));
    setMode('form');
  };
  const startCreate = (company: LetterCompany) => {
    setDraft(blankOfferLetter(candidate, candidateName, nowISO(), company));
    setMode('form');
    setPickerOpen(false);
  };
  const openPreview = () => {
    setDraft(offerLetter ?? blankOfferLetter(candidate, candidateName, nowISO()));
    setMode('preview');
  };

  const set = <K extends keyof OfferLetterData>(key: K, value: OfferLetterData[K]) =>
    setDraft(d => (d ? { ...d, [key]: value } : d));
  const setNum = (key: keyof OfferLetterData, v: string) => set(key, (Number(v) || 0) as never);
  const setFooterField = (key: keyof NonNullable<OfferLetterData['customFooter']>, value: string) =>
    setDraft(d => (d ? { ...d, customFooter: { ...d.customFooter, [key]: value } } : d));

  const save = () => {
    if (!draft) return;
    saveOfferLetter.mutate(
      { candidateId, offerLetter: { ...draft, updatedAt: nowISO() } },
      {
        onSuccess: () => {
          toast.success('Offer letter saved.');
          setMode('preview');
        },
        onError: () => toast.error('Could not save the offer letter — try again.'),
      },
    );
  };

  const del = () => {
    if (!offerLetter || deleting) return;
    toast.confirm({
      title: 'Delete this offer letter?',
      description: 'The saved offer letter and its details are cleared. This cannot be undone.',
      confirmLabel: 'Delete',
      onConfirm: async () => {
        setDeleting(true);
        try {
          await deleteOfferLetter.mutateAsync(candidateId);
          toast.success('Offer letter deleted.');
        } catch {
          toast.error('Could not delete the offer letter — try again.');
        } finally {
          setDeleting(false);
        }
      },
    });
  };

  const close = () => {
    setMode(null);
    setDraft(null);
  };

  // Print the exact self-paginated A4 pages shown in the preview. Each `.ol-page`
  // is a full A4 (794×1123px @96dpi = 210×297mm) with the header flush at the top
  // and the footer flush at the bottom, so with @page margin 0 they print 1:1.
  const printLetter = () => {
    const root = pagesRootRef.current;
    const pages = root?.querySelectorAll('.ol-page');
    if (!root || !pages || pages.length === 0) {
      toast.error('Preview is still rendering — try again in a moment.');
      return;
    }
    const w = window.open('', 'OFFER_LETTER_PRINT', 'width=900,height=1200');
    if (!w) {
      toast.error('Allow pop-ups to print the offer letter.');
      return;
    }
    const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map(n =>
        n.tagName === 'LINK'
          ? `<link rel="stylesheet" href="${(n as HTMLLinkElement).href}">`
          : n.outerHTML,
      )
      .join('\n');
    const pagesHtml = Array.from(pages)
      .map(p => (p as HTMLElement).outerHTML)
      .join('');
    // The document title becomes the browser's suggested "Save as PDF" filename.
    const fileTitle = offerLetterFileBaseName(draft?.candidateName);
    w.document.write(
      `<!doctype html><html><head><title>${fileTitle}</title>${styles}<style>` +
        `@page { size: A4; margin: 0; }` +
        `* { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }` +
        `html, body { margin: 0 !important; padding: 0 !important; background: #fff; }` +
        `.ol-page { width: 794px !important; height: 1123px !important; position: relative; overflow: hidden; page-break-after: always; break-after: page; }` +
        `.ol-page:last-child { page-break-after: auto; break-after: auto; }` +
        `</style></head><body>${pagesHtml}</body></html>`,
    );
    w.document.close();
    let fired = false;
    const fire = () => {
      if (fired) return;
      fired = true;
      w.focus();
      w.print();
    };
    w.onload = () => setTimeout(fire, 350);
    setTimeout(fire, 2500);
  };

  const iconBtnCls =
    'inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-gray-600 transition hover:bg-surface-sunken';

  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <FileText size={13} className="shrink-0 text-accent-600" />
          <h4 className="truncate text-xs font-bold text-gray-900">Offer letter</h4>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {offerLetter ? (
            <>
              <button onClick={openPreview} title="Preview" aria-label="Preview" className={iconBtnCls}>
                <Eye size={13} />
              </button>
              <button onClick={openEdit} title="Edit" aria-label="Edit" className={iconBtnCls}>
                <Pencil size={13} />
              </button>
              <button
                onClick={del}
                disabled={deleting}
                title="Delete"
                aria-label="Delete"
                className={`${iconBtnCls} border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-60`}
              >
                {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
              </button>
            </>
          ) : (
            <button
              onClick={() => setPickerOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-accent-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-accent-700"
            >
              <Plus size={13} /> Create letter
            </button>
          )}
        </div>
      </div>

      {/* Entity picker — which company's letterhead to issue the letter under */}
      {pickerOpen && (
        <LetterCompanyPicker onPick={startCreate} onClose={() => setPickerOpen(false)} />
      )}

      {/* Form modal */}
      {mode === 'form' && draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={close}>
          <div
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-surface p-6 shadow-xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900">
                {offerLetter ? 'Edit' : 'Create'} offer letter
              </h3>
              <button onClick={close} aria-label="Close" className="rounded p-1 text-gray-400 hover:bg-gray-100">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Salutation">
                  <Select className={inputCls} value={draft.salutation} onChange={e => set('salutation', e.target.value)}>
                    <option value="Mr.">Mr.</option>
                    <option value="Ms.">Ms.</option>
                    <option value="Mx.">Mx.</option>
                  </Select>
                </Field>
                <Field label="Candidate name">
                  <input className={inputCls} value={draft.candidateName} onChange={e => set('candidateName', e.target.value)} />
                </Field>
                <Field label="Role">
                  <input className={inputCls} value={draft.role} onChange={e => set('role', e.target.value)} />
                </Field>
                <Field label="Location">
                  <input className={inputCls} value={draft.location} onChange={e => set('location', e.target.value)} />
                </Field>
                <Field label="Annual CTC (INR)">
                  {/* Capped at ₹1 crore — a higher value is clamped, not accepted. */}
                  <input
                    className={inputCls}
                    type="number"
                    min={0}
                    max={MAX_ANNUAL_CTC}
                    value={draft.ctcAnnual || ''}
                    onChange={e => setNum('ctcAnnual', String(Math.min(Number(e.target.value) || 0, MAX_ANNUAL_CTC)))}
                    placeholder="e.g. 180000"
                  />
                </Field>
                <Field label="Medical insurance (INR)">
                  <input className={inputCls} type="number" min={0} value={draft.medicalInsurance || ''} onChange={e => setNum('medicalInsurance', e.target.value)} />
                </Field>
                <Field label="Joining / start date">
                  <DatePicker value={draft.joiningDate} onChange={v => set('joiningDate', v)} />
                </Field>
                <Field label="Probation period">
                  <input className={inputCls} value={draft.probationPeriod} onChange={e => set('probationPeriod', e.target.value)} placeholder="e.g. six months" />
                </Field>
              </div>

              <div>
                <label className="mb-2.5 flex items-center gap-2 text-[12px] font-medium text-gray-700">
                  <Checkbox
                    checked={Boolean(draft.pfEnabled)}
                    onCheckedChange={checked => set('pfEnabled', checked === true)}
                  />
                  Add PF
                  <span className="font-normal text-gray-400">
                    (12% of Basic, at most ₹3,000 a month, as in Avora - untick for
                    anyone without PF)
                  </span>
                </label>
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-500">
                  CTC breakdown{' '}
                  <span className="font-normal normal-case text-gray-400">
                    (auto-calculated from Annual CTC)
                  </span>
                </p>
                {draft.ctcAnnual ? (
                  <div className="overflow-hidden rounded-md border border-line">
                    <table className="w-full border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-surface-hover font-semibold text-gray-700">
                          <th className="px-2.5 py-1 text-left">Headings</th>
                          <th className="px-2.5 py-1 text-right">Monthly</th>
                          <th className="px-2.5 py-1 text-right">Annual</th>
                        </tr>
                      </thead>
                      <tbody>
                        {computeBreakup(draft).map((r, i) =>
                          r.spacer ? (
                            <tr key={i}>
                              <td colSpan={3} className="py-1">
                                &nbsp;
                              </td>
                            </tr>
                          ) : r.section ? (
                            <tr key={i}>
                              <td colSpan={3} className="px-2.5 py-1 font-bold uppercase text-gray-600">
                                {r.label}
                              </td>
                            </tr>
                          ) : (
                            <tr
                              key={i}
                              className={
                                r.highlight
                                  ? 'bg-accent-50 font-semibold text-accent-800'
                                  : r.strong
                                    ? 'bg-surface-sunken font-semibold text-gray-900'
                                    : 'text-gray-700'
                              }
                            >
                              <td className="px-2.5 py-1">{r.label}</td>
                              <td className="px-2.5 py-1 text-right tabular-nums">
                                ₹{formatINRNumber(r.monthly)}
                              </td>
                              <td className="px-2.5 py-1 text-right tabular-nums">
                                ₹{formatINRNumber(r.annual)}
                              </td>
                            </tr>
                          ),
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="rounded-md bg-surface-muted p-2.5 text-[11px] text-gray-500">
                    Enter the Annual CTC above to auto-generate the full breakdown.
                  </p>
                )}
              </div>

              {/* The wording freezes the moment it is edited, and the CTC table
                  beside it does not - so a letter written before the CTC was
                  entered keeps saying "INR 0/-" with a correct table under it.
                  Said here rather than only in the accordion, which is closed by
                  default and so is exactly where this gets missed. */}
              {offerBodyContradictsCtc(draft) && (
                <div className="flex flex-wrap items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11.5px] font-semibold text-amber-900">
                      The saved wording does not mention the current CTC
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-amber-800">
                      This letter has edited wording, which does not update when the fields above
                      change. The salary sentence may still show an older figure even though the
                      breakdown is correct. Check it under &quot;Letter wording&quot;, or reset it.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => set('customBody', '')}
                    className="shrink-0 rounded-md border border-amber-300 bg-surface px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    Reset wording
                  </button>
                </div>
              )}

              <Accordion type="single" collapsible>
                <AccordionItem value="wording">
                  <AccordionTrigger>Letter wording (advanced)</AccordionTrigger>
                  <AccordionContent>
                    <p className="mb-2 text-[11px] text-gray-500">
                      The exact wording of the letter — everything except the CTC breakdown above, which
                      always stays a computed table. Edit freely and save; once edited, it won&apos;t
                      auto-update if you change the fields above (use &quot;Reset&quot; to regenerate it).
                    </p>
                    <Textarea
                      value={draft.customBody || renderOfferLetterBody(draft)}
                      onChange={e => set('customBody', e.target.value)}
                      className="h-64 resize-none overflow-y-auto font-mono text-[11px] leading-relaxed"
                    />
                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => set('customBody', '')}
                        className="text-[11px] font-semibold text-gray-500 hover:text-gray-700"
                      >
                        Reset to default wording
                      </button>
                    </div>
                  </AccordionContent>
                </AccordionItem>

                {!isAltOpti(draft.company) && (
                <AccordionItem value="footer">
                  <AccordionTrigger>Footer (advanced)</AccordionTrigger>
                  <AccordionContent>
                    <p className="mb-2 text-[11px] text-gray-500">
                      The address/contact/social block printed at the bottom of every page. Leave a
                      field blank to use the default shown as its placeholder — only the fields you
                      fill in here are overridden.
                    </p>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <Field label="Company name">
                        <input
                          className={inputCls}
                          value={draft.customFooter?.companyName || ''}
                          onChange={e => setFooterField('companyName', e.target.value)}
                          placeholder={OPTIMINASTIC_FOOTER.companyName}
                        />
                      </Field>
                      <Field label="Phone">
                        <input
                          className={inputCls}
                          value={draft.customFooter?.phone || ''}
                          onChange={e => setFooterField('phone', e.target.value)}
                          placeholder={OPTIMINASTIC_FOOTER.phone}
                        />
                      </Field>
                      <Field label="Address line 1">
                        <input
                          className={inputCls}
                          value={draft.customFooter?.addressLine1 || ''}
                          onChange={e => setFooterField('addressLine1', e.target.value)}
                          placeholder={OPTIMINASTIC_FOOTER.addressLine1}
                        />
                      </Field>
                      <Field label="Address line 2">
                        <input
                          className={inputCls}
                          value={draft.customFooter?.addressLine2 || ''}
                          onChange={e => setFooterField('addressLine2', e.target.value)}
                          placeholder={OPTIMINASTIC_FOOTER.addressLine2}
                        />
                      </Field>
                      <Field label="Email">
                        <input
                          className={inputCls}
                          value={draft.customFooter?.email || ''}
                          onChange={e => setFooterField('email', e.target.value)}
                          placeholder={OPTIMINASTIC_FOOTER.email}
                        />
                      </Field>
                      <Field label="Website">
                        <input
                          className={inputCls}
                          value={draft.customFooter?.website || ''}
                          onChange={e => setFooterField('website', e.target.value)}
                          placeholder={OPTIMINASTIC_FOOTER.website}
                        />
                      </Field>
                      <Field label="Social handle">
                        <input
                          className={inputCls}
                          value={draft.customFooter?.socialHandle || ''}
                          onChange={e => setFooterField('socialHandle', e.target.value)}
                          placeholder={OPTIMINASTIC_FOOTER.socialHandle}
                        />
                      </Field>
                    </div>
                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => set('customFooter', undefined)}
                        className="text-[11px] font-semibold text-gray-500 hover:text-gray-700"
                      >
                        Reset to default footer
                      </button>
                    </div>
                  </AccordionContent>
                </AccordionItem>
                )}
              </Accordion>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button onClick={close} className="rounded-md border border-line bg-surface px-4 py-2 text-[13px] font-semibold text-gray-600 hover:bg-surface-sunken">
                Cancel
              </button>
              <button onClick={() => setMode('preview')} className="rounded-md border border-line bg-surface px-4 py-2 text-[13px] font-semibold text-gray-700 hover:bg-surface-sunken">
                Preview
              </button>
              <button
                onClick={save}
                disabled={saveOfferLetter.isPending}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-accent-700 disabled:opacity-60"
              >
                {saveOfferLetter.isPending && <Loader2 size={14} className="animate-spin" />}
                Save offer letter
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview modal — self-paginated A4 pages */}
      {mode === 'preview' && draft && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={close}>
          <div className="my-4 w-full max-w-[860px] rounded-lg bg-surface shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <h3 className="text-sm font-bold text-gray-900">Offer letter preview</h3>
              <div className="flex items-center gap-2">
                <button onClick={() => setMode('form')} className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-[11px] font-semibold text-gray-700 hover:bg-surface-sunken">
                  <Pencil size={12} /> Edit
                </button>
                <button onClick={printLetter} className="inline-flex items-center gap-1.5 rounded-md bg-accent-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-accent-700">
                  <Printer size={12} /> Print / Save PDF
                </button>
                <button onClick={close} aria-label="Close" className="rounded p-1 text-gray-400 hover:bg-gray-100">
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="max-h-[80vh] overflow-auto bg-surface-sunken p-4">
              <div className="[&_.ol-page]:mx-auto [&_.ol-page]:mb-4 [&_.ol-page]:shadow-md">
                <OfferLetterPaged data={draft} rootRef={pagesRootRef} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1 text-[11px] font-semibold text-gray-600">
      <span>{label}</span>
      {children}
    </label>
  );
}

export default OfferLetterCard;
