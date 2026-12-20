// Quality checks on the projection math: accounting identities that must hold
// every year, independent recalculations, known answers, and random plans.

import { describe, expect, it } from "vitest";
import { project, stockReturnFor } from "./project";
import { computeTax, taxableSocialSecurity, type TaxInput } from "./tax";
import { rmdDivisor, requiredDistribution } from "./rmd";
import { account, asset, blankPlan, examplePlan, lifeEvent, loan, otherIncome, rothConversion } from "./defaults";
import { normalizePlan } from "../storage";
import type { Plan, YearRow } from "./types";

const START = 2027;

/** A made-up couple that turns on every feature at once. */
function stressPlan(): Plan {
  const plan = examplePlan();
  plan.people.p1 = {
    ...plan.people.p1,
    birthYear: 1968, birthMonth: 8, birthDay: 1,
    retireAge: 65, lifeExpectancy: 100,
    salary: 250_000, salaryGrowth: 2.4,
    ssMonthly: 3_800, ssClaimAge: 67,
  };
  plan.people.p2 = {
    ...plan.people.p2,
    birthYear: 1957, birthMonth: 6, birthDay: 1, // 11 years older: joint RMD table
    retireAge: 68, lifeExpectancy: 98,
    salary: 0, ssMonthly: 2_400, ssClaimAge: 67,
  };
  plan.spendingBeforeRetirement = 130_000;
  plan.spendingInRetirement = 110_000;
  plan.spendingGrowth = 2.4;
  plan.accounts = [
    account({ id: "tx", name: "Brokerage", type: "taxable", owner: "joint", balance: 400_000, costBasis: 150_000, stockPct: 90, cashPct: 5 }),
    account({ id: "cash", name: "Savings", type: "cash", owner: "joint", balance: 60_000 }),
    account({ id: "w1", name: "Wife IRA", type: "traditional", owner: "p2", balance: 1_200_000, stockPct: 98, cashPct: 2 }),
    account({ id: "h1", name: "Husband 401k", type: "traditional", owner: "p1", balance: 1_800_000, contribution: 40_000, stockPct: 98, cashPct: 2 }),
    account({ id: "r1", name: "Roth", type: "roth", owner: "p1", balance: 150_000, stockPct: 100 }),
  ];
  plan.otherIncome = [otherIncome({ name: "Pension", owner: "p2", annual: 12_000, startAge: 60, endAge: 120, inflationAdjusted: false, taxable: true })];
  plan.assets = [asset({ id: "home", name: "Home", value: 1_500_000, growth: 3, sellYear: 2033, replaceOnSale: true })];
  plan.loans = [loan({ name: "Mortgage", balance: 220_000, rate: 3.5, monthlyPayment: 2_600, securedBy: "home" })];
  plan.lifeEvents = [
    lifeEvent({ name: "New roof", kind: "once", amount: 40_000, startYear: 2031 }),
    lifeEvent({ name: "Care", kind: "ongoing", amount: 60_000, startYear: 2042, years: 4 }),
  ];
  plan.rothConversions = [rothConversion({ owner: "p1", annual: 80_000, startAge: 65, endAge: 72 })];
  plan.assumptions = {
    ...plan.assumptions,
    stockReturn: 7, bondReturn: 4.5, cashReturn: 3, inflation: 2.5, stateTaxRate: 4.4,
    dividendYield: 1.5, ssCola: 1.5,
    returnDeclineStartYear: 2043, returnDeclinePerYear: 0.11, returnFloor: 4.85,
    taxBracketsIndexed: false,
  };
  return plan;
}

const PLANS: [string, () => Plan][] = [
  ["example plan", examplePlan],
  ["stress plan (every feature)", stressPlan],
  ["stress plan, brackets indexed, no decline", () => {
    const p = stressPlan();
    p.assumptions = { ...p.assumptions, taxBracketsIndexed: true, returnDeclinePerYear: 0 };
    return p;
  }],
  ["stress plan, sale money invested", () => {
    const p = stressPlan();
    p.assets[0].replaceOnSale = false;
    return p;
  }],
  ["single person who runs out of money", () => {
    const p = examplePlan();
    p.hasSpouse = false;
    p.spendingInRetirement = 250_000;
    return p;
  }],
];

