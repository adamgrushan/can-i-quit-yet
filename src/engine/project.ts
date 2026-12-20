// Year-by-year projection. Each year:
//   1. Collect income: salary, Social Security, pensions/other, RMDs.
//   2. Pay for living expenses, loan payments, contributions and taxes.
//   3. If that leaves a gap, withdraw from accounts (cash -> taxable ->
//      traditional -> Roth), re-solving taxes because withdrawals are taxed.
//   4. Reinvest any leftover income in a taxable account.
//   5. Grow every account, asset and loan for the year.

import { computeTax, BASE_TAX_YEAR, type FilingStatus } from "./tax";
import { requiredDistribution, rmdStartAge } from "./rmd";
import type {
  AccountType,
  IncomeBySource,
  Account,
  Milestone,
  Owner,
  Person,
  PersonId,
  Plan,
  Projection,
  YearRow,
} from "./types";

const WITHDRAWAL_ORDER: AccountType[] = ["cash", "taxable", "traditional", "roth"];
const MAX_YEARS = 100;
/** Shortfalls under this many dollars are rounding noise. */
const SHORTFALL_EPSILON = 50;

interface AccountState {
  type: AccountType;
  owner: Owner;
  balance: number;
  basis: number;
  stockPct: number;
  cashPct: number;
  contribution: number;
}

export function activePeople(plan: Plan): PersonId[] {
  return plan.hasSpouse ? ["p1", "p2"] : ["p1"];
}

/**
 * Who an account belongs to for the projection. Without a spouse everything
 * is person 1's; retirement accounts can't be joint, so those go to person 1.
 */
export function effectiveOwner(plan: Plan, acc: Account): Owner {
  if (!plan.hasSpouse) return "p1";
  if (acc.owner === "joint" && (acc.type === "traditional" || acc.type === "roth")) return "p1";
  return acc.owner;
}

/** A single person for rules that need an age (RMDs, early withdrawal). */
function holder(owner: Owner): PersonId {
  return owner === "joint" ? "p1" : owner;
}

function pct(v: number) {
  return v / 100;
}

/**
 * The plan starts on January 1 of whichever year is nearer: this year through
 * June 30, next year from July 1. Balances entered now are treated as that
 * January 1's starting balances.
 */
export function defaultStartYear(today = new Date()): number {
  const year = today.getFullYear();
  // getMonth() counts from 0, so 6 is July.
  return today.getMonth() >= 6 ? year + 1 : year;
}

