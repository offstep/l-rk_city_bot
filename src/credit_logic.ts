export type CreditTermDays = 7 | 14 | 30;

export type CreditTerms = {
  days: CreditTermDays;
  interestRate: number;
  installmentOffsets: number[];
};

export type LoanInstallmentPlan = {
  installmentNo: number;
  amountDue: bigint;
  dueAt: Date;
};

const TERMS: Record<CreditTermDays, CreditTerms> = {
  7: { days: 7, interestRate: 6, installmentOffsets: [7] },
  14: { days: 14, interestRate: 10, installmentOffsets: [7, 14] },
  30: { days: 30, interestRate: 16, installmentOffsets: [7, 14, 21, 30] },
};

export function resolveCreditTerms(days: number): CreditTerms | null {
  return days === 7 || days === 14 || days === 30 ? TERMS[days] : null;
}

export function calculateCreditLimit(level: number, reputation: number): bigint {
  if (level < 3) return 0n;
  const score = 10_000 + Math.max(0, level - 3) * 5_000 + Math.max(0, reputation) * 500;
  return BigInt(Math.min(100_000, score));
}

export function calculateTotalDue(principal: bigint, interestRate: number): bigint {
  if (principal <= 0n || interestRate < 0 || interestRate > 100) throw new Error("Invalid loan terms");
  return principal + principal * BigInt(interestRate) / 100n;
}

export function buildInstallmentPlan(totalDue: bigint, terms: CreditTerms, startAt: Date): LoanInstallmentPlan[] {
  if (totalDue <= 0n) throw new Error("Loan total must be positive");
  const count = BigInt(terms.installmentOffsets.length);
  const base = totalDue / count;
  let allocated = 0n;
  return terms.installmentOffsets.map((offset, index) => {
    const amountDue = index === terms.installmentOffsets.length - 1 ? totalDue - allocated : base;
    allocated += amountDue;
    return {
      installmentNo: index + 1,
      amountDue,
      dueAt: new Date(startAt.getTime() + offset * 86_400_000),
    };
  });
}

export function calculateLatePenalty(
  unpaidAmount: bigint,
  overdueDays: number,
  daysAlreadyCharged: number,
  penaltyAlreadyCharged: bigint,
  installmentAmount: bigint,
): bigint {
  const newDays = Math.max(0, Math.floor(overdueDays) - Math.floor(daysAlreadyCharged));
  if (unpaidAmount <= 0n || newDays <= 0) return 0n;
  const cap = installmentAmount * 25n / 100n;
  const room = cap > penaltyAlreadyCharged ? cap - penaltyAlreadyCharged : 0n;
  if (room <= 0n) return 0n;
  const assessed = (unpaidAmount * BigInt(newDays) + 99n) / 100n;
  return assessed < room ? assessed : room;
}
