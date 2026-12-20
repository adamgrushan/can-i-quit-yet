import { describe, expect, it } from "vitest";
import { account, asset, examplePlan, lifeEvent, loan, rothConversion } from "../engine/defaults";
import type { Plan } from "../engine/types";
import { applyOverrides, diffPlan } from "./overrides";
import { agesToYears, baselineName, defaultScenarioState, newScenario } from "./storage";
import { describeChanges } from "./describe";

const clone = (p: Plan): Plan => structuredClone(p);

describe("scenario overrides", () => {
  it("are empty when nothing changed", () => {
    const base = examplePlan();
    expect(diffPlan(base, clone(base))).toEqual({});
    expect(describeChanges(base, diffPlan(base, clone(base)))).toEqual([]);
  });

  it("store only what changed, and rebuild the scenario exactly", () => {
    const base = examplePlan();
    const next = clone(base);
    next.people.p1.retireAge = 62;
    next.spendingInRetirement = 100_000;
    next.assumptions.stockReturn = 6;
    next.accounts[0].balance = 900_000; // edit a Baseline account
    next.accounts = next.accounts.filter((a) => a.name !== "Savings"); // remove one
    next.accounts.push(account({ name: "New Roth", type: "roth", balance: 50_000 })); // add one
    next.assets[0].sellYear = 2040;
    const o = diffPlan(base, next);
    expect(Object.keys(o).sort()).toEqual(["accounts", "assets", "assumptions", "people", "spendingInRetirement"]);
    expect(o.people).toEqual({ p1: { retireAge: 62 } });
    expect(o.accounts?.removed).toHaveLength(1);
    expect(o.accounts?.added).toHaveLength(1);
    expect(o.accounts?.patches).toEqual({ [base.accounts[0].id]: { balance: 900_000 } });
    expect(applyOverrides(base, o)).toEqual(next);
  });

  it("follow Baseline for everything they don't change", () => {
    const base = examplePlan();
    const scenario = clone(base);
    scenario.people.p1.retireAge = 62;
    const o = diffPlan(base, scenario);
    // Baseline changes afterward: the scenario picks it up.
    const newBase = clone(base);
    newBase.spendingInRetirement = 99_000;
    newBase.accounts[1].balance = 1;
    newBase.loans.push(loan({ name: "Car", balance: 20_000 }));
    const resolved = applyOverrides(newBase, o);
    expect(resolved.spendingInRetirement).toBe(99_000);
    expect(resolved.accounts[1].balance).toBe(1);
    expect(resolved.loans.map((l) => l.name)).toContain("Car");
    expect(resolved.people.p1.retireAge).toBe(62);
  });

  it("ignore changes to items Baseline no longer has", () => {
    const base = examplePlan();
    const scenario = clone(base);
    scenario.accounts[0].balance = 1;
    const o = diffPlan(base, scenario);
    const newBase = clone(base);
    newBase.accounts = newBase.accounts.slice(1);
    expect(applyOverrides(newBase, o).accounts).toEqual(newBase.accounts);
  });
});

describe("change descriptions", () => {
  it("read in plain words", () => {
    const base = examplePlan();
    base.people.p1.name = "Pat";
    base.assets = [asset({ id: "home", name: "Home", value: 500_000, sellYear: null })];
    const next = clone(base);
    next.people.p1.retireAge = 62;
    next.spendingInRetirement = 102_000; // from 85,000: +20%
    next.assumptions.inflation = 3;
    next.assets[0].sellYear = 2040;
    next.accounts.push(account({ name: "New Roth" }));
    const lines = describeChanges(base, diffPlan(base, next));
    expect(lines).toContain("Pat retires at 65 → 62");
    expect(lines).toContain("Spending in retirement $85K → $102K (+20%)");
    expect(lines).toContain("Inflation 2.5% → 3%");
    expect(lines).toContain("Home: sold in 2040");
    expect(lines).toContain("Adds account New Roth");
  });

  it("saved when things were timed by age, use the matching year", () => {
    const base = examplePlan();
    base.people.p1.birthYear = 1970;
    base.people.p2.birthYear = 1965;
    const old = {
      assets: {
        patches: { home: { sellAtAge: 62 } },
        added: [{ ...asset({ name: "Cabin" }), sellYear: undefined, sellAtAge: 70 }],
      },
      lifeEvents: { patches: { roof: { startAge: 72 } }, added: [{ name: "Care", owner: "p2", startAge: 85 }] },
      assumptions: { returnDeclineStartAge: 80 },
    } as unknown as Parameters<typeof agesToYears>[0];
    const o = agesToYears(old, base);
    expect(o.lifeEvents?.patches).toEqual({ roof: { startYear: 2042 } });
    expect(o.lifeEvents?.added?.[0]).toEqual({ name: "Care", startYear: 2050 });
    expect(o.assumptions).toEqual({ returnDeclineStartYear: 2050 });
    expect(o.assets?.patches).toEqual({ home: { sellYear: 2032 } });
    expect(o.assets?.added?.[0].sellYear).toBe(2040);
    expect("sellAtAge" in (o.assets?.added?.[0] ?? {})).toBe(false);
  });

  it("cover life events and Roth conversions", () => {
    const base = examplePlan();
    base.lifeEvents = [lifeEvent({ name: "New roof", kind: "once", amount: 30_000, startYear: 2040 })];
    const next = clone(base);
    next.lifeEvents[0].amount = 45_000;
    next.lifeEvents.push(lifeEvent({ name: "Care", kind: "ongoing", amount: 80_000, startYear: 2050, years: 3 }));
    next.rothConversions.push(rothConversion({ annual: 50_000, startAge: 65, endAge: 70 }));
    const o = diffPlan(base, next);
    expect(applyOverrides(base, o)).toEqual(next);
    expect(describeChanges(base, o)).toEqual([
      "Adds life event Care: $80K/yr for 3 yr from 2050",
      "New roof: cost $30K → $45K (+50%)",
      "Adds Roth conversion: $50K/yr, ages 65–70",
    ]);
  });

  it("read naturally for a person named You", () => {
    const base = examplePlan(); // first person is "You"
    const next = clone(base);
    next.people.p1.retireAge = 62;
    next.people.p1.salary = 100_000;
    const lines = describeChanges(base, diffPlan(base, next));
    expect(lines).toContain("You retire at 65 → 62");
    expect(lines).toContain("Your salary $120K → $100K (−17%)");
  });

  it("leave out a removal once Baseline has removed it too", () => {
    const base = examplePlan();
    const scenario = clone(base);
    scenario.accounts = scenario.accounts.slice(1);
    const o = diffPlan(base, scenario);
    const newBase = clone(base);
    newBase.accounts = newBase.accounts.slice(1);
    expect(describeChanges(newBase, o)).toEqual([]);
  });
});

describe("Baseline's name", () => {
  it("is Baseline until renamed, then the new name", () => {
    const state = defaultScenarioState();
    const scenarios = [
      ...state.scenarios,
      newScenario(state.scenarios, "Scenario 1", {}),
      newScenario(state.scenarios, "Scenario 2", {}),
    ];
    expect(baselineName(scenarios)).toBe("Baseline");
    const renamed = scenarios.map((s) => (s.isBaseline ? { ...s, name: "Retires at 65" } : s));
    expect(baselineName(renamed)).toBe("Retires at 65");
  });

  it("is found wherever Baseline sits in the list", () => {
    const state = defaultScenarioState();
    const other = newScenario(state.scenarios, "Scenario 1", {});
    const base = { ...state.scenarios[0], name: "Today" };
    expect(baselineName([other, base])).toBe("Today");
  });
});
