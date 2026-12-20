import { describe, expect, it } from "vitest";
import { computeTax, taxableSocialSecurity } from "./tax";
import { requiredDistribution, rmdStartAge } from "./rmd";
import { defaultStartYear, project } from "./project";
import { account, asset, blankPlan, examplePlan, lifeEvent, loan, otherIncome, rothConversion } from "./defaults";
import type { Plan } from "./types";

const baseTax = {
  wages: [] as number[],
  investmentInterest: 0,
  taxableWages: 0,
  socialSecurity: 0,
  otherOrdinary: 0,
  capitalGains: 0,
  earlyWithdrawals: 0,
  over65Count: 0,
  bracketIndex: 1,
  stateRate: 0,
};

describe("tax", () => {
  it("applies 2026 joint brackets after the standard deduction", () => {
    const t = computeTax({ ...baseTax, filing: "mfj", taxableWages: 100_000 });
    // 100,000 - 32,200 = 67,800 taxable: 24,800 at 10% + 43,000 at 12%
    expect(t.federal).toBeCloseTo(7_640, 0);
  });

  it("charges payroll tax on wages, capped for Social Security", () => {
    const t = computeTax({ ...baseTax, filing: "single", wages: [300_000], taxableWages: 300_000 });
    expect(t.payroll).toBeCloseTo(184_500 * 0.062 + 300_000 * 0.0145, 0);
  });

  it("leaves Social Security untaxed at low income and taxes up to 85% at high income", () => {
    expect(taxableSocialSecurity(20_000, 10_000, "single")).toBe(0);
    expect(taxableSocialSecurity(40_000, 200_000, "mfj")).toBeCloseTo(34_000, 0);
  });

  it("taxes capital gains at 0% inside the bottom band", () => {
    const t = computeTax({ ...baseTax, filing: "mfj", capitalGains: 60_000 });
    expect(t.federal).toBe(0);
  });

  it("adds the 3.8% investment income surtax above $250K for couples", () => {
    const below = computeTax({ ...baseTax, filing: "mfj", otherOrdinary: 200_000, capitalGains: 40_000 });
    const above = computeTax({ ...baseTax, filing: "mfj", otherOrdinary: 300_000, capitalGains: 40_000 });
    const aboveNoGains = computeTax({ ...baseTax, filing: "mfj", otherOrdinary: 340_000 });
    // Below: no surtax. Above: 3.8% on the $40K of gains (income is $90K over the line).
    expect(below.federal).toBeLessThan(above.federal);
    const ordinaryOnly = computeTax({ ...baseTax, filing: "mfj", otherOrdinary: 300_000 });
    const gainsTaxWithoutSurtax = 0.15 * 40_000;
    expect(above.federal - ordinaryOnly.federal).toBeCloseTo(gainsTaxWithoutSurtax + 0.038 * 40_000, 0);
    expect(aboveNoGains.federal).toBeGreaterThan(0);
  });

  it("applies the 10% early-withdrawal penalty", () => {
    const t = computeTax({ ...baseTax, filing: "single", otherOrdinary: 20_000, earlyWithdrawals: 20_000 });
    expect(t.penalty).toBeCloseTo(2_000, 5);
  });
});

describe("rmd", () => {
  it("uses the SECURE 2.0 start ages", () => {
    expect(rmdStartAge(1957)).toBe(73);
    expect(rmdStartAge(1962)).toBe(75);
  });

  it("uses the joint life table when the spouse is more than 10 years younger", () => {
    expect(requiredDistribution(272_000, 73, 1957, 11)).toBeCloseTo(10_000, 5); // 272,000 / 27.2
    expect(requiredDistribution(265_000, 73, 1957, 10)).toBeCloseTo(10_000, 5); // uniform: 26.5
  });

  it("divides by the uniform lifetime factor", () => {
    expect(requiredDistribution(265_000, 73, 1952)).toBeCloseTo(10_000, 5);
    expect(requiredDistribution(265_000, 72, 1952)).toBe(0);
  });
});

/** A one-person plan with no growth, inflation or taxes on its cash. */
function simplePlan(): Plan {
  const plan = blankPlan();
  plan.people.p1 = { ...plan.people.p1, birthYear: 1960, retireAge: 60, lifeExpectancy: 80 };
  plan.spendingInRetirement = 10_000;
  plan.spendingGrowth = 0;
  plan.accounts = [account({ type: "cash", balance: 100_000 })];
  plan.assumptions = {
    stockReturn: 0,
    bondReturn: 0,
    cashReturn: 0,
    inflation: 0,
    stateTaxRate: 0,
    ssCola: 0,
    returnDeclineStartYear: 2035,
    returnDeclinePerYear: 0,
    returnFloor: 0,
    taxBracketsIndexed: true,
    dividendYield: 0,
  };
  return plan;
}