export function project(plan: Plan, startYear = defaultStartYear()): Projection {
  const a = plan.assumptions;
  const inflation = pct(a.inflation);
  const ids = activePeople(plan);
  const person = (id: PersonId): Person => plan.people[id];
  // Without a spouse, anything assigned to the spouse belongs to person 1.
  const ownerOf = (id: PersonId): PersonId => (plan.hasSpouse ? id : "p1");

  const accounts: AccountState[] = plan.accounts.map((acc) => ({
    type: acc.type,
    owner: effectiveOwner(plan, acc),
    balance: Math.max(0, acc.balance),
    basis: acc.type === "taxable" ? Math.min(Math.max(0, acc.costBasis), acc.balance) : 0,
    stockPct: clamp(acc.stockPct, 0, 100),
    cashPct: clamp(acc.cashPct ?? 0, 0, 100 - clamp(acc.stockPct, 0, 100)),
    contribution: Math.max(0, acc.contribution),
  }));
  const assets = plan.assets.map((x) => ({
    id: x.id,
    value: Math.max(0, x.value),
    growth: pct(x.growth),
    sellYear: x.sellYear ?? null,
    replaceOnSale: Boolean(x.replaceOnSale),
    sold: false,
  }));
  const loans = plan.loans.map((l) => ({
    balance: Math.max(0, l.balance),
    rate: pct(l.rate),
    annualPayment: Math.max(0, l.monthlyPayment) * 12,
    securedBy: l.securedBy ?? "",
  }));

  const endYear = Math.min(
    startYear + MAX_YEARS,
    Math.max(...ids.map((id) => person(id).birthYear + person(id).lifeExpectancy)),
  );

  const earners = ids.filter((id) => person(id).salary > 0);
  const retirementYear = earners.length
    ? Math.max(...earners.map((id) => person(id).birthYear + person(id).retireAge))
    : startYear;

  const milestones = buildMilestones(plan, ids, startYear, endYear);
  const deceased = new Set<PersonId>();
  const rows: YearRow[] = [];
  let depletionYear: number | null = null;

  for (let year = startYear; year <= endYear; year++) {
    const t = year - startYear;
    const inflationIndex = (1 + inflation) ** t;
    const bracketIndex = a.taxBracketsIndexed ? (1 + inflation) ** (year - BASE_TAX_YEAR) : 1;

    const ages: Record<PersonId, number | null> = { p1: null, p2: null };
    for (const id of ids) {
      const age = year - person(id).birthYear;
      ages[id] = age <= person(id).lifeExpectancy ? age : null;
    }
    const alive = ids.filter((id) => ages[id] !== null);
    if (alive.length === 0) break;

    // A survivor inherits the accounts (spousal rollover).
    for (const id of ids) {
      if (ages[id] === null && !deceased.has(id)) {
        deceased.add(id);
        const survivor = alive[0];
        for (const acc of accounts) if (acc.owner === id) acc.owner = survivor;
      }
    }
    const ageOf = (id: PersonId) => ages[id] ?? 0;

    const balances = snapshotBalances(accounts, assets, loans);

    // Selling an asset pays off any loan secured by it. The rest is invested,
    // or buys a replacement outright (which keeps growing at the same rate).
    let saleShortfall = 0;
    for (const asset of assets) {
      if (asset.sold || asset.sellYear === null || year < asset.sellYear) continue;
      asset.sold = true;
      let proceeds = asset.value;
      asset.value = 0;
      for (const loan of loans) {
        if (loan.securedBy !== asset.id) continue;
        proceeds -= loan.balance;
        loan.balance = 0;
      }
      if (asset.replaceOnSale) {
        asset.value = Math.max(0, proceeds);
        if (proceeds < 0) saleShortfall += -proceeds;
      } else if (proceeds > 0) {
        const target = reinvestTarget(accounts);
        target.balance += proceeds;
        // Home sales usually fall under the $250K/$500K exclusion, so no gain is taxed.
        if (target.type === "taxable") target.basis += proceeds;
      } else {
        saleShortfall += -proceeds;
      }
    }

    const declineYears = Math.max(0, year - a.returnDeclineStartYear);

    // Dividends and interest earned in taxable and savings accounts are taxed
    // this year, then reinvested (so they add to the cost basis, not to cash).
    let qualifiedDividends = 0;
    let interest = 0;
    const reinvestedIncome = new Map<AccountState, number>();
    for (const acc of accounts) {
      if (acc.type !== "taxable" && acc.type !== "cash") continue;
      const mix = accountMix(acc);
      const dividends = acc.balance * mix.stocks * pct(a.dividendYield);
      const earned =
        acc.balance * (mix.bonds * pct(a.bondReturn) + mix.cash * pct(a.cashReturn));
      qualifiedDividends += dividends;
      interest += earned;
      reinvestedIncome.set(acc, dividends + earned);
    }

    // ---- 1. Income ---------------------------------------------------------
    const wages: number[] = [];
    for (const id of alive) {
      const p = person(id);
      const share = workShare(p, ageOf(id));
      if (share > 0 && p.salary > 0) {
        wages.push(p.salary * (1 + pct(p.salaryGrowth)) ** t * share);
      }
    }
    const salary = wages.reduce((s, w) => s + w, 0);

    const socialSecurity =
      socialSecurityFor(plan, ids, ages, deceased) * (1 + pct(a.ssCola)) ** t;

    let otherIncome = 0;
    let otherTaxable = 0;
    for (const inc of plan.otherIncome) {
      const owner = ownerOf(inc.owner);
      const age = ages[owner];
      if (age === null || age < inc.startAge || age > inc.endAge) continue;
      const amount = inc.annual * (inc.inflationAdjusted ? inflationIndex : 1);
      otherIncome += amount;
      if (inc.taxable) otherTaxable += amount;
    }

    let rmd = 0;
    for (const acc of accounts) {
      if (acc.type !== "traditional") continue;
      const id = holder(acc.owner);
      // A living spouse more than 10 years younger means the joint table applies.
      const spouse = ids.find((other) => other !== id && ages[other] !== null);
      const spouseYearsYounger = spouse ? person(spouse).birthYear - person(id).birthYear : 0;
      const amount = requiredDistribution(
        acc.balance,
        ageOf(id),
        person(id).birthYear,
        spouseYearsYounger,
      );
      acc.balance -= amount;
      rmd += amount;
    }

    // Roth conversions, after any RMD (which can't be converted). The amount
    // moves from the owner's pre-tax accounts to their Roth and is taxed as
    // ordinary income this year; it isn't spendable cash.
    let conversions = 0;
    for (const conv of plan.rothConversions) {
      const owner = ownerOf(conv.owner);
      const age = ages[owner];
      if (age === null || age < conv.startAge || age > conv.endAge) continue;
      // Only an explicit false keeps the amount fixed (see RothConversion).
      let remaining = Math.max(0, conv.annual) * (conv.inflationAdjusted === false ? 1 : inflationIndex);
      for (const acc of accounts) {
        if (acc.type !== "traditional" || acc.owner !== owner || remaining <= 0) continue;
        const take = Math.min(acc.balance, remaining);
        acc.balance -= take;
        remaining -= take;
        conversions += take;
        rothFor(accounts, acc).balance += take;
      }
    }

    // ---- 2. Outflows -------------------------------------------------------
    const householdRetired = year >= retirementYear;
    let contributions = 0;
    let pretaxContributions = 0;
    for (const acc of accounts) {
      const owner = acc.owner;
      const share =
        owner === "joint"
          ? householdRetired ? 0 : 1
          : ages[owner] === null ? 0 : workShare(person(owner), ageOf(owner));
      if (share <= 0) continue;
      const amount = acc.contribution * inflationIndex * share;
      if (amount <= 0) continue;
      acc.balance += amount;
      if (acc.type === "taxable") acc.basis += amount;
      contributions += amount;
      if (acc.type === "traditional") pretaxContributions += amount;
    }

    let loanPayments = 0;
    for (const loan of loans) {
      const interest = loan.balance * loan.rate;
      const payment = Math.min(loan.annualPayment, loan.balance + interest);
      loan.balance = loan.balance + interest - payment;
      loanPayments += payment;
    }

    const livingExpenses =
      (householdRetired ? plan.spendingInRetirement : plan.spendingBeforeRetirement) *
      (1 + pct(plan.spendingGrowth)) ** t;
    // Unexpected life events: one-time costs, or yearly costs for some years.
    let eventExpenses = 0;
    for (const ev of plan.lifeEvents) {
      const years = ev.kind === "once" ? 1 : Math.max(1, Math.round(ev.years));
      if (year >= ev.startYear && year < ev.startYear + years) {
        eventExpenses += Math.max(0, ev.amount) * inflationIndex;
      }
    }
    const outflows = livingExpenses + loanPayments + eventExpenses + contributions + saleShortfall;
    const baseIncome = salary + socialSecurity + otherIncome + rmd;

    const filing: FilingStatus = alive.length === 2 ? "mfj" : "single";
    const over65Count = alive.filter((id) => ageOf(id) >= 65).length;

    // ---- 3. Withdrawals (solve for taxes) ----------------------------------
    let withdrawals = 0;
    let traditionalWithdrawals = 0;
    let earlyWithdrawals = 0;
    let gains = 0;

    const taxFor = () =>
      computeTax({
        filing,
        wages,
        taxableWages: Math.max(0, salary - pretaxContributions),
        socialSecurity,
        otherOrdinary: otherTaxable + rmd + conversions + traditionalWithdrawals + interest,
        investmentInterest: interest,
        capitalGains: gains + qualifiedDividends,
        earlyWithdrawals,
        over65Count,
        bracketIndex,
        stateRate: pct(a.stateTaxRate),
      });

    let tax = taxFor();
    for (let iter = 0; iter < 40; iter++) {
      const gap = outflows + tax.total - baseIncome - withdrawals;
      if (gap <= 0.5) break;
      let remaining = gap;
      for (const type of WITHDRAWAL_ORDER) {
        for (const acc of accounts) {
          if (acc.type !== type || acc.balance <= 0 || remaining <= 0) continue;
          const take = Math.min(acc.balance, remaining);
          if (acc.type === "taxable") {
            const basisShare = acc.basis / acc.balance;
            gains += take * (1 - basisShare);
            acc.basis -= take * basisShare;
          } else if (acc.type === "traditional") {
            traditionalWithdrawals += take;
            // Before 59½ (whole-year approximation: under 60).
            if (ageOf(holder(acc.owner)) < 60) earlyWithdrawals += take;
          }
          acc.balance -= take;
          withdrawals += take;
          remaining -= take;
        }
      }
      tax = taxFor();
      if (remaining > 0.5) break; // Accounts are empty.
    }

    const net = baseIncome + withdrawals - outflows - tax.total;
    const shortfall = net < -SHORTFALL_EPSILON ? -net : 0;
    const saved = Math.max(0, net);
    if (shortfall > 0 && depletionYear === null) depletionYear = year;

    // ---- 4. Reinvest leftover income ---------------------------------------
    if (saved > 0) {
      const target = reinvestTarget(accounts);
      target.balance += saved;
      if (target.type === "taxable") target.basis += saved;
    }

    // ---- 5. Growth ---------------------------------------------------------
    for (const acc of accounts) {
      acc.balance *= 1 + accountReturn(acc, a, declineYears);
      if (acc.type === "taxable") acc.basis += reinvestedIncome.get(acc) ?? 0;
    }
    for (const asset of assets) asset.value *= 1 + asset.growth;

    // ---- Record ------------------------------------------------------------
    const income: IncomeBySource = {
      salary,
      socialSecurity,
      other: otherIncome,
      rmd,
      withdrawals,
    };

    rows.push({
      year,
      ages,
      inflationIndex,
      income,
      totalIncome: baseIncome + withdrawals,
      taxes: {
        federal: tax.federal,
        state: tax.state,
        payroll: tax.payroll,
        penalty: tax.penalty,
        total: tax.total,
      },
      livingExpenses,
      loanPayments,
      eventExpenses,
      rothConversions: conversions,
      spending: livingExpenses + loanPayments + eventExpenses,
      contributions,
      saved,
      shortfall,
      balances,
      householdRetired,
    });
  }

  if (depletionYear !== null) {
    milestones.push({ year: depletionYear, label: "Savings run out", kind: "depleted" });
  }
  return { rows, milestones, depletionYear };
}

