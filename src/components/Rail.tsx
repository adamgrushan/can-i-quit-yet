import type {
  Account,
  AccountType,
  Asset,
  Assumptions,
  LifeEvent,
  Loan,
  OtherIncome,
  Owner,
  Person,
  PersonId,
  Plan,
  RothConversion,
} from "../engine/types";
import { account, asset, lifeEvent, loan, otherIncome, rothConversion } from "../engine/defaults";
import { compact } from "../format";
import { CheckField, DateField, ItemCard, NumberField, SelectField, Section, TextField } from "./fields";

const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: "traditional", label: "Pre-tax: 401(k), 403(b), Traditional IRA" },
  { value: "roth", label: "Roth: Roth IRA, Roth 401(k)" },
  { value: "taxable", label: "Taxable brokerage" },
  { value: "cash", label: "Cash: savings, CDs, money market" },
];

const CURRENT_YEAR = new Date().getFullYear();

interface RailProps {
  plan: Plan;
  onChange: (plan: Plan) => void;
}

export function Rail({ plan, onChange }: RailProps) {
  const set = <K extends keyof Plan>(key: K, value: Plan[K]) => onChange({ ...plan, [key]: value });
  const setPerson = (id: PersonId, patch: Partial<Person>) =>
    set("people", { ...plan.people, [id]: { ...plan.people[id], ...patch } });

  const ownerOptions = (["p1", "p2"] as PersonId[]).map((id) => ({
    value: id,
    label: plan.people[id].name || (id === "p1" ? "Person 1" : "Person 2"),
  }));

  /** Under a year field: how old everyone is that year ("Pat turns 75, Sam 72"). */
  const ageHint = (year: number) => {
    const ids: PersonId[] = plan.hasSpouse ? ["p1", "p2"] : ["p1"];
    const ages = ids
      .map((id) => ({ id, age: year - plan.people[id].birthYear }))
      .filter(({ id, age }) => age >= 0 && age <= plan.people[id].lifeExpectancy)
      .map(({ id, age }, i) => `${ownerOptions.find((o) => o.value === id)!.label}${i === 0 ? " turns" : ""} ${age}`);
    return ages.length ? ages.join(", ") : undefined;
  };

  const sum = (xs: { balance?: number; value?: number }[]) =>
    xs.reduce((s, x) => s + (x.balance ?? x.value ?? 0), 0);

  return (
    <div className="rail-inner">
      <Section title="People" summary={plan.hasSpouse ? "2 people" : "1 person"} defaultOpen>
        <PersonFields person={plan.people.p1} onChange={(p) => setPerson("p1", p)} />
        <CheckField
          label="Include a spouse or partner"
          checked={plan.hasSpouse}
          onChange={(v) => set("hasSpouse", v)}
        />
        {plan.hasSpouse && (
          <PersonFields person={plan.people.p2} onChange={(p) => setPerson("p2", p)} />
        )}
      </Section>

      <Section
        title="Spending"
        summary={`${compact(plan.spendingInRetirement)}/yr retired`}
        defaultOpen
      >
        <NumberField
          label="Spending before retirement"
          kind="money"
          value={plan.spendingBeforeRetirement}
          onChange={(v) => set("spendingBeforeRetirement", v)}
          slider={{ min: 0, max: 300_000, step: 1_000 }}
          min={0}
        />
        <NumberField
          label="Spending in retirement"
          kind="money"
          value={plan.spendingInRetirement}
          onChange={(v) => set("spendingInRetirement", v)}
          slider={{ min: 0, max: 300_000, step: 1_000 }}
          min={0}
        />
        <NumberField
          label="Spending grows per year"
          kind="percent"
          value={plan.spendingGrowth}
          onChange={(v) => set("spendingGrowth", v)}
          slider={{ min: 0, max: 10, step: 0.25 }}
        />
      </Section>

      <Section
        title="Accounts"
        summary={`${plan.accounts.length} · ${compact(sum(plan.accounts))}`}
        defaultOpen
      >
        {plan.accounts.map((acc, i) => (
          <AccountCard
            key={acc.id}
            acc={acc}
            showOwner={plan.hasSpouse}
            ownerOptions={ownerOptions}
            onChange={(next) => set("accounts", replaceAt(plan.accounts, i, next))}
            onRemove={() => set("accounts", removeAt(plan.accounts, i))}
          />
        ))}
        <button
          type="button"
          className="add"
          onClick={() => set("accounts", [...plan.accounts, account()])}
        >
          + Add account
        </button>
      </Section>

      <Section
        title="Pensions & other income"
        summary={plan.otherIncome.length ? `${plan.otherIncome.length}` : "None"}
      >
        {plan.otherIncome.map((inc, i) => (
          <OtherIncomeCard
            key={inc.id}
            inc={inc}
            showOwner={plan.hasSpouse}
            ownerOptions={ownerOptions}
            onChange={(next) => set("otherIncome", replaceAt(plan.otherIncome, i, next))}
            onRemove={() => set("otherIncome", removeAt(plan.otherIncome, i))}
          />
        ))}
        <button
          type="button"
          className="add"
          onClick={() => set("otherIncome", [...plan.otherIncome, otherIncome()])}
        >
          + Add income
        </button>
      </Section>

      <Section
        title="Home & other assets"
        summary={plan.assets.length ? compact(sum(plan.assets)) : "None"}
      >
        {plan.assets.map((x, i) => (
          <AssetCard
            key={x.id}
            item={x}
            ageHint={ageHint}
            defaultSellYear={plan.people.p1.birthYear + plan.people.p1.retireAge}
            onChange={(next) => set("assets", replaceAt(plan.assets, i, next))}
            onRemove={() => set("assets", removeAt(plan.assets, i))}
          />
        ))}
        <button type="button" className="add" onClick={() => set("assets", [...plan.assets, asset()])}>
          + Add asset
        </button>
      </Section>

      <Section title="Loans" summary={plan.loans.length ? compact(sum(plan.loans)) : "None"}>
        {plan.loans.map((l, i) => (
          <LoanCard
            key={l.id}
            item={l}
            assets={plan.assets}
            onChange={(next) => set("loans", replaceAt(plan.loans, i, next))}
            onRemove={() => set("loans", removeAt(plan.loans, i))}
          />
        ))}
        <button type="button" className="add" onClick={() => set("loans", [...plan.loans, loan()])}>
          + Add loan
        </button>
      </Section>

      <Section
        title="Unexpected life events"
        summary={plan.lifeEvents.length ? `${plan.lifeEvents.length}` : "None"}
      >
        {plan.lifeEvents.map((ev, i) => (
          <LifeEventCard
            key={ev.id}
            item={ev}
            ageHint={ageHint}
            onChange={(next) => set("lifeEvents", replaceAt(plan.lifeEvents, i, next))}
            onRemove={() => set("lifeEvents", removeAt(plan.lifeEvents, i))}
          />
        ))}
        <button
          type="button"
          className="add"
          onClick={() =>
            set("lifeEvents", [
              ...plan.lifeEvents,
              lifeEvent({ startYear: Math.max(CURRENT_YEAR + 1, plan.people.p1.birthYear + 75) }),
            ])
          }
        >
          + Add life event
        </button>
      </Section>

      <Section
        title="Roth conversions"
        summary={plan.rothConversions.length ? `${plan.rothConversions.length}` : "None"}
      >
        {plan.rothConversions.map((c, i) => (
          <RothConversionCard
            key={c.id}
            item={c}
            showOwner={plan.hasSpouse}
            ownerOptions={ownerOptions}
            onChange={(next) => set("rothConversions", replaceAt(plan.rothConversions, i, next))}
            onRemove={() => set("rothConversions", removeAt(plan.rothConversions, i))}
          />
        ))}
        <button
          type="button"
          className="add"
          onClick={() =>
            set("rothConversions", [
              ...plan.rothConversions,
              rothConversion({ startAge: plan.people.p1.retireAge }),
            ])
          }
        >
          + Add Roth conversion
        </button>
      </Section>

      <Section title="Market & tax assumptions" summary={`${plan.assumptions.stockReturn}% stocks`}>
        <AssumptionFields
          value={plan.assumptions}
          onChange={(v) => set("assumptions", v)}
          ageHint={ageHint}
        />
      </Section>
    </div>
  );
}

