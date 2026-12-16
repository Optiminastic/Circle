/**
 * The company salary account form: defaults and checks.
 *
 * Avora refuses an account number that is not 6-20 digits or an IFSC that is
 * not one (`circle_compensation_sync.py`), so the same checks run here: HR
 * hears about a typo while typing, not when salary fails to go out.
 */

/** Optiminastic's salary accounts are all opened at one Kotak branch. */
export const DEFAULT_SALARY_BANK = 'Kotak Mahindra Bank';
export const DEFAULT_SALARY_IFSC = 'KKBK0000958';

const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export interface SalaryAccountInput {
  holderName: string;
  bankName: string;
  accountNumber: string;
  ifsc: string;
}

/** The cleaned account, or the first thing wrong with it. */
export function checkSalaryAccount(
  input: SalaryAccountInput,
): { ok: true; account: SalaryAccountInput } | { ok: false; error: string } {
  const account = {
    holderName: input.holderName.trim(),
    bankName: input.bankName.trim(),
    accountNumber: input.accountNumber.replace(/\s+/g, ''),
    ifsc: input.ifsc.trim().toUpperCase(),
  };
  if (!account.holderName) return { ok: false, error: 'Enter the account holder name.' };
  if (!account.bankName) return { ok: false, error: 'Enter the bank name.' };
  if (!/^\d{6,20}$/.test(account.accountNumber)) {
    return { ok: false, error: 'The account number should be 6-20 digits.' };
  }
  if (!IFSC.test(account.ifsc)) return { ok: false, error: 'That IFSC is not valid (e.g. KKBK0000958).' };
  return { ok: true, account };
}

/** "•••• 1234" - enough to recognise the account without showing it. */
export function maskAccountNumber(value: string): string {
  return value.length > 4 ? `•••• ${value.slice(-4)}` : value;
}
