/**
 * PF and professional tax, as Avora's payroll applies them.
 *
 * The offer letter must show the deductions the payslip will actually take,
 * so these mirror Avora (`be/app/core/payroll.py`, `compute_breakdown` and
 * `professional_tax_for`). Change one, change both.
 *
 * - PF is 12% of Basic, counting Basic only up to Rs 25,000 a month, so it is
 *   never more than Rs 3,000 a month. (The letter used to cap it at Rs 1,800,
 *   the old Rs 15,000 ceiling, which understated PF for anyone above it.)
 * - Professional tax is Rs 200 a month (Rs 300 in February: Rs 2,500 a year),
 *   except a woman earning Rs 25,000 or less a month pays none.
 */

export const PF_RATE = 0.12;
/** 12% of the Rs 25,000 Basic ceiling. */
export const PF_MONTHLY_CAP = 3000;

export const PT_MONTHLY = 200;
/** Rs 200 x 11 + Rs 300 in February. */
export const PT_ANNUAL = 2500;
/** Monthly gross at or below which a woman owes no professional tax. */
export const PT_EXEMPT_UPTO = 25000;

/** Monthly PF on a monthly Basic (employer and employee contribute the same). */
export function monthlyPf(basicMonthly: number): number {
  return Math.min(PF_MONTHLY_CAP, Math.round(basicMonthly * PF_RATE));
}

/**
 * Professional tax for one person, monthly and annual.
 *
 * `female` comes from the letter's salutation ("Ms."). Anything else is
 * charged, as Avora charges when it does not know: a letter must never promise
 * a take-home the payslip will then reduce.
 */
export function professionalTax(
  grossMonthly: number,
  female: boolean,
): { monthly: number; annual: number } {
  if (female && grossMonthly <= PT_EXEMPT_UPTO) return { monthly: 0, annual: 0 };
  return { monthly: PT_MONTHLY, annual: PT_ANNUAL };
}
