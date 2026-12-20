import { useLayoutEffect, useRef, useState } from "react";
import type { Plan, Projection, YearRow } from "../engine/types";
import { money } from "../format";
import { INCOME_SERIES, INFLOW_SERIES, WORTH_SERIES, cashFlow } from "./series";
import type { DollarMode, Panel } from "./ProjectionChart";

const WIDTH = 310;

interface Props {
  row: YearRow;
  /** Which chart the pointer is over; the tooltip shows only that chart's numbers. */
  panel: Panel;
  plan: Plan;
  projection: Projection;
  dollars: DollarMode;
  left: number;
  top: number;
  containerWidth: number;
  containerHeight: number;
  /** Phone: the numbers sit in the page under the chart, not under a finger. */
  docked?: boolean;
}

export function Tooltip({
  row,
  panel,
  plan,
  projection,
  dollars,
  left,
  top,
  containerWidth,
  containerHeight,
  docked = false,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => setHeight(ref.current?.offsetHeight ?? 0), [row, panel]);
  const adj = (v: number) => (dollars === "today" ? v / row.inflationIndex : v);
  const income = row.income;
  const totalIncome = INCOME_SERIES.reduce((s, k) => s + income[k.key], 0);

  const flip = left + 16 + WIDTH > containerWidth;
  const x = flip ? left - 16 - WIDTH : left + 16;
  // Stay inside the chart: never past its bottom edge.
  const y = Math.max(8, Math.min(top - 60, containerHeight - height - 8));

  const ages = (["p1", "p2"] as const)
    .filter((id) => id === "p1" || plan.hasSpouse)
    .map((id) => {
      const age = row.ages[id];
      const name = plan.people[id].name;
      if (age === null) return null;
      return plan.hasSpouse ? `${name} ${age}` : `Age ${age}`;
    })
    .filter(Boolean)
    .join(" · ");

  const events = projection.milestones.filter((m) => m.year === row.year);
  const b = row.balances;
  const flow = cashFlow(row);
  /** Money that funds the year: salary, Social Security, pensions and RMDs (not withdrawals). */
  const funding = row.income.salary + row.income.socialSecurity + row.income.other + row.income.rmd;
  const expenses = row.spending + row.taxes.total;

  return (
    <div
      ref={ref}
      className={docked ? "tooltip docked" : "tooltip"}
      style={docked ? undefined : { left: x, top: y, width: WIDTH }}
      role="status"
    >
      <div className="tt-head">
        <strong>{row.year}</strong>
        <span>{ages}</span>
      </div>
      {events.length > 0 && (
        <ul className="tt-events">
          {events.map((m) => (
            <li key={m.label} className={m.kind === "depleted" ? "critical" : undefined}>
              {m.kind === "depleted" ? "⚠ " : "• "}
              {m.label}
            </li>
          ))}
        </ul>
      )}

      {panel === "income" && (
        <>
          <div className="tt-group-label">Income</div>
          {INCOME_SERIES.filter((s) => income[s.key] > 1).map((s) => (
            <Row key={s.key} color={s.color} value={money(adj(income[s.key]))} label={s.label} />
          ))}
          {totalIncome <= 1 && <Row value={money(0)} label="No income" />}
          <Expenses row={row} adj={adj} />
          {row.shortfall > 0 && (
            <Row value={money(adj(row.shortfall))} label="⚠ Not covered (shortfall)" critical />
          )}
          <Totals
            inLabel="All money in"
            inflow={adj(funding)}
            expenses={adj(expenses)}
            expensesColor="var(--ink)"
            netLabel={() => "Left over (back into savings)"}
          />
        </>
      )}

      {panel === "flow" && (
        <>
          <div className="tt-group-label">Money in</div>
          {INFLOW_SERIES.filter((s) => row.income[s.key] > 1).map((s) => (
            <Row key={s.key} color={s.color} value={money(adj(row.income[s.key]))} label={s.label} />
          ))}
          {flow.inflow <= 1 && <Row value={money(0)} label="None" />}
          <Expenses row={row} adj={adj} title="Money out" />
          <Totals
            inLabel="Money in, not from savings"
            inflow={adj(flow.inflow)}
            expenses={adj(flow.outflow)}
            // Says which way, so the amount needs no sign.
            netLabel={(net) => (net < 0 ? "Savings shrink by" : "Savings grow by")}
            unsigned
            netColor="var(--ink)"
          />
        </>
      )}

      {panel === "worth" && (
        <>
          <Row
            color={WORTH_SERIES[0].color}
            value={money(adj(b.investments))}
            label="Investments & savings"
          />
          <div className="tt-sub">
            {b.traditional > 1 && <span>Pre-tax {money(adj(b.traditional))}</span>}
            {b.roth > 1 && <span>Roth {money(adj(b.roth))}</span>}
            {b.taxable > 1 && <span>Taxable {money(adj(b.taxable))}</span>}
            {b.cash > 1 && <span>Cash {money(adj(b.cash))}</span>}
          </div>
          {b.property > 1 && (
            <Row color={WORTH_SERIES[1].color} value={money(adj(b.property))} label="Home & other assets" />
          )}
          {b.debt > 1 && <Row color="var(--s-negative)" value={`−${money(adj(b.debt))}`} label="Debt" />}
          <Row color="var(--ink)" value={money(adj(b.netWorth))} label="Net worth" strong />
        </>
      )}
    </div>
  );
}