function PersonFields({
  person,
  onChange,
}: {
  person: Person;
  onChange: (patch: Partial<Person>) => void;
}) {
  const age = CURRENT_YEAR - person.birthYear;
  return (
    <div className="person">
      <div className="row-2">
        <TextField label="Name" value={person.name} onChange={(name) => onChange({ name })} />
        <DateField
          label="Birthday"
          year={person.birthYear}
          month={person.birthMonth}
          day={person.birthDay}
          onChange={({ year, month, day }) =>
            onChange({ birthYear: year, birthMonth: month, birthDay: day })
          }
          hint={person.birthYear > 0 ? `Age ${age} this year` : undefined}
        />
      </div>
      <div className="row-2">
        <NumberField
          label="Retire at age"
          kind="age"
          value={person.retireAge}
          onChange={(retireAge) => onChange({ retireAge })}
          blankZero
          slider={{ min: 40, max: 80, step: 1 }}
        />
        <NumberField
          label="Plan to live to"
          kind="age"
          value={person.lifeExpectancy}
          onChange={(lifeExpectancy) => onChange({ lifeExpectancy })}
          blankZero
          slider={{ min: 70, max: 105, step: 1 }}
        />
      </div>
      <div className="row-2">
        <NumberField
          label="Salary per year"
          kind="money"
          value={person.salary}
          onChange={(salary) => onChange({ salary })}
          min={0}
        />
        <NumberField
          label="Yearly raise"
          kind="percent"
          value={person.salaryGrowth}
          onChange={(salaryGrowth) => onChange({ salaryGrowth })}
        />
      </div>
      <div className="row-2">
        <NumberField
          label="Social Security / month"
          kind="money"
          value={person.ssMonthly}
          onChange={(ssMonthly) => onChange({ ssMonthly })}
          min={0}
        />
        <NumberField
          label="Start Social Security at"
          kind="age"
          value={person.ssClaimAge}
          onChange={(ssClaimAge) => onChange({ ssClaimAge })}
          blankZero
          hint={person.ssClaimAge === 0 ? "Empty: 67, the full-benefit age" : undefined}
          slider={{ min: 62, max: 70, step: 1 }}
          min={62}
          max={70}
        />
      </div>
    </div>
  );
}