/**
 * How much of the year this person works: all of it before the year they
 * reach retirement age, the part before their birthday in that year, and
 * none after.
 */
function workShare(p: Person, age: number): number {
  if (age < p.retireAge) return 1;
  if (age === p.retireAge) return shareBeforeBirthday(p.birthMonth, p.birthDay);
  return 0;
}

/** Share of a calendar year that falls before a birthday (August 1 → 212/365). */
export function shareBeforeBirthday(month = 1, day = 1): number {
  const start = Date.UTC(2001, 0, 1); // any non-leap year
  const birthday = Date.UTC(2001, clamp(month, 1, 12) - 1, clamp(day, 1, 31));
  return clamp((birthday - start) / (365 * 86_400_000), 0, 1);
}

/**
 * The Roth that a pre-tax account converts into: the owner's first Roth, or a
 * new one invested like the pre-tax account if they don't have one.
 */
function rothFor(accounts: AccountState[], from: AccountState): AccountState {
  let roth = accounts.find((acc) => acc.type === "roth" && acc.owner === from.owner);
  if (!roth) {
    roth = { ...from, type: "roth", balance: 0, basis: 0, contribution: 0 };
    accounts.push(roth);
  }
  return roth;
}

/** Where leftover money goes: the first taxable account, else cash, else a new taxable account. */
function reinvestTarget(accounts: AccountState[]): AccountState {
  let target =
    accounts.find((acc) => acc.type === "taxable") ?? accounts.find((acc) => acc.type === "cash");
  if (!target) {
    target = { type: "taxable", owner: "p1", balance: 0, basis: 0, stockPct: 60, cashPct: 0, contribution: 0 };
    accounts.push(target);
  }
  return target;
}

