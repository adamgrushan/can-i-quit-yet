// Scenarios are saved in this browser, next to the plan (which is Baseline).

import { newId } from "../engine/defaults";
import type { Plan } from "../engine/types";
import { saleByYear } from "../storage";
import type { Scenario, ScenarioOverrides, ScenarioState } from "./types";

const KEY = "can-i-quit-yet:scenarios:v1";

export const BASELINE_ID = "baseline";
/** Scenario colors are CSS variables --scenario-0 (Baseline) to --scenario-5. */
export const SCENARIO_COLOR_COUNT = 6;

export const scenarioColor = (index: number) => `var(--scenario-${index % SCENARIO_COLOR_COUNT})`;

export function defaultScenarioState(): ScenarioState {
  return {
    version: 1,
    scenarios: [{ id: BASELINE_ID, name: "Baseline", colorIndex: 0, active: true, isBaseline: true, overrides: {} }],
    selectedId: BASELINE_ID,
  };
}

/** Scenarios saved before sales were set by year: turn sale ages into years. */
export function salesByYear(o: ScenarioOverrides, baseline: Plan): ScenarioOverrides {
  if (!o.assets) return o;
  const birthYear = o.people?.p1?.birthYear ?? baseline.people.p1.birthYear;
  const patches = Object.fromEntries(
    Object.entries(o.assets.patches ?? {}).map(([id, p]) => [id, saleByYear(p, birthYear)]),
  );
  return {
    ...o,
    assets: {
      ...o.assets,
      ...(o.assets.patches ? { patches } : {}),
      ...(o.assets.added ? { added: o.assets.added.map((x) => saleByYear(x, birthYear)) } : {}),
    },
  };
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
          scenarios: parsed.scenarios.map((s) => ({ ...s, overrides: salesByYear(s.overrides, baseline) })),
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