function AccountCard({
  acc,
  showOwner,
  ownerOptions,
  onChange,
  onRemove,
}: {
  acc: Account;
  showOwner: boolean;
  ownerOptions: { value: PersonId; label: string }[];
  onChange: (a: Account) => void;
  onRemove: () => void;
}) {
  const patch = (p: Partial<Account>) => onChange({ ...acc, ...p });
  const canBeJoint = acc.type === "taxable" || acc.type === "cash";
  const owners: { value: Owner; label: string }[] = canBeJoint
    ? [...ownerOptions, { value: "joint", label: "Joint" }]
    : ownerOptions;
  return (
    <ItemCard title={acc.name} summary={compact(acc.balance)} onRemove={onRemove}>
      <TextField label="Name" value={acc.name} onChange={(name) => patch({ name })} />
      <SelectField
        label="Type"
        value={acc.type}
        options={ACCOUNT_TYPES}
        onChange={(type) => {
          const jointOk = type === "taxable" || type === "cash";
          patch({ type, owner: !jointOk && acc.owner === "joint" ? "p1" : acc.owner });
        }}
      />
      {showOwner && (
        <SelectField<Owner> label="Owner" value={acc.owner} options={owners} onChange={(owner) => patch({ owner })} />
      )}
      <div className="row-2">
        <NumberField label="Balance" kind="money" value={acc.balance} onChange={(balance) => patch({ balance })} min={0} />
        <NumberField
          label="Added per year"
          kind="money"
          value={acc.contribution}
          onChange={(contribution) => patch({ contribution })}
          min={0}
        />
      </div>
      {acc.type === "taxable" && (
        <NumberField
          label="How much of this you put in"
          hint="Only the growth is taxed when you sell."
          kind="money"
          value={acc.costBasis}
          onChange={(costBasis) => patch({ costBasis })}
          min={0}
        />
      )}
      {acc.type !== "cash" && (
        <>
          <div className="row-2">
            <NumberField
              label="Stocks"
              kind="percent"
              value={acc.stockPct}
              onChange={(stockPct) => patch({ stockPct, cashPct: Math.min(acc.cashPct, 100 - stockPct) })}
              slider={{ min: 0, max: 100, step: 1 }}
              min={0}
              max={100}
            />
            <NumberField
              label="Cash"
              kind="percent"
              value={acc.cashPct}
              onChange={(cashPct) => patch({ cashPct })}
              min={0}
              max={100 - acc.stockPct}
            />
          </div>
          <p className="mix">
            Stocks {acc.stockPct}% · Bonds {Math.max(0, 100 - acc.stockPct - acc.cashPct)}% · Cash{" "}
            {acc.cashPct}%
          </p>
        </>
      )}
    </ItemCard>
  );
}