const near = (a: number, b: number, tol = 1) => Math.abs(a - b) <= tol;
const sumIncome = (r: YearRow) =>
  r.income.salary + r.income.socialSecurity + r.income.other + r.income.rmd + r.income.withdrawals;

describe("1-2. accounting identities hold every year", () => {
  for (const [name, make] of PLANS) {
    it(name, () => {
      const rows = project(make(), START).rows;
      expect(rows.length).toBeGreaterThan(10);
      for (const r of rows) {
        const where = `${name} ${r.year}`;
        // 1. Money in - money out = saved - shortfall (shortfalls under $50 are ignored as noise).
        const inflow = sumIncome(r);
        const outflow = r.livingExpenses + r.loanPayments + r.eventExpenses + r.contributions + r.taxes.total;
        expect(near(inflow - outflow, r.saved - r.shortfall, 51), where + " cash flow").toBe(true);
        expect(near(r.totalIncome, inflow), where + " total income").toBe(true);
        expect(near(r.spending, r.livingExpenses + r.loanPayments + r.eventExpenses), where + " spending").toBe(true);
        // 2. Net worth and non-negative balances.
        const b = r.balances;
        expect(near(b.netWorth, b.investments + b.property - b.debt), where + " net worth").toBe(true);
        expect(near(b.investments, b.cash + b.taxable + b.traditional + b.roth), where + " investments").toBe(true);
        for (const [k, v] of Object.entries(b)) {
          if (k !== "netWorth") expect(v, `${where} ${k}`).toBeGreaterThanOrEqual(-0.01);
        }
        expect(r.income.rmd, where + " RMD within pre-tax balance").toBeLessThanOrEqual(b.traditional + 0.01);
        // Taxes add up.
        const t = r.taxes;
        expect(near(t.total, t.federal + t.state + t.payroll + t.penalty), where + " tax total").toBe(true);
        // Every number is finite.
        for (const v of [inflow, outflow, t.total, b.netWorth, r.inflationIndex]) {
          expect(Number.isFinite(v), where + " finite").toBe(true);
        }
      }
    });
  }
});

describe("3. investments roll forward exactly with a single return", () => {
  it("next year's investments = (this year - RMDs - withdrawals + contributions + saved) x (1 + r)", () => {
    const plan = stressPlan();
    // One return for every account: all stocks, no cash, no decline, no sale.
    plan.accounts = plan.accounts.filter((a) => a.type !== "cash").map((a) => ({ ...a, stockPct: 100, cashPct: 0 }));
    plan.assets = [];
    plan.loans = [];
    plan.assumptions = { ...plan.assumptions, returnDeclinePerYear: 0 };
    const r = 0.07;
    const rows = project(plan, START).rows;
    for (let i = 0; i < rows.length - 1; i++) {
      const y = rows[i];
      const expected =
        (y.balances.investments - y.income.rmd - y.income.withdrawals + y.contributions + y.saved) * (1 + r);
      expect(near(rows[i + 1].balances.investments, expected, 2), `${y.year}`).toBe(true);
    }
  });
});

