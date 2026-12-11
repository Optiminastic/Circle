'use client';

import React, { useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

/** One entry per resettable pipeline step, in stepper order. */
export const RESETTABLE_STEPS: { label: string; hint: string }[] = [
  { label: 'Screening', hint: 'HR screening notes and fit-rating override.' },
  { label: 'HR Call', hint: 'The HR call record and any scheduled call.' },
  { label: 'Interview Schedule', hint: 'Cancels the scheduled interview.' },
  { label: 'IQ Test', hint: 'IQ test invites and results.' },
  { label: 'Assessment', hint: 'Assessment / assignment invites and results.' },
  { label: 'Physical Interview', hint: 'Interviewer feedback and grading.' },
  { label: 'Culture-fit', hint: 'The culture-fit questionnaire invite and answers.' },
  { label: 'Decision', hint: 'The final hiring decision.' },
];

export interface ResetCandidateStepsModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (labels: string[]) => void;
  busy?: boolean;
  /** Which steps currently have anything recorded — steps with nothing to
   *  reset are shown disabled instead of hidden, so the list stays stable. */
  hasData: Record<string, boolean>;
}

export function ResetCandidateStepsModal({
  open,
  onClose,
  onConfirm,
  busy = false,
  hasData,
}: ResetCandidateStepsModalProps) {
  const [selected, setSelected] = useState<string[]>([]);

  // Start from a clean slate every time the modal opens, rather than carrying
  // over a selection from the previous open.
  const handleOpenChange = (next: boolean) => {
    if (!next) {
      onClose();
      setSelected([]);
    }
  };

  const toggle = (label: string, checked: boolean) => {
    setSelected(prev => (checked ? [...prev, label] : prev.filter(l => l !== label)));
  };

  const resettable = RESETTABLE_STEPS.filter(s => hasData[s.label]);
  const allSelected = resettable.length > 0 && selected.length === resettable.length;

  const toggleAll = (checked: boolean) => {
    setSelected(checked ? resettable.map(s => s.label) : []);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RotateCcw size={16} className="text-red-600" /> Reset candidate steps
          </DialogTitle>
          <DialogDescription>
            Pick one or more steps to clear. Each selected step's recorded data is removed and the
            step goes back to not-done — this cannot be undone.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {resettable.length > 1 && (
            <label className="flex items-center gap-2 border-b border-line-soft pb-2 text-[12px] font-semibold text-gray-700">
              <Checkbox checked={allSelected} onCheckedChange={v => toggleAll(Boolean(v))} />
              Select all
            </label>
          )}
          <div className="max-h-[360px] space-y-1 overflow-y-auto">
            {RESETTABLE_STEPS.map(step => {
              const disabled = !hasData[step.label];
              const checked = selected.includes(step.label);
              return (
                <label
                  key={step.label}
                  className={`flex items-start gap-2.5 rounded-md border p-2.5 transition ${
                    disabled
                      ? 'cursor-not-allowed border-line-soft bg-surface-sunken/50 opacity-60'
                      : checked
                        ? 'cursor-pointer border-accent-400 bg-accent-50/60'
                        : 'cursor-pointer border-line-soft hover:border-accent-300'
                  }`}
                >
                  <Checkbox
                    className="mt-0.5"
                    checked={checked}
                    disabled={disabled}
                    onCheckedChange={v => toggle(step.label, Boolean(v))}
                  />
                  <span className="min-w-0">
                    <Label className="cursor-pointer text-[12.5px] font-semibold text-gray-800">
                      {step.label}
                    </Label>
                    <p className="text-[11px] text-gray-500">
                      {disabled ? 'Nothing recorded yet.' : step.hint}
                    </p>
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => onConfirm(selected)}
            disabled={busy || selected.length === 0}
          >
            {busy ? (
              <>
                <Loader2 size={13} className="animate-spin" /> Resetting…
              </>
            ) : (
              <>
                <RotateCcw size={13} /> Reset {selected.length > 0 ? `${selected.length} step${selected.length === 1 ? '' : 's'}` : ''}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default ResetCandidateStepsModal;