/** An account's stocks / bonds / cash shares, as fractions. */
function accountMix(acc: AccountState) {
  if (acc.type === "cash") return { stocks: 0, bonds: 0, cash: 1 };
  const stocks = pct(acc.stockPct);
  const cash = pct(acc.cashPct);
  return { stocks, bonds: Math.max(0, 1 - stocks - cash), cash };
}

/** Blended yearly return from the account's stocks / bonds / cash mix. */
function accountReturn(acc: AccountState, a: Plan["assumptions"], declineYears = 0): number {
  const mix = accountMix(acc);
  return (
    mix.stocks * pct(stockReturnFor(a, declineYears)) +
    mix.bonds * pct(a.bondReturn) +
    mix.cash * pct(a.cashReturn)
  );
}

/** The stock return this year: it drops a little each year once the decline starts. */
export function stockReturnFor(a: Plan["assumptions"], declineYears: number): number {
  if (a.returnDeclinePerYear <= 0 || declineYears <= 0) return a.stockReturn;
  return Math.max(Math.min(a.returnFloor, a.stockReturn), a.stockReturn - a.returnDeclinePerYear * declineYears);
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

function snapshotBalances(
  accounts: AccountState[],
  assets: { value: number }[],
  loans: { balance: number }[],
): YearRow["balances"] {
  const sum = (type: AccountType) =>
    accounts.filter((acc) => acc.type === type).reduce((s, acc) => s + acc.balance, 0);
  const cash = sum("cash");
  const taxable = sum("taxable");
  const traditional = sum("traditional");
  const roth = sum("roth");
  const investments = cash + taxable + traditional + roth;
  const property = assets.reduce((s, x) => s + x.value, 0);
  const debt = loans.reduce((s, l) => s + l.balance, 0);
  return {
    cash,
    taxable,
    traditional,
    roth,
    investments,
    property,
    debt,
    netWorth: investments + property - debt,
  };
}

/**
 * Annual Social Security in today's dollars. Benefits start on the birthday
 * in the claiming year. When one spouse has died, the survivor keeps the
 * larger of the two benefits.
 */
function socialSecurityFor(
  plan: Plan,
  ids: PersonId[],
  ages: Record<PersonId, number | null>,
  deceased: Set<PersonId>,
): number {
  /**
   * Share of the year this person collects: none before the claiming age,
   * the part after their birthday in the year they claim, all of it after.
   */
  const claimedShare = (id: PersonId) => {
    const p = plan.people[id];
    const age = ages[id];
    const claimAge = ssClaimAgeOf(p);
    if (age === null || age < claimAge) return 0;
    if (age === claimAge) return 1 - shareBeforeBirthday(p.birthMonth, p.birthDay);
    return 1;
  };
  const benefit = (id: PersonId) => plan.people[id].ssMonthly * 12;

  if (ids.length === 2 && deceased.size === 1) {
    const survivor = ids.find((id) => !deceased.has(id))!;
    const late = ids.find((id) => deceased.has(id))!;
    return Math.max(benefit(survivor), benefit(late)) * claimedShare(survivor);
  }
  return ids.reduce((s, id) => s + benefit(id) * claimedShare(id), 0);
}

function buildMilestones(
  plan: Plan,
  ids: PersonId[],
  startYear: number,
  endYear: number,
): Milestone[] {
  const out: Milestone[] = [];
  const inRange = (y: number) => y >= startYear && y <= endYear;
  const solo = ids.length === 1;
  for (const id of ids) {
    const p = plan.people[id];
    const who = solo ? "" : `${p.name}: `;
    const retire = p.birthYear + p.retireAge;
    if (p.salary > 0 && inRange(retire)) {
      out.push({ year: retire, label: `${who}Retires`, kind: "retire" });
    }
    const ss = p.birthYear + ssClaimAgeOf(p);
    if (p.ssMonthly > 0 && inRange(ss)) {
      out.push({ year: ss, label: `${who}Social Security starts`, kind: "ss" });
    }
    const ownsPretax = plan.accounts.some(
      (acc) => acc.type === "traditional" && effectiveOwner(plan, acc) === id,
    );
    const rmd = p.birthYear + rmdStartAge(p.birthYear);
    if (ownsPretax && inRange(rmd)) {
      out.push({ year: rmd, label: `${who}RMDs start`, kind: "rmd" });
    }
  }
  for (const asset of plan.assets) {
    if (asset.sellYear === null || asset.sellYear === undefined) continue;
    const year = Math.max(startYear, asset.sellYear);
    const label = `${asset.name || "Asset"} sold${asset.replaceOnSale ? ", replacement bought" : ""}`;
    if (inRange(year)) out.push({ year, label, kind: "sale" });
  }
  return out.sort((x, y) => x.year - y.year);
}

/** When Social Security starts; left empty (0), the full-benefit age of 67. */
function ssClaimAgeOf(p: Person): number {
  return p.ssClaimAge >= 62 ? p.ssClaimAge : 67;
}