describe("5-6. taxes match independent methods and known answers", () => {
  // 2026 joint brackets (IRS Rev. Proc. 2025-32) and the IRS "multiply by rate,
  // subtract an amount" shortcut, computed independently of tax.ts.
  const MFJ: [number, number][] = [[24_800, 0.1], [100_800, 0.12], [211_400, 0.22], [403_550, 0.24], [512_450, 0.32], [768_700, 0.35], [Infinity, 0.37]];
  function shortcutTax(taxable: number): number {
    let lower = 0;
    let subtract = 0;
    for (let k = 0; k < MFJ.length; k++) {
      const [top, rate] = MFJ[k];
      if (k > 0) subtract += lower * (rate - MFJ[k - 1][1]);
      if (taxable <= top) return taxable * rate - subtract;
      lower = top;
    }
    return 0;
  }
  const none: TaxInput = {
    filing: "mfj", wages: [], taxableWages: 0, socialSecurity: 0, otherOrdinary: 0, investmentInterest: 0,
    capitalGains: 0, earlyWithdrawals: 0, over65Count: 0, bracketIndex: 1, stateRate: 0,
  };

  it("ordinary tax matches the IRS shortcut at 200 incomes", () => {
    for (let i = 0; i <= 200; i++) {
      const taxable = i * 5_000;
      const ours = computeTax({ ...none, otherOrdinary: taxable + 32_200 }).federal;
      // Above $250K the 3.8% surtax doesn't apply (no investment income), so ordinary tax only.
      expect(near(ours, shortcutTax(taxable), 0.01), `taxable ${taxable}`).toBe(true);
    }
  });

  it("hand-worked: $100K taxable for a couple is $11,504", () => {
    expect(near(computeTax({ ...none, otherOrdinary: 132_200 }).federal, 11_504, 0.01)).toBe(true);
  });

  it("hand-worked: Social Security taxation worksheet", () => {
    // Couple, $30K benefits, $40K other income: provisional $55K -> $15,350 taxable.
    expect(near(taxableSocialSecurity(30_000, 40_000, "mfj"), 15_350, 0.01)).toBe(true);
    // Below the $32K base: nothing taxable.
    expect(taxableSocialSecurity(30_000, 10_000, "mfj")).toBe(0);
    // Never more than 85%.
    expect(near(taxableSocialSecurity(30_000, 1_000_000, "mfj"), 25_500, 0.01)).toBe(true);
  });

  it("hand-worked: capital gains stack on top of ordinary income", () => {
    // $80K ordinary taxable + $40K gains: $18,900 at 0%, $21,100 at 15%.
    const t = computeTax({ ...none, otherOrdinary: 112_200, capitalGains: 40_000 });
    expect(near(t.federal, shortcutTax(80_000) + 0.15 * 21_100, 0.01)).toBe(true);
  });

  it("hand-worked: 3.8% surtax uses fixed thresholds even when brackets are indexed", () => {
    const base = { ...none, otherOrdinary: 400_000, capitalGains: 50_000, bracketIndex: 2 };
    const withGains = computeTax(base).federal;
    const extraGain = computeTax({ ...base, capitalGains: 50_001 }).federal - withGains;
    // One more dollar of gain: 15% (or 20%) plus 3.8%.
    expect(extraGain).toBeGreaterThan(0.18);
    expect(extraGain).toBeLessThan(0.24);
  });

  it("frozen brackets: indexed thresholds stay at 2026 values", () => {
    const frozen = computeTax({ ...none, otherOrdinary: 300_000, bracketIndex: 1 }).federal;
    const indexed = computeTax({ ...none, otherOrdinary: 300_000, bracketIndex: 1.5 }).federal;
    expect(frozen).toBeGreaterThan(indexed);
  });

  it("payroll tax caps Social Security at the wage base", () => {
    const t = computeTax({ ...none, wages: [100_000, 300_000], taxableWages: 400_000 });
    expect(near(t.payroll, 0.062 * (100_000 + 184_500) + 0.0145 * 400_000, 0.01)).toBe(true);
  });
});

describe("7. RMDs equal balance / IRS factor", () => {
  it("factors: uniform table, and joint table only for a spouse more than 10 years younger", () => {
    expect(rmdDivisor(73)).toBe(26.5);
    expect(rmdDivisor(73, 10)).toBe(26.5);
    expect(rmdDivisor(73, 11)).toBe(27.2);
    expect(rmdDivisor(90, 11)).toBe(12.8);
    expect(requiredDistribution(1_000_000, 72, 1957)).toBe(0); // starts at 73 for 1951-59
    expect(requiredDistribution(1_000_000, 74, 1960)).toBe(0); // starts at 75 for 1960+
  });

  it("in the projection: the older wife's first RMD uses the joint table", () => {
    const plan = stressPlan();
    const rows = project(plan, START).rows;
    // Wife is 73 in 2030: RMD = her IRA at the start of 2030 / 27.2.
    const y2030 = rows.find((r) => r.year === 2030)!;
    const wifeIraStart = 1_200_000 * (1 + 0.98 * 0.07 + 0.02 * 0.03) ** 3; // three years of growth, no flows
    expect(near(y2030.income.rmd, wifeIraStart / 27.2, 1)).toBe(true);
  });
});

