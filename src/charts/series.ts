import type { IncomeBySource, YearRow } from "../engine/types";

// Colors live in styles.css as CSS variables so light and dark mode each get
// their own validated steps. Hue assignment was checked with the dataviz
// palette validator for the pairs that actually touch in each stack.

export interface SeriesDef<K extends string> {
  key: K;
  label: string;
  color: string;
}

/** Stack order, bottom to top: steady income at the bottom, savings draws on top. */
export const INCOME_SERIES: SeriesDef<keyof IncomeBySource>[] = [
  { key: "salary", label: "Salary", color: "var(--s-salary)" },
  { key: "socialSecurity", label: "Social Security", color: "var(--s-ss)" },
  { key: "other", label: "Pension & other", color: "var(--s-other)" },
  { key: "rmd", label: "Required withdrawals (RMDs)", color: "var(--s-rmd)" },
  { key: "withdrawals", label: "Withdrawals from savings", color: "var(--s-withdrawals)" },
];

/**
 * Cash flow: money coming in (salary, Social Security, pensions) vs. money
 * going out (spending including loan payments, and taxes). RMDs and other
 * withdrawals are left out: they move money out of savings rather than bring
 * new money in.
 */
export const INFLOW_SERIES = INCOME_SERIES.filter(
  (s) => s.key !== "withdrawals" && s.key !== "rmd",
);

export type OutflowKey = "spending" | "taxes";

/** Stack order, from zero downward. */
export const OUTFLOW_SERIES: SeriesDef<OutflowKey>[] = [
  { key: "spending", label: "Everyday spending", color: "var(--s-spending)" },
  { key: "taxes", label: "Taxes", color: "var(--s-negative)" },
];

export function cashFlow(row: YearRow) {
  const inflow = INFLOW_SERIES.reduce((s, k) => s + row.income[k.key], 0);
  const outflows: Record<OutflowKey, number> = {
    spending: row.livingExpenses + row.loanPayments,
    taxes: row.taxes.total,
  };
  const outflow = outflows.spending + outflows.taxes;
  return { inflow, outflows, outflow, net: inflow - outflow };
}

export type WorthKey = "investments" | "property" | "debt";

export const WORTH_SERIES: SeriesDef<WorthKey>[] = [
  { key: "investments", label: "Investments & savings", color: "var(--s-investments)" },
  { key: "property", label: "Home & other assets", color: "var(--s-property)" },
  { key: "debt", label: "Debt", color: "var(--s-negative)" },
];
