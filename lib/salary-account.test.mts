/**
 * The salary account form must refuse what Avora's sync would drop.
 *
 * Run with `pnpm test` (Node's built-in runner - no test dependency).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSalaryAccount, maskAccountNumber } from './salary-account.ts';

const good = { holderName: ' Vinmesh K ', bankName: 'Kotak Mahindra Bank', accountNumber: '1234 5678 90', ifsc: 'kkbk0000958' };

test('cleans a valid account', () => {
  const result = checkSalaryAccount(good);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.account.accountNumber, '1234567890');
    assert.equal(result.account.ifsc, 'KKBK0000958');
    assert.equal(result.account.holderName, 'Vinmesh K');
  }
});

test('refuses a short or non-numeric account number', () => {
  assert.equal(checkSalaryAccount({ ...good, accountNumber: '12345' }).ok, false);
  assert.equal(checkSalaryAccount({ ...good, accountNumber: '12AB5678' }).ok, false);
});

test('refuses a malformed IFSC and blank names', () => {
  assert.equal(checkSalaryAccount({ ...good, ifsc: 'KKBK958' }).ok, false);
  assert.equal(checkSalaryAccount({ ...good, holderName: '  ' }).ok, false);
});

test('masks all but the last four digits', () => {
  assert.equal(maskAccountNumber('1234567890'), '•••• 7890');
});
