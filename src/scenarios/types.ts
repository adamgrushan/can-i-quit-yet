// Scenarios are stored as changes to Baseline, never as full copies. Only the
// inputs a scenario actually changes are kept, so editing Baseline moves every
// scenario with it, and the list of differences is exact.

import type {
  Account,
  Asset,
  Assumptions,
  LifeEvent,
  Loan,
  OtherIncome,
  Person,
  PersonId,
  RothConversion,
} from "../engine/types";

/** Changes to a list of items (accounts, assets...), matched by id. */
export interface ListChanges<T> {
  /** Fields changed on items that are also in Baseline. */
  patches?: Record<string, Partial<T>>;
  /** Items this scenario adds, in full. */
  added?: T[];
  /** Ids of Baseline items this scenario removes. */
  removed?: string[];
}

export interface ScenarioOverrides {
  hasSpouse?: boolean;
  spendingBeforeRetirement?: number;
  spendingInRetirement?: number;
  spendingGrowth?: number;
  people?: Partial<Record<PersonId, Partial<Person>>>;
  assumptions?: Partial<Assumptions>;
  accounts?: ListChanges<Account>;
  otherIncome?: ListChanges<OtherIncome>;
  assets?: ListChanges<Asset>;
  loans?: ListChanges<Loan>;
  lifeEvents?: ListChanges<LifeEvent>;
  rothConversions?: ListChanges<RothConversion>;
}

export interface Scenario {
  id: string;
  name: string;
  /** Which scenario color it draws in (0 is Baseline's). */
  colorIndex: number;
  /** Drawn on the comparison chart. */
  active: boolean;
  /** Exactly one scenario is Baseline: the plan itself, with no overrides. */
  isBaseline?: boolean;
  overrides: ScenarioOverrides;
}

export interface ScenarioState {
  version: 1;
  scenarios: Scenario[];
  selectedId: string;
}