function OtherIncomeCard({
  inc,
  showOwner,
  ownerOptions,
  onChange,
  onRemove,
}: {
  inc: OtherIncome;
  showOwner: boolean;
  ownerOptions: { value: PersonId; label: string }[];
  onChange: (i: OtherIncome) => void;
  onRemove: () => void;
}) {
  const patch = (p: Partial<OtherIncome>) => onChange({ ...inc, ...p });
  return (
    <ItemCard title={inc.name} summary={`${compact(inc.annual)}/yr`} onRemove={onRemove}>
      <TextField label="Name" value={inc.name} onChange={(name) => patch({ name })} />
      {showOwner && (
        <SelectField label="Whose" value={inc.owner} options={ownerOptions} onChange={(owner) => patch({ owner })} />
      )}
      <NumberField label="Amount per year" kind="money" value={inc.annual} onChange={(annual) => patch({ annual })} min={0} />
      <div className="row-2">
        <NumberField label="From age" kind="age" value={inc.startAge} onChange={(startAge) => patch({ startAge })} />
        <NumberField label="Until age" kind="age" value={inc.endAge} onChange={(endAge) => patch({ endAge })} />
      </div>
      <CheckField
        label="Rises with inflation"
        checked={inc.inflationAdjusted}
        onChange={(inflationAdjusted) => patch({ inflationAdjusted })}
      />
      <CheckField label="Taxable" checked={inc.taxable} onChange={(taxable) => patch({ taxable })} />
    </ItemCard>
  );
}

const EVENT_KINDS: { value: LifeEvent["kind"]; label: string }[] = [
  { value: "once", label: "One-time (acute)" },
  { value: "ongoing", label: "Every year for a while (chronic)" },
];

function LifeEventCard({
  item,
  ageHint,
  onChange,
  onRemove,
}: {
  item: LifeEvent;
  ageHint: (year: number) => string | undefined;
  onChange: (e: LifeEvent) => void;
  onRemove: () => void;
}) {
  const patch = (p: Partial<LifeEvent>) => onChange({ ...item, ...p });
  const ongoing = item.kind === "ongoing";
  return (
    <ItemCard title={item.name} summary={`${compact(item.amount)}${ongoing ? "/yr" : ""}`} onRemove={onRemove}>
      <TextField label="Name" value={item.name} onChange={(name) => patch({ name })} />
      <SelectField label="How it hits" value={item.kind} options={EVENT_KINDS} onChange={(kind) => patch({ kind })} />
      <NumberField
        label={ongoing ? "Cost per year" : "Cost"}
        kind="money"
        value={item.amount}
        onChange={(amount) => patch({ amount })}
        min={0}
        hint="In today's dollars; it rises with inflation."
      />
      <div className="row-2">
        <NumberField
          label={ongoing ? "Starts in year" : "In year"}
          kind="year"
          value={item.startYear}
          onChange={(startYear) => patch({ startYear })}
          hint={ageHint(item.startYear)}
        />
        {ongoing && (
          <NumberField
            label="For how many years"
            kind="plain"
            value={item.years}
            onChange={(years) => patch({ years })}
            min={1}
          />
        )}
      </div>
    </ItemCard>
  );
}