/** Expenses broken into spending, loan payments, life events and taxes. */
function Expenses({
  row,
  adj,
  title = "Expenses",
}: {
  row: YearRow;
  adj: (v: number) => number;
  title?: string;
}) {
  return (
    <>
      <div className="tt-group-label">{title}</div>
      <Row color="var(--s-spending)" value={money(adj(row.livingExpenses))} label="Spending" />
      {row.loanPayments > 1 && (
        <Row color="var(--s-spending)" value={money(adj(row.loanPayments))} label="Loan payments" />
      )}
      {row.eventExpenses > 1 && (
        <Row color="var(--s-spending)" value={money(adj(row.eventExpenses))} label="Life events" />
      )}
      {row.taxes.total > 1 && (
        <Row color="var(--s-negative)" value={money(adj(row.taxes.total))} label="Taxes" />
      )}
      {row.rothConversions > 1 && (
        <div className="tt-sub">
          <span>Taxes include {money(adj(row.rothConversions))} converted to Roth</span>
        </div>
      )}
    </>
  );
}

/** The bold summary at the bottom: what came in, what went out, and the difference. */
function Totals({
  inLabel,
  inflow,
  expenses,
  netLabel,
  unsigned = false,
  netColor,
  expensesColor,
}: {
  inLabel: string;
  inflow: number;
  expenses: number;
  /** The bottom line's label, which may depend on whether it's up or down. */
  netLabel: (net: number) => string;
  /** Show the bottom line without + or − (its label says which way). */
  unsigned?: boolean;
  netColor?: string;
  /** Key color when total expenses is the line on the chart. */
  expensesColor?: string;
}) {
  const net = inflow - expenses;
  return (
    <div className="tt-totals">
      <Row value={money(inflow)} label={inLabel} strong />
      <Row color={expensesColor} value={money(expenses)} label="Total expenses" strong />
      <Row
        color={netColor}
        value={`${unsigned ? "" : net < 0 ? "−" : "+"}${money(Math.abs(net))}`}
        label={netLabel(net)}
        strong
      />
    </div>
  );
}

function Row({
  color,
  value,
  label,
  strong,
  critical,
  subtotal,
}: {
  color?: string;
  value: string;
  label: string;
  strong?: boolean;
  critical?: boolean;
  /** Draws a hairline above: this row sums the rows before it. */
  subtotal?: boolean;
}) {
  const cls = ["tt-row", strong && "strong", critical && "critical", subtotal && "subtotal"];
  return (
    <div className={cls.filter(Boolean).join(" ")}>
      <span className="tt-key" style={{ background: color ?? "transparent" }} />
      <span className="tt-value">{value}</span>
      <span className="tt-label">{label}</span>
    </div>
  );
}
