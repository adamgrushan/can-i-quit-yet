// A simplified US federal + state income tax model.
//
// Uses the 2026 federal schedule (IRS Rev. Proc. 2025-32, after the 2025 tax
// law) and indexes every threshold forward with the plan's inflation
// assumption. Social Security and net investment income tax thresholds are
// fixed by law and are NOT indexed, which is accurate. Not modeled: itemized
// deductions, credits, AMT, IRMAA, the temporary 2025-2028 senior deduction,
// state-specific rules beyond a flat rate.

import type { TaxBreakdown } from "./types";

export const BASE_TAX_YEAR = 2026;

type Bracket = [upTo: number, rate: number];
export type FilingStatus = "single" | "mfj";

const ORDINARY: Record<FilingStatus, Bracket[]> = {
  single: [
    [12_400, 0.1],
    [50_400, 0.12],
    [105_700, 0.22],
    [201_775, 0.24],
    [256_225, 0.32],
    [640_600, 0.35],
    [Infinity, 0.37],
  ],
  mfj: [
    [24_800, 0.1],
    [100_800, 0.12],
    [211_400, 0.22],
    [403_550, 0.24],
    [512_450, 0.32],
    [768_700, 0.35],
    [Infinity, 0.37],
  ],
};

/** Top of the 0% and 15% long-term capital gains bands (taxable income). */
const CAP_GAINS: Record<FilingStatus, [zeroTop: number, fifteenTop: number]> = {
  single: [49_450, 545_500],
  mfj: [98_900, 613_700],
};

const STANDARD_DEDUCTION: Record<FilingStatus, number> = { single: 16_100, mfj: 32_200 };
/** Extra standard deduction per person aged 65+. */
const AGE_65_EXTRA: Record<FilingStatus, number> = { single: 2_050, mfj: 1_650 };

/** Social Security provisional-income thresholds (fixed, not indexed). */
const SS_THRESHOLDS: Record<FilingStatus, [number, number]> = {
  single: [25_000, 34_000],
  mfj: [32_000, 44_000],
};

/** 3.8% net investment income tax above these incomes (fixed, not indexed). */
const NIIT_RATE = 0.038;
const NIIT_THRESHOLD: Record<FilingStatus, number> = { single: 200_000, mfj: 250_000 };

const SS_WAGE_BASE = 184_500;
const SS_RATE = 0.062;
const MEDICARE_RATE = 0.0145;
const EARLY_WITHDRAWAL_PENALTY = 0.1;

export interface TaxInput {
  filing: FilingStatus;
  /** Gross wages per working person (for payroll tax). */
  wages: number[];
  /** Total wages minus pre-tax (traditional) contributions. */
  taxableWages: number;
  socialSecurity: number;
  /** Pensions, RMDs, traditional withdrawals, interest, other taxable income. */
  otherOrdinary: number;
  /** Interest earned in taxable and savings accounts (already in otherOrdinary). */
  investmentInterest?: number;
  /** Realized long-term capital gains plus qualified dividends. */
  capitalGains: number;
  /** Traditional withdrawals taken before 59½ (10% penalty). */
  earlyWithdrawals: number;
  over65Count: number;
  /** Multiplier applied to all indexed thresholds (1 in 2026). */
  bracketIndex: number;
  /** State rate as a fraction (0.05 = 5%). */
  stateRate: number;
}

export interface TaxResult extends TaxBreakdown {
  taxableSocialSecurity: number;
}

export function taxableSocialSecurity(
  ss: number,
  otherIncome: number,
  filing: FilingStatus,
): number {
  if (ss <= 0) return 0;
  const [base1, base2] = SS_THRESHOLDS[filing];
  const provisional = otherIncome + 0.5 * ss;
  if (provisional <= base1) return 0;
  if (provisional <= base2) return Math.min(0.5 * ss, 0.5 * (provisional - base1));
  return Math.min(
    0.85 * ss,
    0.85 * (provisional - base2) + Math.min(0.5 * ss, 0.5 * (base2 - base1)),
  );
}

function bracketTax(taxable: number, brackets: Bracket[], index: number): number {
  let tax = 0;
  let lower = 0;
  for (const [upTo, rate] of brackets) {
    const top = upTo * index;
    if (taxable <= lower) break;
    tax += (Math.min(taxable, top) - lower) * rate;
    lower = top;
  }
  return tax;
}

export function computeTax(input: TaxInput): TaxResult {
  const idx = input.bracketIndex;
  const nonSsOrdinary = input.taxableWages + input.otherOrdinary;
  const taxableSS = taxableSocialSecurity(
    input.socialSecurity,
    nonSsOrdinary + input.capitalGains,
    input.filing,
  );
  const ordinary = nonSsOrdinary + taxableSS;

  const deduction =
    (STANDARD_DEDUCTION[input.filing] + AGE_65_EXTRA[input.filing] * input.over65Count) * idx;
  const ordinaryTaxable = Math.max(0, ordinary - deduction);
  const unusedDeduction = Math.max(0, deduction - ordinary);
  const gainsTaxable = Math.max(0, input.capitalGains - unusedDeduction);

  let federal = bracketTax(ordinaryTaxable, ORDINARY[input.filing], idx);

  // Capital gains stack on top of ordinary income.
  const [zeroTop, fifteenTop] = CAP_GAINS[input.filing].map((v) => v * idx);
  const start = ordinaryTaxable;
  const end = ordinaryTaxable + gainsTaxable;
  const in15 = Math.max(0, Math.min(end, fifteenTop) - Math.max(start, zeroTop));
  const in20 = Math.max(0, end - Math.max(start, fifteenTop));
  federal += 0.15 * in15 + 0.2 * in20;

  // 3.8% on investment income (gains, dividends, interest) above the threshold.
  const magi = nonSsOrdinary + taxableSS + input.capitalGains;
  const investmentIncome = input.capitalGains + (input.investmentInterest ?? 0);
  federal +=
    NIIT_RATE * Math.max(0, Math.min(investmentIncome, magi - NIIT_THRESHOLD[input.filing]));

  // Most states don't tax Social Security; apply the flat rate to everything else.
  const state = input.stateRate * Math.max(0, nonSsOrdinary + input.capitalGains - deduction);

  const wageBase = SS_WAGE_BASE * idx;
  const payroll = input.wages.reduce(
    (sum, w) => sum + SS_RATE * Math.min(w, wageBase) + MEDICARE_RATE * w,
    0,
  );

  const penalty = EARLY_WITHDRAWAL_PENALTY * input.earlyWithdrawals;

  return {
    federal,
    state,
    payroll,
    penalty,
    total: federal + state + payroll + penalty,
    taxableSocialSecurity: taxableSS,
  };
}