describe("projection", () => {
  it("starts this year through June 30 and next year from July 1", () => {
    expect(defaultStartYear(new Date(2027, 0, 1))).toBe(2027);
    expect(defaultStartYear(new Date(2027, 5, 30, 23, 59))).toBe(2027);
    expect(defaultStartYear(new Date(2027, 6, 1))).toBe(2028);
    expect(defaultStartYear(new Date(2026, 11, 19))).toBe(2027);
    expect(defaultStartYear(new Date(2026, 11, 31, 23, 59))).toBe(2027);
  });

  it("runs out of cash exactly when spending exhausts it", () => {
    const result = project(simplePlan(), 2026);
    expect(result.rows[0].income.withdrawals).toBeCloseTo(10_000, 5);
    expect(result.depletionYear).toBe(2036);
    expect(result.rows[10].shortfall).toBeCloseTo(10_000, 5);
  });

  it("grows spending at its own rate", () => {
    const plan = simplePlan();
    plan.accounts = [account({ type: "cash", balance: 10_000_000 })];
    plan.spendingInRetirement = 100_000;
    plan.spendingGrowth = 6;
    const year10 = project(plan, 2026).rows[10];
    expect(year10.livingExpenses).toBeCloseTo(100_000 * 1.06 ** 10, 5);
    expect(year10.spending).toBeCloseTo(year10.livingExpenses, 5);
  });

  it("pays salary in the retirement year only until the birthday", () => {
    const plan = simplePlan();
    plan.people.p1 = {
      ...plan.people.p1,
      birthYear: 1970,
      birthMonth: 8,
      birthDay: 1,
      retireAge: 65,
      lifeExpectancy: 90,
      salary: 100_000,
      salaryGrowth: 0,
    };
    const rows = project(plan, 2027).rows;
    const salaryIn = (year: number) => rows.find((r) => r.year === year)!.income.salary;
    expect(salaryIn(2034)).toBeCloseTo(100_000, 5);
    expect(salaryIn(2035)).toBeCloseTo((100_000 * 212) / 365, 5); // Jan 1 - Jul 31
    expect(salaryIn(2036)).toBe(0);
  });

  it("starts Social Security on the birthday in the claiming year", () => {
    const plan = simplePlan();
    plan.people.p1 = {
      ...plan.people.p1,
      birthYear: 1970,
      birthMonth: 8,
      birthDay: 1,
      lifeExpectancy: 90,
      ssMonthly: 1_000,
      ssClaimAge: 67,
    };
    const rows = project(plan, 2027).rows;
    const ssIn = (year: number) => rows.find((r) => r.year === year)!.income.socialSecurity;
    expect(ssIn(2036)).toBe(0);
    expect(ssIn(2037)).toBeCloseTo((12_000 * 153) / 365, 5); // Aug 1 - Dec 31
    expect(ssIn(2038)).toBeCloseTo(12_000, 5);
  });

  it("raises Social Security by its own yearly rate, not inflation", () => {
    const plan = simplePlan();
    plan.people.p1 = { ...plan.people.p1, ssMonthly: 1_000, ssClaimAge: 62 };
    plan.assumptions = { ...plan.assumptions, inflation: 3, ssCola: 1.5 };
    const rows = project(plan, 2026).rows; // born 1960: already collecting
    expect(rows[10].income.socialSecurity).toBeCloseTo(12_000 * 1.015 ** 10, 5);
  });

  it("lowers the stock return a little each year, down to a floor", () => {
    const plan = simplePlan(); // person 1 born 1960
    plan.spendingInRetirement = 0;
    plan.assumptions = {
      ...plan.assumptions,
      stockReturn: 8,
      bondReturn: 4,
      returnDeclineStartYear: 2030,
      returnDeclinePerYear: 1,
      returnFloor: 5,
    };
    plan.accounts = [account({ type: "roth", balance: 100_000, stockPct: 60, cashPct: 0 })];
    const rows = project(plan, 2030).rows; // age 70 in 2030
    const growth = (i: number) => rows[i + 1].balances.roth / rows[i].balances.roth - 1;
    expect(growth(0)).toBeCloseTo(0.6 * 0.08 + 0.4 * 0.04, 10); // age 70: not started
    expect(growth(1)).toBeCloseTo(0.6 * 0.07 + 0.4 * 0.04, 10); // 1 year in: stocks earn 7%
    expect(growth(5)).toBeCloseTo(0.6 * 0.05 + 0.4 * 0.04, 10); // floor: stocks earn 5%
  });

  it("taxes dividends and interest in a taxable account every year", () => {
    const plan = simplePlan();
    plan.spendingInRetirement = 0;
    plan.assumptions = { ...plan.assumptions, stockReturn: 7, bondReturn: 4, stateTaxRate: 5, dividendYield: 2 };
    plan.accounts = [account({ type: "taxable", balance: 2_000_000, costBasis: 2_000_000, stockPct: 50, cashPct: 0 })];
    const rows = project(plan, 2026).rows;
    // $20K of dividends + $40K of interest: no withdrawals, but taxes are owed.
    expect(rows[0].income.withdrawals).toBeGreaterThan(0);
    expect(rows[0].taxes.total).toBeGreaterThan(0);
    const noDividends = project({ ...plan, assumptions: { ...plan.assumptions, dividendYield: 0, bondReturn: 0 } }, 2026).rows;
    expect(noDividends[0].taxes.total).toBe(0);
  });

  it("taxes more over time when brackets don't rise with inflation", () => {
    const plan = simplePlan();
    plan.accounts = [account({ type: "cash", balance: 10_000_000 })];
    plan.otherIncome = [otherIncome({ annual: 100_000, startAge: 60, endAge: 120, inflationAdjusted: true })];
    plan.assumptions = { ...plan.assumptions, inflation: 3 };
    const indexed = project(plan, 2026).rows;
    plan.assumptions = { ...plan.assumptions, taxBracketsIndexed: false };
    const frozen = project(plan, 2026).rows;
    expect(frozen[0].taxes.total).toBeCloseTo(indexed[0].taxes.total, 5); // same in 2026
    expect(frozen[12].taxes.total).toBeGreaterThan(indexed[12].taxes.total * 1.2);
  });

  it("sells an asset, pays off its loan, and invests the rest", () => {
    const plan = simplePlan(); // person 1 born 1960
    plan.spendingInRetirement = 0;
    plan.accounts = [account({ type: "taxable", balance: 0 })];
    plan.assets = [asset({ id: "home", name: "Home", value: 500_000, growth: 0, sellYear: 2028 })];
    plan.loans = [loan({ balance: 200_000, rate: 0, monthlyPayment: 1_000, securedBy: "home" })];
    const rows = project(plan, 2026).rows;
    const at = (year: number) => rows.find((r) => r.year === year)!;
    // Two years of $12K payments before the sale in 2028.
    expect(at(2028).balances.debt).toBeCloseTo(176_000, 5);
    expect(at(2028).loanPayments).toBe(0);
    expect(at(2029).balances.property).toBe(0);
    expect(at(2029).balances.debt).toBe(0);
    expect(at(2029).balances.taxable).toBeCloseTo(500_000 - 176_000, 5);
  });

  it("can use the sale money to buy a replacement instead of investing it", () => {
    const plan = simplePlan(); // person 1 born 1960
    plan.spendingInRetirement = 0;
    plan.accounts = [account({ type: "taxable", balance: 0 })];
    plan.assets = [asset({ id: "home", value: 500_000, growth: 0, sellYear: 2028, replaceOnSale: true })];
    plan.loans = [loan({ balance: 200_000, rate: 0, monthlyPayment: 1_000, securedBy: "home" })];
    const rows = project(plan, 2026).rows;
    const after = rows.find((r) => r.year === 2029)!;
    expect(after.balances.debt).toBe(0);
    expect(after.balances.property).toBeCloseTo(500_000 - 176_000, 5); // new home, no loan
    expect(after.balances.taxable).toBe(0); // nothing invested
    expect(after.loanPayments).toBe(0);
  });

  it("blends stock, bond and cash returns", () => {
    const plan = simplePlan();
    plan.spendingInRetirement = 0;
    plan.assumptions = { ...plan.assumptions, stockReturn: 8, bondReturn: 4, cashReturn: 2 };
    plan.accounts = [account({ type: "roth", balance: 100_000, stockPct: 50, cashPct: 25 })];
    const rows = project(plan, 2026).rows;
    // 50% × 8% + 25% bonds × 4% + 25% × 2% = 5.5%
    expect(rows[1].balances.roth).toBeCloseTo(105_500, 5);
  });

  it("starts net worth at what was entered", () => {
    const plan = examplePlan();
    const row = project(plan, 2026).rows[0];
    const accounts = plan.accounts.reduce((s, a) => s + a.balance, 0);
    expect(row.balances.netWorth).toBeCloseTo(accounts + 650_000 - 185_000, 5);
  });

  it("covers spending and taxes exactly once retired, while money lasts", () => {
    const result = project(examplePlan(), 2026);
    const retired = result.rows.filter(
      (r) => r.householdRetired && r.shortfall === 0 && r.saved === 0,
    );
    expect(retired.length).toBeGreaterThan(5);
    for (const r of retired) {
      expect(r.totalIncome - r.taxes.total).toBeCloseTo(r.spending, -1);
    }
  });

  it("takes RMDs from traditional accounts at the start age", () => {
    const result = project(examplePlan(), 2026);
    const at75 = result.rows.find((r) => r.ages.p1 === 75)!;
    const at74 = result.rows.find((r) => r.ages.p1 === 74)!;
    expect(at74.income.rmd).toBe(0);
    expect(at75.income.rmd).toBeGreaterThan(0);
  });

  it("charges a one-time life event once, in today's dollars", () => {
    const plan = simplePlan();
    plan.assumptions.inflation = 3;
    plan.accounts = [account({ type: "cash", balance: 10_000_000 })];
    plan.lifeEvents = [lifeEvent({ kind: "once", amount: 50_000, startYear: 2030 })];
    const rows = project(plan, 2026).rows;
    const at = (age: number) => rows.find((r) => r.ages.p1 === age)!;
    expect(at(69).eventExpenses).toBe(0);
    expect(at(70).eventExpenses).toBeCloseTo(50_000 * at(70).inflationIndex, 5);
    expect(at(70).spending).toBeCloseTo(at(70).livingExpenses + at(70).eventExpenses, 5);
    expect(at(71).eventExpenses).toBe(0);
  });

  it("charges an ongoing life event every year for its length", () => {
    const plan = simplePlan();
    plan.accounts = [account({ type: "cash", balance: 10_000_000 })];
    plan.lifeEvents = [lifeEvent({ kind: "ongoing", amount: 30_000, startYear: 2030, years: 3 })];
    const charged = project(plan, 2026).rows.filter((r) => r.eventExpenses > 0);
    expect(charged.map((r) => r.ages.p1)).toEqual([70, 71, 72]);
    for (const r of charged) expect(r.eventExpenses).toBeCloseTo(30_000, 5);
  });

  it("converts pre-tax money to Roth: taxed as income that year, then tax-free", () => {
    const base = simplePlan();
    base.accounts = [
      account({ type: "cash", balance: 2_000_000 }),
      account({ type: "traditional", balance: 500_000, stockPct: 0, cashPct: 100 }),
    ];
    const plan = structuredClone(base);
    plan.rothConversions = [rothConversion({ annual: 60_000, startAge: 67, endAge: 68 })];
    const without = project(base, 2026).rows;
    const withConv = project(plan, 2026).rows;
    const at = (rows: typeof without, age: number) => rows.find((r) => r.ages.p1 === age)!;

    // Converted in the two years from 67 to 68, and nowhere else.
    expect(withConv.filter((r) => r.rothConversions > 0).map((r) => r.ages.p1)).toEqual([67, 68]);
    // Taxed as ordinary income: same tax as $60K of other ordinary income at 67.
    const t67 = at(withConv, 67);
    const expected = computeTax({
      ...baseTax,
      filing: "single",
      otherOrdinary: 60_000,
      over65Count: 1,
    });
    expect(t67.taxes.total - at(without, 67).taxes.total).toBeCloseTo(expected.total, 0);
    // Not spendable: the only extra money drawn is what pays that tax.
    expect(t67.income.withdrawals - at(without, 67).income.withdrawals).toBeCloseTo(expected.total, 0);
    expect(t67.totalIncome - t67.taxes.total).toBeCloseTo(t67.spending, 0);
    // The money moves: pre-tax down $120K, Roth up $120K.
    const after = at(withConv, 69).balances;
    const afterWithout = at(without, 69).balances;
    expect(afterWithout.traditional - after.traditional).toBeCloseTo(120_000, 0);
    expect(after.roth).toBeCloseTo(120_000, 0);
  });

  it("converts a fixed amount, or one that rises with inflation", () => {
    const plan = simplePlan();
    plan.assumptions.inflation = 2.5;
    plan.accounts = [
      account({ type: "cash", balance: 2_000_000 }),
      account({ type: "traditional", balance: 1_000_000, stockPct: 0, cashPct: 100 }),
    ];
    const converted = (inflationAdjusted: boolean | undefined) => {
      const conv = rothConversion({ annual: 50_000, startAge: 67, endAge: 69 });
      if (inflationAdjusted === undefined) delete conv.inflationAdjusted;
      else conv.inflationAdjusted = inflationAdjusted;
      plan.rothConversions = [conv];
      return project(plan, 2026).rows.filter((r) => r.rothConversions > 0).map((r) => r.rothConversions);
    };
    // Age 67 is 2027, one year after the plan starts.
    expect(converted(false)).toEqual([50_000, 50_000, 50_000]);
    const rising = [50_000 * 1.025, 50_000 * 1.025 ** 2, 50_000 * 1.025 ** 3];
    converted(true).forEach((v, i) => expect(v).toBeCloseTo(rising[i], 5));
    // Conversions saved before the setting existed rose with inflation.
    converted(undefined).forEach((v, i) => expect(v).toBeCloseTo(rising[i], 5));
  });

  it("starts blank with nothing filled in but the market and tax assumptions", () => {
    const blank = blankPlan();
    expect(blank.assumptions).toEqual(examplePlan().assumptions);
    for (const p of [blank.people.p1, blank.people.p2]) {
      expect([p.name, p.birthYear, p.retireAge, p.lifeExpectancy, p.salary, p.ssMonthly, p.ssClaimAge]).toEqual([
        "", 0, 0, 0, 0, 0, 0,
      ]);
    }
    expect([blank.spendingBeforeRetirement, blank.spendingInRetirement, blank.spendingGrowth]).toEqual([0, 0, 0]);
    expect(blank.accounts.length + blank.assets.length + blank.loans.length).toBe(0);
    // No birthday or plan length yet: nothing to project.
    expect(project(blank, 2027).rows).toEqual([]);
  });

  it("starts Social Security at 67 when the start age is left empty", () => {
    const plan = simplePlan(); // person 1 born 1960
    plan.people.p1 = { ...plan.people.p1, ssMonthly: 1_000, ssClaimAge: 0 };
    const rows = project(plan, 2026).rows;
    const ssAt = (age: number) => rows.find((r) => r.ages.p1 === age)!.income.socialSecurity;
    expect(ssAt(66)).toBe(0);
    expect(ssAt(68)).toBeGreaterThan(0);
  });

  it("gives the survivor the larger Social Security benefit", () => {
    const plan = examplePlan();
    plan.people.p1.lifeExpectancy = 80;
    const rows = project(plan, 2026).rows;
    const lastJoint = rows.find((r) => r.ages.p1 === 80)!;
    const firstSolo = rows.find((r) => r.year === lastJoint.year + 1)!;
    expect(firstSolo.ages.p1).toBeNull();
    const ratio = firstSolo.income.socialSecurity / firstSolo.inflationIndex;
    expect(ratio).toBeCloseTo(3_100 * 12, 0);
  });

  it("stops paying into an account once its owner has died", () => {
    const plan = examplePlan();
    // You retired at 60 and die after 2030; your spouse works until 2047.
    plan.people.p1 = { ...plan.people.p1, birthYear: 1960, retireAge: 60, lifeExpectancy: 70 };
    plan.people.p2 = { ...plan.people.p2, birthYear: 1980, retireAge: 67 };
    const firstSolo = project(plan, 2026).rows.find((r) => r.ages.p1 === null)!;
    // Only the spouse's own 403(b) is still paid into, not your 401(k).
    expect(firstSolo.contributions / firstSolo.inflationIndex).toBeCloseTo(15_000, 0);
  });

  it("counts the household retired once a spouse dies before retiring", () => {
    const plan = examplePlan();
    // You retire in 2029. Your spouse would retire at 70 (2037) but dies after 2035.
    plan.people.p2 = { ...plan.people.p2, retireAge: 70, lifeExpectancy: 68 };
    const row = project(plan, 2027).rows.find((r) => r.year === 2036)!;
    expect(row.householdRetired).toBe(true);
  });

  it("lists only what happens in each person's lifetime", () => {
    const plan = examplePlan();
    plan.people.p1.lifeExpectancy = 66; // dies before Social Security at 67 and RMDs at 75
    const labels = project(plan, 2026).milestones.map((m) => m.label);
    expect(labels).toContain("You: Retires");
    expect(labels).not.toContain("You: Social Security starts");
    expect(labels).not.toContain("You: RMDs start");
  });
});
