// How a scenario differs from Baseline, in plain words: "Pat retires at
// 65 → 62", "Spending in retirement $120K → $150K (+25%)".

import type {
  Account,
  Asset,
  Assumptions,
  LifeEvent,
  Loan,
  OtherIncome,
  Person,
  PersonId,
  Plan,
  RothConversion,
} from "../engine/types";
import { compact } from "../format";
import type { ListChanges, ScenarioOverrides } from "./types";

const pct = (v: number) => `${Number(v.toFixed(2))}%`;
const yesNo = (v: unknown) => (v ? "yes" : "no");

function moneyChange(label: string, before: number, after: number): string {
  const move = before > 0 ? ` (${after >= before ? "+" : "−"}${Math.round(Math.abs((after - before) / before) * 100)}%)` : "";
  return `${label} ${compact(before)} → ${compact(after)}${move}`;
}

function personLines(name: string, before: Person, changed: Partial<Person>): string[] {
  const out: string[] = [];
  const after = { ...before, ...changed };
  // The example plan's first person is "You": "You retire", "Your salary".
  const you = name.trim().toLowerCase() === "you";
  const possessive = you ? "Your" : `${name}'s`;
  const s = you ? "" : "s";
  if ("birthYear" in changed || "birthMonth" in changed || "birthDay" in changed) {
    const d = (p: Person) => `${p.birthMonth}/${p.birthDay}/${p.birthYear}`;
    out.push(`${possessive} birthday ${d(before)} → ${d(after)}`);
  }
  if ("name" in changed) out.push(`${before.name || "Person"} renamed ${after.name}`);
  if ("retireAge" in changed) out.push(`${name} retire${s} at ${before.retireAge} → ${after.retireAge}`);
  if ("lifeExpectancy" in changed)
    out.push(`${name} plan${s} to live to ${before.lifeExpectancy} → ${after.lifeExpectancy}`);
  if ("salary" in changed) out.push(moneyChange(`${possessive} salary`, before.salary, after.salary));
  if ("salaryGrowth" in changed)
    out.push(`${possessive} raise ${pct(before.salaryGrowth)} → ${pct(after.salaryGrowth)}`);
  if ("ssMonthly" in changed)
    out.push(`${possessive} Social Security ${compact(before.ssMonthly)} → ${compact(after.ssMonthly)}/mo`);
  if ("ssClaimAge" in changed)
    out.push(`${name} start${s} Social Security at ${before.ssClaimAge} → ${after.ssClaimAge}`);
  return out;
}

const ASSUMPTION_LABELS: Record<keyof Assumptions, [string, (v: never) => string]> = {
  stockReturn: ["Stock return", pct as (v: never) => string],
  bondReturn: ["Bond return", pct as (v: never) => string],
  cashReturn: ["Cash return", pct as (v: never) => string],
  inflation: ["Inflation", pct as (v: never) => string],
  stateTaxRate: ["State tax", pct as (v: never) => string],
  dividendYield: ["Dividend yield", pct as (v: never) => string],
  ssCola: ["Social Security raise", pct as (v: never) => string],
  returnDeclineStartYear: ["Returns start dropping in", String as (v: never) => string],
  returnDeclinePerYear: ["Stock return drop per year", pct as (v: never) => string],
  returnFloor: ["Lowest stock return", pct as (v: never) => string],
  taxBracketsIndexed: ["Tax brackets rise with inflation", yesNo as (v: never) => string],
};

type Field<T> = { [K in keyof T]?: (before: T[K], after: T[K]) => string };

const ACCOUNT_TYPES: Record<Account["type"], string> = {
  traditional: "pre-tax",
  roth: "Roth",
  taxable: "taxable",
  cash: "cash",
};

const ACCOUNT_FIELDS: Field<Account> = {
  balance: (b, a) => moneyChange("balance", b, a),
  contribution: (b, a) => `added per year ${compact(b)} → ${compact(a)}`,
  stockPct: (b, a) => `stocks ${b}% → ${a}%`,
  cashPct: (b, a) => `cash ${b}% → ${a}%`,
  costBasis: (b, a) => `amount put in ${compact(b)} → ${compact(a)}`,
  type: (b, a) => `${ACCOUNT_TYPES[b]} → ${ACCOUNT_TYPES[a]}`,
  owner: (b, a) => `owner ${b} → ${a}`,
};
const ASSET_FIELDS: Field<Asset> = {
  value: (b, a) => moneyChange("value", b, a),
  growth: (b, a) => `grows ${pct(b)} → ${pct(a)}`,
  sellYear: (b, a) => (a == null ? `kept instead of sold in ${b}` : b == null ? `sold in ${a}` : `sold in ${b} → ${a}`),
  replaceOnSale: (_b, a) => (a ? "replaced after the sale" : "not replaced after the sale"),
};
const LOAN_FIELDS: Field<Loan> = {
  balance: (b, a) => moneyChange("balance", b, a),
  rate: (b, a) => `rate ${pct(b)} → ${pct(a)}`,
  monthlyPayment: (b, a) => `payment ${compact(b)} → ${compact(a)}/mo`,
  securedBy: (_b, a) => (a ? "paid off when its asset sells" : "not tied to an asset"),
};
const INCOME_FIELDS: Field<OtherIncome> = {
  annual: (b, a) => moneyChange("amount", b, a),
  startAge: (b, a) => `from age ${b} → ${a}`,
  endAge: (b, a) => `until age ${b} → ${a}`,
  inflationAdjusted: (_b, a) => (a ? "rises with inflation" : "fixed amount"),
  taxable: (_b, a) => (a ? "taxable" : "not taxable"),
  owner: (b, a) => `owner ${b} → ${a}`,
};

