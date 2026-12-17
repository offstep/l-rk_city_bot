import test from "node:test";
import assert from "node:assert/strict";
import {
  buildInstallmentPlan,
  calculateCreditLimit,
  calculateLatePenalty,
  calculateTotalDue,
  resolveCreditTerms,
} from "../src/credit_logic.js";

test("credit limit is deterministic and bounded by level and reputation", () => {
  assert.equal(calculateCreditLimit(2, 100), 0n);
  assert.equal(calculateCreditLimit(3, 0), 10_000n);
  assert.equal(calculateCreditLimit(10, 100), 100_000n);
  assert.equal(calculateCreditLimit(3, -50), 10_000n);
});

test("supported terms expose fixed interest and installment dates", () => {
  assert.equal(resolveCreditTerms(7)?.interestRate, 6);
  assert.equal(resolveCreditTerms(14)?.interestRate, 10);
  assert.equal(resolveCreditTerms(30)?.interestRate, 16);
  assert.equal(resolveCreditTerms(10), null);
});

test("interest and installment splitting preserve the exact amount", () => {
  const total = calculateTotalDue(10_000n, 10);
  assert.equal(total, 11_000n);
  const plan = buildInstallmentPlan(total, resolveCreditTerms(14)!, new Date("2026-12-01T00:00:00.000Z"));
  assert.deepEqual(plan.map(x => x.amountDue), [5_500n, 5_500n]);
  assert.deepEqual(plan.map(x => x.dueAt.toISOString()), [
    "2026-12-08T00:00:00.000Z",
    "2026-12-15T00:00:00.000Z",
  ]);
});

test("30-day schedule distributes remainder to final installment", () => {
  const plan = buildInstallmentPlan(10_001n, resolveCreditTerms(30)!, new Date("2026-12-01T00:00:00.000Z"));
  assert.deepEqual(plan.map(x => x.amountDue), [2_500n, 2_500n, 2_500n, 2_501n]);
  assert.equal(plan.reduce((sum, x) => sum + x.amountDue, 0n), 10_001n);
});

test("late fees are idempotent, daily and capped at 25 percent per installment", () => {
  assert.equal(calculateLatePenalty(10_000n, 3, 0, 0n, 10_000n), 300n);
  assert.equal(calculateLatePenalty(10_000n, 3, 2, 0n, 10_000n), 100n);
  assert.equal(calculateLatePenalty(10_000n, 60, 30, 2_400n, 10_000n), 100n);
  assert.equal(calculateLatePenalty(0n, 30, 0, 0n, 10_000n), 0n);
});