function RothConversionCard({
  item,
  showOwner,
  ownerOptions,
  onChange,
  onRemove,
}: {
  item: RothConversion;
  showOwner: boolean;
  ownerOptions: { value: PersonId; label: string }[];
  onChange: (c: RothConversion) => void;
  onRemove: () => void;
}) {
  const patch = (p: Partial<RothConversion>) => onChange({ ...item, ...p });
  const rises = item.inflationAdjusted !== false;
  return (
    <ItemCard title={item.name} summary={`${compact(item.annual)}/yr`} onRemove={onRemove}>
      <TextField label="Name" value={item.name} onChange={(name) => patch({ name })} />
      {showOwner && (
        <SelectField label="Whose pre-tax accounts" value={item.owner} options={ownerOptions} onChange={(owner) => patch({ owner })} />
      )}
      <NumberField
        label="Convert per year"
        kind="money"
        value={item.annual}
        onChange={(annual) => patch({ annual })}
        min={0}
        hint={`${rises ? "In today's dollars." : "The same amount every year."} Taxed as income the year it's converted, then grows tax-free in the Roth.`}
      />
      <div className="row-2">
        <NumberField label="From age" kind="age" value={item.startAge} onChange={(startAge) => patch({ startAge })} />
        <NumberField label="Until age" kind="age" value={item.endAge} onChange={(endAge) => patch({ endAge })} />
      </div>
      <CheckField
        label="Rises with inflation"
        checked={rises}
        onChange={(inflationAdjusted) => patch({ inflationAdjusted })}
      />
    </ItemCard>
  );
}

function AssetCard({
  item,
  ageHint,
  defaultSellYear,
  onChange,
  onRemove,
}: {
  item: Asset;
  ageHint: (year: number) => string | undefined;
  defaultSellYear: number;
  onChange: (a: Asset) => void;
  onRemove: () => void;
}) {
  const patch = (p: Partial<Asset>) => onChange({ ...item, ...p });
  const selling = item.sellYear !== null && item.sellYear !== undefined;
  const sellYear = item.sellYear ?? defaultSellYear;
  return (
    <ItemCard title={item.name} summary={compact(item.value)} onRemove={onRemove}>
      <TextField label="Name" value={item.name} onChange={(name) => patch({ name })} />
      <div className="row-2">
        <NumberField label="Value" kind="money" value={item.value} onChange={(value) => patch({ value })} min={0} />
        <NumberField label="Grows per year" kind="percent" value={item.growth} onChange={(growth) => patch({ growth })} />
      </div>
      <CheckField
        label="Sell it"
        checked={selling}
        onChange={(on) => patch({ sellYear: on ? defaultSellYear : null })}
      />
      {selling && (
        <>
          <NumberField
            label="Sell in year"
            kind="year"
            value={sellYear}
            onChange={(sellYear) => patch({ sellYear })}
            hint={ageHint(sellYear)}
          />
          <CheckField
            label="Buy a replacement with the money"
            checked={Boolean(item.replaceOnSale)}
            onChange={(replaceOnSale) => patch({ replaceOnSale })}
          />
        </>
      )}
    </ItemCard>
  );
}

