import type { Account, Asset, LifeEvent, Loan, OtherIncome, Person, Plan, RothConversion } from "./types";

/** A realistic example household so the chart has something to show on first open. */
export function examplePlan(): Plan {
  return {
    hasSpouse: true,
    people: {
      p1: {
        name: "You",
        birthYear: 1964,
        birthMonth: 1,
        birthDay: 1,
        retireAge: 65,
        lifeExpectancy: 92,
        salary: 120_000,
        salaryGrowth: 3,
        ssMonthly: 3_100,
        ssClaimAge: 67,
      },
      p2: {
        name: "Spouse",
        birthYear: 1967,
        birthMonth: 1,
        birthDay: 1,
        retireAge: 64,
        lifeExpectancy: 94,
        salary: 75_000,
        salaryGrowth: 3,
        ssMonthly: 2_000,
        ssClaimAge: 67,
      },
    },
    spendingBeforeRetirement: 95_000,
    spendingInRetirement: 85_000,
    spendingGrowth: 2.5,
    accounts: [
      account({ name: "401(k)", type: "traditional", owner: "p1", balance: 680_000, contribution: 24_000, stockPct: 70 }),
      account({ name: "403(b)", type: "traditional", owner: "p2", balance: 310_000, contribution: 15_000, stockPct: 60 }),
      account({ name: "Roth IRA", type: "roth", owner: "p1", balance: 95_000, stockPct: 80 }),
      account({ name: "Brokerage", type: "taxable", owner: "p1", balance: 240_000, costBasis: 150_000, stockPct: 70 }),
      account({ name: "Savings", type: "cash", owner: "p1", balance: 45_000 }),
    ],
    otherIncome: [],
    lifeEvents: [],
    rothConversions: [],
    assets: [asset({ name: "Home", value: 650_000, growth: 3.5 })],
    loans: [loan({ name: "Mortgage", balance: 185_000, rate: 3.25, monthlyPayment: 1_650 })],
    assumptions: {
      stockReturn: 7,
      bondReturn: 4.5,
      cashReturn: 3,
      inflation: 2.5,
      stateTaxRate: 4.5,
      ssCola: 2.5,
      dividendYield: 1.5,
      returnDeclineStartYear: 1964 + 75, // when person 1 turns 75
      returnDeclinePerYear: 0,
      returnFloor: 4,
      taxBracketsIndexed: true,
    },
  };
}

/** A person with nothing filled in. 0 means "not entered" for the ages and birth year. */
export function blankPerson(): Person {
  return {
    name: "",
    birthYear: 0,
    birthMonth: 1,
    birthDay: 1,
    retireAge: 0,
    lifeExpectancy: 0,
    salary: 0,
    salaryGrowth: 0,
    ssMonthly: 0,
    ssClaimAge: 0,
  };
}

/** An empty plan for starting from scratch: only the market and tax assumptions are kept. */
export function blankPlan(): Plan {
  const plan = examplePlan();
  return {
    ...plan,
    hasSpouse: false,
    people: { p1: blankPerson(), p2: blankPerson() },
    spendingBeforeRetirement: 0,
    spendingInRetirement: 0,
    spendingGrowth: 0,
    accounts: [],
    otherIncome: [],
    lifeEvents: [],
    rothConversions: [],
    assets: [],
    loans: [],
  };
}

/**
 * The plan is still the example, untouched. Ids are made fresh each time the
 * example is built, so they don't count.
 */
export function isExamplePlan(plan: Plan): boolean {
  return sameIgnoringIds(plan, examplePlan());
}

function sameIgnoringIds(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = (o: object) =>
    Object.entries(o)
      .filter(([k, v]) => k !== "id" && v !== undefined)
      .map(([k]) => k);
  const ka = keys(a);
  return (
    ka.length === keys(b).length &&
    ka.every((k) => sameIgnoringIds((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  );
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function account(fields: Partial<Account> = {}): Account {
  return {
    id: newId(),
    name: "New account",
    type: "taxable",
    owner: "p1",
    balance: 0,
    contribution: 0,
    stockPct: 60,
    cashPct: 0,
    costBasis: 0,
    ...fields,
  };
}

export function otherIncome(fields: Partial<OtherIncome> = {}): OtherIncome {
  return {
    id: newId(),
    name: "Pension",
    owner: "p1",
    annual: 0,
    startAge: 65,
    endAge: 120,
    inflationAdjusted: false,
    taxable: true,
    ...fields,
  };
}

export function asset(fields: Partial<Asset> = {}): Asset {
  return { id: newId(), name: "Property", value: 0, growth: 3, sellYear: null, replaceOnSale: false, ...fields };
}

export function loan(fields: Partial<Loan> = {}): Loan {
  return { id: newId(), name: "Loan", balance: 0, rate: 5, monthlyPayment: 0, securedBy: "", ...fields };
}

export function lifeEvent(fields: Partial<LifeEvent> = {}): LifeEvent {
  return {
    id: newId(),
    name: "Health emergency",
    kind: "once",
    amount: 50_000,
    startYear: new Date().getFullYear() + 10,
    years: 5,
    ...fields,
  };
}

export function rothConversion(fields: Partial<RothConversion> = {}): RothConversion {
  return {
    id: newId(),
    name: "Roth conversion",
    owner: "p1",
    annual: 50_000,
    startAge: 65,
    endAge: 72,
    inflationAdjusted: true,
    ...fields,
  };
}
