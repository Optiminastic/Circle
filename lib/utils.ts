/** Small shared helpers used across services. */

import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merge Tailwind class names, resolving conflicts (used by shadcn/ui components). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export const todayISO = (): string => new Date().toISOString().split('T')[0];

export const nowISO = (): string => new Date().toISOString();

/** Capitalise the first letter of a string (e.g. job titles), leaving the rest. */
export const capitalizeFirst = (s: string): string =>
  s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

/** Short display id for records whose id is not a cross-system key (assets,
 *  credentials, embedded log entries). NOT safe for a record whose id is the
 *  primary key of its own table: it draws at random with no uniqueness check,
 *  so a collision silently overwrites an existing row. Employee, candidate,
 *  interview and job ids come from `allocateEmployeeCode()` /
 *  `allocateCandidateCode()` / `allocateInterviewCode()` / `allocateJobCode()`
 *  (Postgres sequences) instead — see lib/api/employee-codes.ts and
 *  lib/api/resource-codes.ts. */
export const randomId = (prefix: string, span = 900, base = 100): string =>
  `${prefix}-${Math.floor(base + Math.random() * span)}`;

/** Unguessable id for public links (e.g. test invites): PREFIX-XXXXXXXXXXXX. */
export const randomToken = (prefix: string): string =>
  `${prefix}-${(Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 8)).toUpperCase()}`;

/** CTC is stored as a bare number string ("2", "2.3") — some candidates type
 *  the full annual figure in rupees (e.g. "500000") instead of LPA ("5")
 *  since the field is free text — no real LPA is ever >= 1000, so normalize
 *  anything that large down to LPA. Returns null if nothing numeric is found. */
export const parseCtcLpa = (value: string | undefined): number | null => {
  const v = (value ?? '').trim();
  if (!v) return null;
  const match = v.match(/[\d.]+/);
  if (!match) return null;
  let num = parseFloat(match[0]);
  if (!Number.isFinite(num)) return null;
  if (num >= 1000) num = num / 100000;
  return num;
};

/** Formats a stored CTC value as "X LPA", normalizing scale via `parseCtcLpa`
 *  (see there for why). Falls back to the raw string if nothing numeric is
 *  found — some older/manual entries already say "12 LPA" as free text. */
export const formatCtc = (value: string | undefined): string => {
  const v = (value ?? '').trim();
  if (!v) return '—';
  const num = parseCtcLpa(value);
  if (num === null) return /lpa/i.test(v) ? v : `${v} LPA`;
  const formatted = Number.isInteger(num) ? `${num}` : num.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  return `${formatted} LPA`;
};
