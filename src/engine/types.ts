// Everything the user can enter. All money is in today's dollars unless a
// field says otherwise; all rates are annual percentages (7 means 7%).

export type PersonId = "p1" | "p2";
/** Taxable and cash accounts can be held jointly; retirement accounts can't. */
export type Owner = PersonId | "joint";

export interface Person {
  name: string;
  birthYear: number;
  /** Birthday (month 1-12, day 1-31). Retirement happens on the birthday they reach retireAge. */
  birthMonth: number;
  birthDay: number;
  retireAge: number;
  /** The plan runs until this person reaches this age. */
  lifeExpectancy: number;
  /** Gross annual salary today. Stops at retireAge. */
  salary: number;
  /** Expected yearly raise, nominal %. */
  salaryGrowth: number;
  /** Monthly Social Security benefit at the claiming age, in today's dollars (from ssa.gov). */
  ssMonthly: number;
  ssClaimAge: number;
}

export type AccountType = "taxable" | "traditional" | "roth" | "cash";

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  owner: Owner;
  balance: number;
  /** Annual contribution in today's dollars, until the owner retires (joint: until both retire). Include any employer match. */
  contribution: number;
  /** Share in stocks (0-100). Ignored for cash accounts. */
  stockPct: number;
  /** Share in cash (0-100). Whatever isn't stocks or cash is bonds. Ignored for cash accounts. */
  cashPct: number;
  /** Taxable accounts only: what was paid for the holdings (the untaxed part of a sale). */
  costBasis: number;
}

export interface OtherIncome {
  id: string;
  name: string;
  owner: PersonId;
  /** Annual amount. In today's dollars if inflationAdjusted, otherwise a fixed dollar amount. */
  annual: number;
  startAge: number;
  endAge: number;
  inflationAdjusted: boolean;
  taxable: boolean;
}

/** An unexpected cost: a one-time hit, or an ongoing yearly cost for some years. */
export interface LifeEvent {
  id: string;
  name: string;
  kind: "once" | "ongoing";
  /** Cost in today's dollars (per year if ongoing). Rises with inflation. */
  amount: number;
  /** The year it happens (or starts, if ongoing). */
  startYear: number;
  /** Ongoing events: how many years the cost lasts. */
  years: number;
}

/**
 * Moving money from pre-tax accounts to a Roth each year. What's converted is
 * taxed as ordinary income that year, then grows tax-free in the Roth.
 */
export interface RothConversion {
  id: string;
  name: string;
  /** Whose pre-tax accounts are converted, into their own Roth. */
  owner: PersonId;
  /** Amount converted each year. In today's dollars if inflationAdjusted, otherwise the same dollar amount every year. */
  annual: number;
  startAge: number;
  endAge: number;
  /** Raise the amount with inflation each year. Missing means yes: conversions saved before this setting rose with inflation. */
  inflationAdjusted?: boolean;
}

export interface Asset {
  id: string;
  name: string;
  value: number;
  /** Expected yearly appreciation, nominal %. */
  growth: number;
  /** Sell in this year (null: keep it). Proceeds go to the taxable account. */
  sellYear?: number | null;
  /** On sale, use the money (after paying off its loan) to buy a replacement outright. */
  replaceOnSale?: boolean;
}

export interface Loan {
  id: string;
  name: string;
  balance: number;
  /** Interest rate, %. */
  rate: number;
  monthlyPayment: number;
  /** Id of the asset this loan is secured by: it's paid off from that asset's sale. */
  securedBy?: string;
}

export interface Assumptions {
  stockReturn: number;
  bondReturn: number;
  cashReturn: number;
  inflation: number;
  /** Flat state income tax rate on taxable income (Social Security excluded). */
  stateTaxRate: number;
  /**
   * Yearly dividend yield on stocks, %. In taxable accounts, dividends and
   * bond/cash interest are taxed every year (then reinvested).
   */
  dividendYield: number;
  /** Yearly Social Security cost-of-living raise, %. */
  ssCola: number;
  /**
   * Stock returns shrink as the household ages. After returnDeclineStartYear,
   * the stock return drops returnDeclinePerYear points a year in every
   * account, but never below returnFloor. 0 turns it off.
   */
  returnDeclineStartYear: number;
  returnDeclinePerYear: number;
  returnFloor: number;
  /** Raise tax brackets, the standard deduction and other thresholds with inflation each year. */
  taxBracketsIndexed: boolean;
}

export interface Plan {
  hasSpouse: boolean;
  people: Record<PersonId, Person>;
  /** Spending in the first year, not counting loan payments. */
  spendingBeforeRetirement: number;
  spendingInRetirement: number;
  /** How much spending rises each year, nominal %. */
  spendingGrowth: number;
  accounts: Account[];
  otherIncome: OtherIncome[];
  assets: Asset[];
  loans: Loan[];
  lifeEvents: LifeEvent[];
  rothConversions: RothConversion[];
  assumptions: Assumptions;
}

// ---- Projection output ----------------------------------------------------

export interface IncomeBySource {
  salary: number;
  socialSecurity: number;
  other: number;
  rmd: number;
  withdrawals: number;
}

export interface TaxBreakdown {
  federal: number;
  state: number;
  payroll: number;
  penalty: number;
  total: number;
}

export interface YearRow {
  year: number;
  /** Age of each person this year; null once they have passed their life expectancy. */
  ages: Record<PersonId, number | null>;
  /** (1 + inflation)^t, for converting to today's dollars. */
  inflationIndex: number;
  /** Gross income by source (nominal dollars). */
  income: IncomeBySource;
  totalIncome: number;
  taxes: TaxBreakdown;
  /** Spending (not loan payments). */
  livingExpenses: number;
  loanPayments: number;
  /** Costs of unexpected life events this year. */
  eventExpenses: number;
  /** Amount moved from pre-tax accounts to a Roth this year (taxed, not spendable). */
  rothConversions: number;
  /** livingExpenses + loanPayments + eventExpenses: spending, before taxes. */
  spending: number;
  contributions: number;
  /** Income left over after spending, taxes and contributions, reinvested. */
  saved: number;
  /** Spending that could not be paid because accounts were empty. */
  shortfall: number;
  /** Balances at the start of the year (nominal dollars). */
  balances: {
    cash: number;
    taxable: number;
    traditional: number;
    roth: number;
    investments: number;
    property: number;
    debt: number;
    netWorth: number;
  };
  householdRetired: boolean;
}

export interface Milestone {
  year: number;
  label: string;
  kind: "retire" | "ss" | "rmd" | "depleted" | "death" | "sale";
}

export interface Projection {
  rows: YearRow[];
  milestones: Milestone[];
  /** First year with a shortfall, if any. */
  depletionYear: number | null;
}
