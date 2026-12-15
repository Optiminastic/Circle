/**
 * The offer letter's PF and professional tax must match Avora's payroll.
 *
 * Run with `pnpm test` (Node's built-in runner - no test dependency).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthlyPf, professionalTax } from './salary-rules.ts';

test('PF is 12% of Basic', () => {
  assert.equal(monthlyPf(15000), 1800);
  assert.equal(monthlyPf(20000), 2400);
});

test('PF stops at Rs 3,000 once Basic passes Rs 25,000', () => {
  assert.equal(monthlyPf(25000), 3000);
  assert.equal(monthlyPf(40000), 3000);
});

test('a woman earning up to Rs 25,000 a month pays no professional tax', () => {
  assert.deepEqual(professionalTax(25000, true), { monthly: 0, annual: 0 });
  assert.deepEqual(professionalTax(25001, true), { monthly: 200, annual: 2500 });
});

test('everyone else pays Rs 200 a month, Rs 2,500 a year', () => {
  assert.deepEqual(professionalTax(18000, false), { monthly: 200, annual: 2500 });
});
