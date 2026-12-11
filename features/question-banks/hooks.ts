'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  RoleQuestionBank,
  InterviewBank,
  ScreeningBank,
  IqBank,
  IQ_BANK_ID,
  AssignmentFileBank,
  CultureFitBank,
  CULTURE_FIT_BANK_ID,
} from '@/lib/question-banks';
import type { CultureFitSection } from '@/types';
import type { TestQuestion } from '@/data/test-banks';
import { repositories } from '@/lib/api/repositories';
import { qk } from '@/lib/query/keys';
import { listOps } from '@/lib/query/optimistic';
import { optimisticOptions } from '@/lib/query/mutations';

/**
 * Question-bank persistence — backed by the API/DB (not localStorage), so banks
 * created on one device are visible on every other. Mirrors the jobs/candidates
 * resource hooks. Each role bank is its own record; the IQ bank is a singleton.
 */

/* ------------------------------ Assessment ------------------------------ */
export function useAssessmentBanks() {
  return useQuery({
    queryKey: qk.assessmentBanks.all,
    queryFn: () => repositories.assessmentBanks.list(),
  });
}

export function useAssessmentBankMutations() {
  const qc = useQueryClient();
  const create = useMutation({
    mutationFn: (bank: RoleQuestionBank) => repositories.assessmentBanks.create(bank),
    ...optimisticOptions<RoleQuestionBank, RoleQuestionBank>(qc, qk.assessmentBanks.all, b =>
      listOps.prepend(b),
    ),
  });
  const update = useMutation({
    mutationFn: (bank: RoleQuestionBank) => repositories.assessmentBanks.update(bank.id, bank),
    ...optimisticOptions<RoleQuestionBank, RoleQuestionBank>(qc, qk.assessmentBanks.all, b =>
      listOps.replaceBy(x => x.id === b.id, b),
    ),
  });
  const remove = useMutation({
    mutationFn: (id: string) => repositories.assessmentBanks.remove(id),
    ...optimisticOptions<string, RoleQuestionBank>(qc, qk.assessmentBanks.all, id =>
      listOps.removeBy(x => x.id === id),
    ),
  });
  return { create, update, remove };
}

/* ------------------------------ Interview ------------------------------- */
export function useInterviewBanks() {
  return useQuery({
    queryKey: qk.interviewBanks.all,
    queryFn: () => repositories.interviewBanks.list(),
  });
}

/** History of interview kits sent to interviewers manually from Settings. */
export function useInterviewKitSends() {
  return useQuery({
    queryKey: qk.interviewKitSends.all,
    queryFn: () => repositories.interviewKitSends.list(),
  });
}

export function useInterviewBankMutations() {
  const qc = useQueryClient();
  const create = useMutation({
    mutationFn: (bank: InterviewBank) => repositories.interviewBanks.create(bank),
    ...optimisticOptions<InterviewBank, InterviewBank>(qc, qk.interviewBanks.all, b =>
      listOps.prepend(b),
    ),
  });
  const update = useMutation({
    mutationFn: (bank: InterviewBank) => repositories.interviewBanks.update(bank.id, bank),
    ...optimisticOptions<InterviewBank, InterviewBank>(qc, qk.interviewBanks.all, b =>
      listOps.replaceBy(x => x.id === b.id, b),
    ),
  });
  const remove = useMutation({
    mutationFn: (id: string) => repositories.interviewBanks.remove(id),
    ...optimisticOptions<string, InterviewBank>(qc, qk.interviewBanks.all, id =>
      listOps.removeBy(x => x.id === id),
    ),
  });
  return { create, update, remove };
}

/* ------------------------------ Screening ------------------------------- */
export function useScreeningBanks() {
  return useQuery({
    queryKey: qk.screeningBanks.all,
    queryFn: () => repositories.screeningBanks.list(),
  });
}

export function useScreeningBankMutations() {
  const qc = useQueryClient();
  const create = useMutation({
    mutationFn: (bank: ScreeningBank) => repositories.screeningBanks.create(bank),
    ...optimisticOptions<ScreeningBank, ScreeningBank>(qc, qk.screeningBanks.all, b =>
      listOps.prepend(b),
    ),
  });
  const update = useMutation({
    mutationFn: (bank: ScreeningBank) => repositories.screeningBanks.update(bank.id, bank),
    ...optimisticOptions<ScreeningBank, ScreeningBank>(qc, qk.screeningBanks.all, b =>
      listOps.replaceBy(x => x.id === b.id, b),
    ),
  });
  const remove = useMutation({
    mutationFn: (id: string) => repositories.screeningBanks.remove(id),
    ...optimisticOptions<string, ScreeningBank>(qc, qk.screeningBanks.all, id =>
      listOps.removeBy(x => x.id === id),
    ),
  });
  return { create, update, remove };
}

/* --------------------------------- IQ ----------------------------------- */
/** The single shared IQ bank record (or null if none saved yet). */
export function useIqBank() {
  return useQuery({
    queryKey: qk.iqBank.all,
    queryFn: async (): Promise<IqBank | null> => {
      const all = await repositories.iqBank.list();
      return all.find(b => b.id === IQ_BANK_ID) ?? all[0] ?? null;
    },
  });
}

/** Save the IQ bank (upsert the single record). */
export function useSaveIqBank() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (questions: TestQuestion[]) =>
      repositories.iqBank.create({ id: IQ_BANK_ID, questions }),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.iqBank.all }),
  });
}

/* --------------------------- Assignment files ---------------------------- */
export function useAssignmentBanks() {
  return useQuery({
    queryKey: qk.assignmentBanks.all,
    queryFn: () => repositories.assignmentBanks.list(),
  });
}

export function useAssignmentBankMutations() {
  const qc = useQueryClient();
  const create = useMutation({
    mutationFn: (bank: AssignmentFileBank) => repositories.assignmentBanks.create(bank),
    ...optimisticOptions<AssignmentFileBank, AssignmentFileBank>(qc, qk.assignmentBanks.all, b =>
      listOps.prepend(b),
    ),
  });
  const update = useMutation({
    mutationFn: (bank: AssignmentFileBank) => repositories.assignmentBanks.update(bank.id, bank),
    ...optimisticOptions<AssignmentFileBank, AssignmentFileBank>(qc, qk.assignmentBanks.all, b =>
      listOps.replaceBy(x => x.id === b.id, b),
    ),
  });
  const remove = useMutation({
    mutationFn: (id: string) => repositories.assignmentBanks.remove(id),
    ...optimisticOptions<string, AssignmentFileBank>(qc, qk.assignmentBanks.all, id =>
      listOps.removeBy(x => x.id === id),
    ),
  });
  return { create, update, remove };
}

/* ------------------------------ Culture-fit ------------------------------ */
/** The single shared culture-fit bank record (or null if none saved yet). */
export function useCultureFitBank() {
  return useQuery({
    queryKey: qk.cultureFitBank.all,
    queryFn: async (): Promise<CultureFitBank | null> => {
      const all = await repositories.cultureFitBank.list();
      return all.find(b => b.id === CULTURE_FIT_BANK_ID) ?? all[0] ?? null;
    },
  });
}

/** Save the culture-fit bank (upsert the single record). */
export function useSaveCultureFitBank() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sections: CultureFitSection[]) =>
      repositories.cultureFitBank.create({ id: CULTURE_FIT_BANK_ID, sections }),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.cultureFitBank.all }),
  });
}