function LoanCard({
  item,
  assets,
  onChange,
  onRemove,
}: {
  item: Loan;
  assets: Asset[];
  onChange: (l: Loan) => void;
  onRemove: () => void;
}) {
  const patch = (p: Partial<Loan>) => onChange({ ...item, ...p });
  return (
    <ItemCard title={item.name} summary={compact(item.balance)} onRemove={onRemove}>
      <TextField label="Name" value={item.name} onChange={(name) => patch({ name })} />
      <div className="row-2">
        <NumberField label="Balance owed" kind="money" value={item.balance} onChange={(balance) => patch({ balance })} min={0} />
        <NumberField label="Interest rate" kind="percent" value={item.rate} onChange={(rate) => patch({ rate })} min={0} />
      </div>
      <NumberField
        label="Monthly payment"
        kind="money"
        value={item.monthlyPayment}
        onChange={(monthlyPayment) => patch({ monthlyPayment })}
        min={0}
      />
      {assets.length > 0 && (
        <SelectField
          label="Paid off when this sells"
          value={item.securedBy ?? ""}
          options={[
            { value: "", label: "Not tied to an asset" },
            ...assets.map((x) => ({ value: x.id, label: x.name || "Asset" })),
          ]}
          onChange={(securedBy) => patch({ securedBy })}
        />
      )}
    </ItemCard>
  );
}

function AssumptionFields({
  value,
  onChange,
  ageHint,
}: {
  value: Assumptions;
  onChange: (a: Assumptions) => void;
  ageHint: (year: number) => string | undefined;
}) {
  const patch = (p: Partial<Assumptions>) => onChange({ ...value, ...p });
  return (
    <>
      <NumberField
        label="Stock return per year"
        kind="percent"
        value={value.stockReturn}
        onChange={(stockReturn) => patch({ stockReturn })}
        slider={{ min: 0, max: 12, step: 0.25 }}
      />
      <NumberField
        label="Bond return per year"
        kind="percent"
        value={value.bondReturn}
        onChange={(bondReturn) => patch({ bondReturn })}
        slider={{ min: 0, max: 8, step: 0.25 }}
      />
      <NumberField
        label="Cash return per year"
        kind="percent"
        value={value.cashReturn}
        onChange={(cashReturn) => patch({ cashReturn })}
        slider={{ min: 0, max: 6, step: 0.25 }}
      />
      <NumberField
        label="Inflation per year"
        kind="percent"
        value={value.inflation}
        onChange={(inflation) => patch({ inflation })}
        slider={{ min: 0, max: 6, step: 0.25 }}
      />
      <NumberField
        label="Stock dividend yield"
        kind="percent"
        value={value.dividendYield}
        onChange={(dividendYield) => patch({ dividendYield })}
        slider={{ min: 0, max: 5, step: 0.25 }}
        min={0}
      />
      <NumberField
        label="Social Security raise per year"
        kind="percent"
        value={value.ssCola}
        onChange={(ssCola) => patch({ ssCola })}
        slider={{ min: 0, max: 5, step: 0.25 }}
      />
      <NumberField
        label="Stock return drops per year"
        kind="percent"
        value={value.returnDeclinePerYear}
        onChange={(returnDeclinePerYear) => patch({ returnDeclinePerYear })}
        slider={{ min: 0, max: 0.5, step: 0.01 }}
        min={0}
      />
      {value.returnDeclinePerYear > 0 && (
        <div className="row-2">
          <NumberField
            label="Starting in year"
            kind="year"
            value={value.returnDeclineStartYear}
            onChange={(returnDeclineStartYear) => patch({ returnDeclineStartYear })}
            hint={ageHint(value.returnDeclineStartYear)}
          />
          <NumberField
            label="Down to a return of"
            kind="percent"
            value={value.returnFloor}
            onChange={(returnFloor) => patch({ returnFloor })}
            min={0}
          />
        </div>
      )}
      <CheckField
        label="Tax brackets rise with inflation"
        checked={value.taxBracketsIndexed}
        onChange={(taxBracketsIndexed) => patch({ taxBracketsIndexed })}
      />
      <NumberField
        label="State income tax rate"
        kind="percent"
        value={value.stateTaxRate}
        onChange={(stateTaxRate) => patch({ stateTaxRate })}
        slider={{ min: 0, max: 13, step: 0.25 }}
        min={0}
      />
    </>
  );
}

function replaceAt<T>(xs: T[], i: number, x: T): T[] {
  return xs.map((v, j) => (j === i ? x : v));
}

function removeAt<T>(xs: T[], i: number): T[] {
  return xs.filter((_, j) => j !== i);
}