const EVENT_FIELDS: Field<LifeEvent> = {
  amount: (b, a) => moneyChange("cost", b, a),
  kind: (_b, a) => (a === "once" ? "one-time" : "every year"),
  startYear: (b, a) => `in ${b} → ${a}`,
  years: (b, a) => `${b} → ${a} years`,
};
const CONVERSION_FIELDS: Field<RothConversion> = {
  annual: (b, a) => moneyChange("per year", b, a),
  startAge: (b, a) => `from age ${b} → ${a}`,
  endAge: (b, a) => `until age ${b} → ${a}`,
  owner: (b, a) => `owner ${b} → ${a}`,
  inflationAdjusted: (_b, a) => (a === false ? "fixed amount" : "rises with inflation"),
};

const eventSummary = (e: LifeEvent) =>
  e.kind === "once"
    ? `${compact(e.amount)} in ${e.startYear}`
    : `${compact(e.amount)}/yr for ${e.years} yr from ${e.startYear}`;
const conversionSummary = (c: RothConversion) => `${compact(c.annual)}/yr, ages ${c.startAge}–${c.endAge}`;

function listLines<T extends { id: string; name: string }>(
  base: T[],
  changes: ListChanges<T> | undefined,
  kind: string,
  fields: Field<T>,
  summary?: (item: T) => string,
): string[] {
  if (!changes) return [];
  const out: string[] = [];
  for (const item of changes.added ?? []) {
    // "Adds Roth conversion", not "Adds Roth conversion Roth conversion".
    const name = !item.name
      ? `${kind} (unnamed)`
      : item.name.toLowerCase().includes(kind.toLowerCase())
        ? item.name
        : `${kind} ${item.name}`;
    out.push(`Adds ${name}${summary ? `: ${summary(item)}` : ""}`);
  }
  for (const id of changes.removed ?? []) {
    const item = base.find((x) => x.id === id);
    // Baseline has deleted it too, so there's nothing left to remove.
    if (!item) continue;
    out.push(`Removes ${item.name || kind}`);
  }
  for (const [id, patch] of Object.entries(changes.patches ?? {})) {
    const before = base.find((x) => x.id === id);
    if (!before) continue;
    const parts: string[] = [];
    for (const key of Object.keys(patch) as (keyof T)[]) {
      if (key === "name") continue;
      const describe = fields[key];
      parts.push(describe ? describe(before[key], (patch as T)[key]) : `${String(key)} changed`);
    }
    if ("name" in patch) parts.unshift(`renamed ${(patch as T).name}`);
    if (parts.length) out.push(`${before.name || kind}: ${parts.join(", ")}`);
  }
  return out;
}

/** Every way a scenario differs from Baseline, one short line each. */
export function describeChanges(base: Plan, o: ScenarioOverrides): string[] {
  const out: string[] = [];
  if (o.hasSpouse !== undefined && o.hasSpouse !== base.hasSpouse) {
    out.push(o.hasSpouse ? "Adds a spouse" : "Without a spouse");
  }
  for (const id of ["p1", "p2"] as PersonId[]) {
    const changed = o.people?.[id];
    if (changed) out.push(...personLines(base.people[id].name || (id === "p1" ? "Person 1" : "Person 2"), base.people[id], changed));
  }
  if (o.spendingBeforeRetirement !== undefined)
    out.push(moneyChange("Spending before retirement", base.spendingBeforeRetirement, o.spendingBeforeRetirement));
  if (o.spendingInRetirement !== undefined)
    out.push(moneyChange("Spending in retirement", base.spendingInRetirement, o.spendingInRetirement));
  if (o.spendingGrowth !== undefined)
    out.push(`Spending grows ${pct(base.spendingGrowth)} → ${pct(o.spendingGrowth)} a year`);
  out.push(...listLines(base.accounts, o.accounts, "account", ACCOUNT_FIELDS));
  out.push(...listLines(base.otherIncome, o.otherIncome, "income", INCOME_FIELDS));
  out.push(...listLines(base.assets, o.assets, "asset", ASSET_FIELDS));
  out.push(...listLines(base.loans, o.loans, "loan", LOAN_FIELDS));
  out.push(...listLines(base.lifeEvents, o.lifeEvents, "life event", EVENT_FIELDS, eventSummary));
  out.push(
    ...listLines(base.rothConversions, o.rothConversions, "Roth conversion", CONVERSION_FIELDS, conversionSummary),
  );
  for (const [key, value] of Object.entries(o.assumptions ?? {}) as [keyof Assumptions, never][]) {
    const [label, format] = ASSUMPTION_LABELS[key] ?? [String(key), String];
    out.push(`${label} ${format(base.assumptions[key] as never)} → ${format(value)}`);
  }
  return out;
}
