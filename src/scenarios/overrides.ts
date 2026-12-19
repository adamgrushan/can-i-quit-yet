// Turning a scenario's changes into a full plan, and a full plan back into
// changes. Both are pure: the Baseline plan passed in is never modified.
//
// The round trip holds: applyOverrides(base, diffPlan(base, next)) equals next,
// as long as items a scenario adds come after Baseline's (which is how the
// input rail adds them).

import type { Plan, PersonId } from "../engine/types";
import type { ListChanges, ScenarioOverrides } from "./types";

const TOP_LEVEL = [
  "hasSpouse",
  "spendingBeforeRetirement",
  "spendingInRetirement",
  "spendingGrowth",
] as const;
const PEOPLE: PersonId[] = ["p1", "p2"];
const LISTS = ["accounts", "otherIncome", "assets", "loans", "lifeEvents", "rothConversions"] as const;

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Fields of `next` that differ from `base`, or undefined if none do. */
function diffFields<T extends object>(base: T, next: T): Partial<T> | undefined {
  const out: Partial<T> = {};
  for (const key of Object.keys(next) as (keyof T)[]) {
    if (!same(base[key], next[key])) out[key] = next[key];
  }
  return Object.keys(out).length ? out : undefined;
}

function diffList<T extends { id: string }>(base: T[], next: T[]): ListChanges<T> | undefined {
  const baseIds = new Set(base.map((x) => x.id));
  const nextIds = new Set(next.map((x) => x.id));
  const patches: Record<string, Partial<T>> = {};
  for (const item of next) {
    const before = base.find((x) => x.id === item.id);
    if (!before) continue;
    const changed = diffFields(before, item);
    if (changed) patches[item.id] = changed;
  }
  const added = next.filter((x) => !baseIds.has(x.id));
  const removed = base.filter((x) => !nextIds.has(x.id)).map((x) => x.id);
  const out: ListChanges<T> = {};
  if (Object.keys(patches).length) out.patches = patches;
  if (added.length) out.added = added;
  if (removed.length) out.removed = removed;
  return Object.keys(out).length ? out : undefined;
}

function applyList<T extends { id: string }>(base: T[], changes: ListChanges<T> | undefined): T[] {
  if (!changes) return base;
  const kept = base
    .filter((x) => !changes.removed?.includes(x.id))
    .map((x) => (changes.patches?.[x.id] ? { ...x, ...changes.patches[x.id] } : x));
  return [...kept, ...(changes.added ?? [])];
}

/** The changes that turn `base` into `next`. Empty when they're the same. */
export function diffPlan(base: Plan, next: Plan): ScenarioOverrides {
  const out: ScenarioOverrides = {};
  for (const key of TOP_LEVEL) {
    if (!same(base[key], next[key])) (out as Record<string, unknown>)[key] = next[key];
  }
  for (const id of PEOPLE) {
    const changed = diffFields(base.people[id], next.people[id]);
    if (changed) out.people = { ...out.people, [id]: changed };
  }
  const assumptions = diffFields(base.assumptions, next.assumptions);
  if (assumptions) out.assumptions = assumptions;
  for (const key of LISTS) {
    const changes = diffList<{ id: string }>(base[key], next[key]);
    if (changes) (out as Record<string, unknown>)[key] = changes;
  }
  return out;
}

/** Baseline with a scenario's changes applied. */
export function applyOverrides(base: Plan, o: ScenarioOverrides): Plan {
  return {
    ...base,
    hasSpouse: o.hasSpouse ?? base.hasSpouse,
    spendingBeforeRetirement: o.spendingBeforeRetirement ?? base.spendingBeforeRetirement,
    spendingInRetirement: o.spendingInRetirement ?? base.spendingInRetirement,
    spendingGrowth: o.spendingGrowth ?? base.spendingGrowth,
    people: {
      p1: { ...base.people.p1, ...o.people?.p1 },
      p2: { ...base.people.p2, ...o.people?.p2 },
    },
    assumptions: { ...base.assumptions, ...o.assumptions },
    accounts: applyList(base.accounts, o.accounts),
    otherIncome: applyList(base.otherIncome, o.otherIncome),
    assets: applyList(base.assets, o.assets),
    loans: applyList(base.loans, o.loans),
    lifeEvents: applyList(base.lifeEvents, o.lifeEvents),
    rothConversions: applyList(base.rothConversions, o.rothConversions),
  };
}

export function hasOverrides(o: ScenarioOverrides): boolean {
  return Object.keys(o).length > 0;
}