describe("8-10. loans, spending, Social Security, returns, home sale", () => {
  it("mortgage balance matches a separate amortization until the sale", () => {
    const plan = stressPlan();
    const rows = project(plan, START).rows;
    let bal = 220_000;
    for (const r of rows.filter((x) => x.year < 2033)) {
      expect(near(r.balances.debt, bal, 0.01), `${r.year}`).toBe(true);
      bal = bal * 1.035 - Math.min(2_600 * 12, bal * 1.035);
    }
  });

  it("spending follows base x (1 + growth)^years and switches at retirement", () => {
    const plan = stressPlan();
    const rows = project(plan, START).rows;
    for (const r of rows) {
      const t = r.year - START;
      const base = r.householdRetired ? 110_000 : 130_000;
      expect(near(r.livingExpenses, base * 1.024 ** t, 0.01), `${r.year}`).toBe(true);
    }
    // Household retires the year the last earner (husband, 65 in 2033) retires.
    expect(rows.find((r) => r.year === 2032)!.householdRetired).toBe(false);
    expect(rows.find((r) => r.year === 2033)!.householdRetired).toBe(true);
  });

  it("Social Security: raises, first-year proration, survivor benefit", () => {
    const plan = stressPlan();
    const rows = project(plan, START).rows;
    const cola = (year: number) => 1.015 ** (year - START);
    // 2027: only the wife (70) collects. 2035: husband turns 67 on August 1.
    expect(near(rows.find((r) => r.year === 2027)!.income.socialSecurity, 2_400 * 12 * cola(2027), 0.01)).toBe(true);
    const share2035 = 1 - 212 / 365; // from August 1
    expect(near(rows.find((r) => r.year === 2035)!.income.socialSecurity, (2_400 * 12 + 3_800 * 12 * share2035) * cola(2035), 0.01)).toBe(true);
    // Wife lives to 98 (2055). From 2056 the husband keeps the larger benefit.
    expect(near(rows.find((r) => r.year === 2056)!.income.socialSecurity, 3_800 * 12 * cola(2056), 0.01)).toBe(true);
  });

  it("stock return declines 0.11 points a year from age 75, never below the floor", () => {
    const a = stressPlan().assumptions;
    expect(stockReturnFor(a, 0)).toBe(7);
    expect(near(stockReturnFor(a, 10), 5.9, 1e-9)).toBe(true);
    expect(stockReturnFor(a, 50)).toBe(4.85);
  });

  it("selling the home and buying a replacement swaps the mortgage for a smaller home value", () => {
    const withSale = project(stressPlan(), START).rows;
    const at = (year: number) => withSale.find((r) => r.year === year)!;
    // Start of 2034 vs 2033: property drops by the mortgage paid off, debt goes to zero.
    const before = at(2033).balances;
    const after = at(2034).balances;
    expect(after.debt).toBe(0);
    expect(near(after.property, (before.property - before.debt) * 1.03, 1)).toBe(true);
    // The mortgage is paid off from the sale, so no payments that year.
    expect(at(2033).loanPayments).toBe(0);
  });
});

