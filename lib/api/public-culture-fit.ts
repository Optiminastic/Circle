/**
 * Public (no-login) culture-fit questionnaire actions. The invite token is the
 * credential; the link is time-boxed (48h), enforced server-side — an
 * expired/bad token returns 410/404 from both routes below.
 *
 * Unlike the IQ/assessment flow nothing here is graded — HR reads the
 * answers themselves — so there is no answer key to withhold and no score to
 * return.
 */
import { http } from '@/lib/http/client';
import type { CultureFitSection } from '@/types';

export interface PublicCultureFit {
  id: string;
  status: string;
  candidateName?: string;
  position?: string;
  expiresAt?: string | null;
  submittedAt?: string | null;
  sections: CultureFitSection[];
}

export const getCultureFitInvite = (token: string) =>
  http.get<PublicCultureFit>(`/public/culture-fit/${encodeURIComponent(token)}`);

/**
 * Submit answers. `answers` maps question id -> the chosen option text (choice)
 * or the typed text (text). Throws (409) if already submitted, (410) if the
 * link has expired.
 */
export const submitCultureFit = (token: string, answers: Record<string, string>) =>
  http.post<{ ok: boolean; status: string }>(
    `/public/culture-fit/${encodeURIComponent(token)}/submit`,
    { answers },
  );
