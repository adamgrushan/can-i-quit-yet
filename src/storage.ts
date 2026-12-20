// The plan is saved in this browser only (localStorage). Nothing is sent
// anywhere. Plans can also be saved to and opened from a file.

import { account, examplePlan, newId } from "./engine/defaults";
import type { Asset, LifeEvent, PersonId, Plan } from "./engine/types";

// Kept from the app's original name so plans already saved in browsers still load.
const KEY = "wealth-advisor:plan:v1";

export function loadPlan(): Plan {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalizePlan(JSON.parse(raw));
  } catch {
    // Corrupt or unavailable storage: fall back to the example.
  }
  return examplePlan();
}

export function savePlan(plan: Plan) {
  try {
    localStorage.setItem(KEY, JSON.stringify(plan));
  } catch {
    // Storage can be unavailable (private mode); the app still works.
  }
}

/** Fills in anything missing so older or hand-edited files still load. */
export function normalizePlan(raw: unknown): Plan {
  const base = examplePlan();
  // Every saved plan has people; any other JSON (an array, another app's file) isn't one.
  if (!raw || typeof raw !== "object" || !("people" in raw)) throw new Error("Not a plan file");
  const r = raw as Partial<Plan>;
  const list = <T extends { id: string }>(xs: unknown, template: () => T): T[] =>
    Array.isArray(xs) ? xs.map((x) => ({ ...template(), ...(x as T), id: (x as T)?.id || newId() })) : [];
  const p1 = { ...base.people.p1, ...(r.people?.p1 ?? {}) };
  const p2 = { ...base.people.p2, ...(r.people?.p2 ?? {}) };
  const hasSpouse = Boolean(r.hasSpouse ?? base.hasSpouse);
  const birthYears = { p1: p1.birthYear, p2: hasSpouse ? p2.birthYear : p1.birthYear };
  return {
    hasSpouse,
    people: { p1, p2 },
    spendingBeforeRetirement: num(r.spendingBeforeRetirement, base.spendingBeforeRetirement),
    spendingInRetirement: num(r.spendingInRetirement, base.spendingInRetirement),
    // Older plans grew spending with inflation.
    spendingGrowth: num(r.spendingGrowth, num(r.assumptions?.inflation, base.spendingGrowth)),
    accounts: list(r.accounts, account),
    otherIncome: list(r.otherIncome, () => ({
      id: "",
      name: "Income",
      owner: "p1" as const,
      annual: 0,
      startAge: 65,
      endAge: 120,
      inflationAdjusted: false,
      taxable: true,
    })),
    assets: list(r.assets, () => ({
      id: "",
      name: "Asset",
      value: 0,
      growth: 3,
      sellYear: null as number | null,
      replaceOnSale: false,
    })).map((x) => saleByYear(x, p1.birthYear)),
    lifeEvents: list(r.lifeEvents, () => ({
      id: "",
      name: "Life event",
      kind: "once" as const,
      amount: 0,
      startYear: p1.birthYear + 75,
      years: 1,
    })).map((x) => eventByYear(x, birthYears)),
    rothConversions: list(r.rothConversions, () => ({
      id: "",
      name: "Roth conversion",
      owner: "p1" as const,
      annual: 0,
      startAge: 65,
      endAge: 72,
    })),
    loans: list(r.loans, () => ({ id: "", name: "Loan", balance: 0, rate: 5, monthlyPayment: 0, securedBy: "" })),
    assumptions: normalizeAssumptions(r.assumptions, base.assumptions, p1.birthYear),
  };
}

/**
 * Plans saved before life events were set by year stored the age of one
 * person ("at Pat's age 75") instead. This turns that into the year.
 */
export function eventByYear<T extends Partial<LifeEvent>>(x: T, birthYears: Record<PersonId, number>): T {
  const { startAge, owner, ...rest } = x as T & { startAge?: number; owner?: PersonId };
  if (startAge === undefined && owner === undefined) return x;
  if (typeof startAge !== "number") return rest as T;
  return { ...rest, startYear: birthYears[owner === "p2" ? "p2" : "p1"] + startAge } as T;
}

/**
 * Plans saved before sales were set by year stored person 1's age at the
 * sale instead ("sell at 65"). This turns that into the year.
 */
export function saleByYear<T extends Partial<Asset>>(x: T, birthYear: number): T {
  const { sellAtAge, ...rest } = x as T & { sellAtAge?: number | null };
  if (sellAtAge === undefined) return x;
  const sellYear = rest.sellYear ?? (typeof sellAtAge === "number" ? birthYear + sellAtAge : null);
  return { ...rest, sellYear } as T;
}

function normalizeAssumptions(
  raw: unknown,
  base: Plan["assumptions"],
  p1BirthYear: number,
): Plan["assumptions"] {
  const r = (raw ?? {}) as Partial<Plan["assumptions"]> & {
    glideStartAge?: number;
    returnDeclineStartAge?: number;
  };
  return {
    stockReturn: num(r.stockReturn, base.stockReturn),
    bondReturn: num(r.bondReturn, base.bondReturn),
    cashReturn: num(r.cashReturn, base.cashReturn),
    inflation: num(r.inflation, base.inflation),
    stateTaxRate: num(r.stateTaxRate, base.stateTaxRate),
    dividendYield: num(r.dividendYield, base.dividendYield),
    // Older plans raised Social Security with inflation.
    ssCola: num(r.ssCola, num(r.inflation, base.ssCola)),
    // Older plans started the decline at an age of person 1's (and before
    // that, a stocks-to-bonds glide age); it's now a year.
    returnDeclineStartYear: num(
      r.returnDeclineStartYear,
      p1BirthYear + num(r.returnDeclineStartAge, num(r.glideStartAge, 75)),
    ),
    returnDeclinePerYear: num(r.returnDeclinePerYear, base.returnDeclinePerYear),
    returnFloor: num(r.returnFloor, base.returnFloor),
    taxBracketsIndexed:
      typeof r.taxBracketsIndexed === "boolean" ? r.taxBracketsIndexed : base.taxBracketsIndexed,
  };
}

function num(v: unknown, fallback: number) {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

export function downloadPlan(plan: Plan) {
  const blob = new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "my-retirement-plan.json";
  a.click();
  URL.revokeObjectURL(url);
}

export async function readPlanFile(file: File): Promise<Plan> {
  return normalizePlan(JSON.parse(await file.text()));
}