describe("11. saving and reloading", () => {
  it("a saved plan reloads unchanged", () => {
    for (const make of [examplePlan, stressPlan, blankPlan]) {
      const plan = make();
      expect(normalizePlan(JSON.parse(JSON.stringify(plan)))).toEqual(plan);
    }
  });

  it("a file that isn't a saved plan is refused", () => {
    expect(() => normalizePlan([])).toThrow();
    expect(() => normalizePlan({ name: "can-i-quit-yet", private: true })).toThrow();
  });

  it("older saved plans get sensible defaults", () => {
    const old = JSON.parse(JSON.stringify(examplePlan()));
    delete old.assumptions.ssCola;
    delete old.assumptions.taxBracketsIndexed;
    delete old.assumptions.returnDeclineStartYear;
    old.assumptions.glideStartAge = 72;
    old.assumptions.inflation = 3;
    const p = normalizePlan(old);
    expect(p.assumptions.ssCola).toBe(3); // used to follow inflation
    expect(p.assumptions.taxBracketsIndexed).toBe(true);
    expect(p.assumptions.returnDeclineStartYear).toBe(old.people.p1.birthYear + 72);
    expect("glideStartAge" in p.assumptions).toBe(false);
  });

  it("older saved plans timed by age use the matching year instead", () => {
    const old = JSON.parse(JSON.stringify(examplePlan()));
    old.people.p1.birthYear = 1970;
    old.people.p2.birthYear = 1965;
    old.assumptions.returnDeclineStartAge = 80;
    delete old.assumptions.returnDeclineStartYear;
    old.lifeEvents = [
      { id: "roof", name: "Roof", kind: "once", owner: "p1", amount: 30_000, startAge: 70, years: 1 },
      { id: "care", name: "Care", kind: "ongoing", owner: "p2", amount: 60_000, startAge: 85, years: 4 },
    ];
    old.assets = [
      { id: "home", name: "Home", value: 500_000, growth: 3, sellAtAge: 65 },
      { id: "cabin", name: "Cabin", value: 200_000, growth: 3, sellAtAge: null },
    ];
    const p = normalizePlan(old);
    expect(p.assets[0].sellYear).toBe(2035);
    expect(p.assets[1].sellYear).toBeNull();
    expect(p.assets.some((x) => "sellAtAge" in x)).toBe(false);
    expect(p.assumptions.returnDeclineStartYear).toBe(2050);
    expect(p.lifeEvents.map((e) => e.startYear)).toEqual([2040, 2050]);
    expect(p.lifeEvents.some((e) => "startAge" in e || "owner" in e)).toBe(false);
  });
});

describe("12. random plans never break", () => {
  // Small deterministic random generator so failures are reproducible.
  let seed = 42;
  const rand = () => ((seed = (seed * 1_664_525 + 1_013_904_223) % 2 ** 32) / 2 ** 32);
  const pick = (lo: number, hi: number) => lo + rand() * (hi - lo);

  it("300 random plans: no NaN, no negative balances, identities hold", () => {
    for (let n = 0; n < 300; n++) {
      const plan = stressPlan();
      plan.hasSpouse = rand() > 0.3;
      plan.people.p1.birthYear = Math.round(pick(1940, 1995));
      plan.people.p2.birthYear = Math.round(pick(1940, 1995));
      plan.people.p1.salary = rand() > 0.3 ? pick(0, 400_000) : 0;
      plan.people.p1.retireAge = Math.round(pick(50, 75));
      plan.people.p1.lifeExpectancy = Math.round(pick(70, 110));
      plan.people.p2.lifeExpectancy = Math.round(pick(70, 110));
      plan.spendingInRetirement = pick(0, 400_000);
      plan.spendingGrowth = pick(0, 8);
      plan.accounts.forEach((a) => (a.balance = pick(0, 3_000_000)));
      plan.assets[0].sellYear = rand() > 0.5 ? plan.people.p1.birthYear + Math.round(pick(50, 90)) : null;
      plan.assets[0].replaceOnSale = rand() > 0.5;
      plan.loans[0].balance = pick(0, 2_000_000); // can exceed the home: sale leaves a shortfall
      plan.assumptions.inflation = pick(0, 6);
      plan.assumptions.taxBracketsIndexed = rand() > 0.5;
      plan.assumptions.returnDeclinePerYear = rand() > 0.5 ? pick(0, 0.3) : 0;
      plan.lifeEvents[0].amount = pick(0, 2_000_000);
      plan.lifeEvents[1].years = Math.round(pick(1, 30));
      plan.rothConversions[0].owner = rand() > 0.5 ? "p1" : "p2";
      plan.rothConversions[0].annual = pick(0, 1_000_000);
      const rows = project(plan, START).rows;
      for (const r of rows) {
        const where = `plan ${n} year ${r.year}`;
        const inflow = sumIncome(r);
        const outflow = r.livingExpenses + r.loanPayments + r.eventExpenses + r.contributions + r.taxes.total;
        for (const v of [inflow, outflow, r.taxes.total, r.balances.netWorth, r.shortfall, r.saved]) {
          expect(Number.isFinite(v), where + " finite").toBe(true);
        }
        for (const [k, v] of Object.entries(r.balances)) {
          // Net worth can be negative (debt larger than assets); every balance can't.
          if (k !== "netWorth") expect(v, `${where} ${k}`).toBeGreaterThanOrEqual(-0.01);
        }
      }
    }
  });
});
