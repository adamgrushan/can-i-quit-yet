// Scenarios are saved in this browser, next to the plan (which is Baseline).

import { newId } from "../engine/defaults";
import type { Plan } from "../engine/types";
import { eventByYear, saleByYear } from "../storage";
import type { ListChanges, Scenario, ScenarioOverrides, ScenarioState } from "./types";

const KEY = "can-i-quit-yet:scenarios:v1";

export const BASELINE_ID = "baseline";
/** What Baseline is called until it's renamed. */
export const DEFAULT_BASELINE_NAME = "Baseline";
/** Scenario colors are CSS variables --scenario-0 (Baseline) to --scenario-5. */
export const SCENARIO_COLOR_COUNT = 6;

export const scenarioColor = (index: number) => `var(--scenario-${index % SCENARIO_COLOR_COUNT})`;

export function defaultScenarioState(): ScenarioState {
  return {
    version: 1,
    scenarios: [{ id: BASELINE_ID, name: DEFAULT_BASELINE_NAME, colorIndex: 0, active: true, isBaseline: true, overrides: {} }],
    selectedId: BASELINE_ID,
  };
}

/**
 * Baseline's current name, for any text that refers to it ("differences from
 * Baseline", "Same as Baseline"). Baseline can be renamed like any scenario.
 */
export function baselineName(scenarios: Scenario[]): string {
  return scenarios.find((s) => s.isBaseline)?.name?.trim() || DEFAULT_BASELINE_NAME;
}

/**
 * Scenarios saved before sales, life events and the stock-return slowdown were
 * set by year stored ages instead. This turns those ages into years.
 */
export function agesToYears(o: ScenarioOverrides, baseline: Plan): ScenarioOverrides {
  const p1 = o.people?.p1?.birthYear ?? baseline.people.p1.birthYear;
  const p2 = (o.hasSpouse ?? baseline.hasSpouse) ? (o.people?.p2?.birthYear ?? baseline.people.p2.birthYear) : p1;
  const out: ScenarioOverrides = { ...o };
  const lists = <T>(
    changes: ListChanges<T> | undefined,
    fix: (x: T) => T,
  ): ListChanges<T> | undefined =>
    changes && {
      ...changes,
      ...(changes.patches && {
        patches: Object.fromEntries(
          Object.entries(changes.patches).map(([id, x]) => [id, fix(x as T) as Partial<T>]),
        ),
      }),
      ...(changes.added && { added: changes.added.map(fix) }),
    };
  if (o.assets) out.assets = lists(o.assets, (x) => saleByYear(x, p1));
  if (o.lifeEvents) out.lifeEvents = lists(o.lifeEvents, (x) => eventByYear(x, { p1, p2 }));
  const oldAge = (o.assumptions as { returnDeclineStartAge?: number } | undefined)?.returnDeclineStartAge;
  if (typeof oldAge === "number") {
    const { returnDeclineStartAge: _drop, ...rest } = o.assumptions as Record<string, number>;
    out.assumptions = { ...rest, returnDeclineStartYear: p1 + oldAge };
  }
  return out;
}

/** Saved scenarios; Baseline is the given plan. */
export function loadScenarios(baseline: Plan): ScenarioState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ScenarioState;
      const valid =
        parsed.version === 1 &&
        Array.isArray(parsed.scenarios) &&
        parsed.scenarios.filter((s) => s.isBaseline).length === 1;
      if (valid) {
        const selected = parsed.scenarios.some((s) => s.id === parsed.selectedId);
        return {
          ...parsed,
          scenarios: parsed.scenarios.map((s) => ({ ...s, overrides: agesToYears(s.overrides, baseline) })),
          selectedId: selected ? parsed.selectedId : BASELINE_ID,
        };
      }
    }
  } catch {
    // Corrupt or unavailable storage: start with Baseline only.
  }
  return defaultScenarioState();
}

export function saveScenarios(state: ScenarioState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage can be unavailable (private mode); the app still works.
  }
}

/** The first color no other scenario is using, skipping Baseline's. */
export function nextColorIndex(scenarios: Scenario[]): number {
  for (let i = 1; i < SCENARIO_COLOR_COUNT; i++) {
    if (!scenarios.some((s) => s.colorIndex === i)) return i;
  }
  return 1 + (scenarios.length % (SCENARIO_COLOR_COUNT - 1));
}

export function newScenario(scenarios: Scenario[], name: string, overrides: Scenario["overrides"] = {}): Scenario {
  return { id: newId(), name, colorIndex: nextColorIndex(scenarios), active: true, overrides };
}
