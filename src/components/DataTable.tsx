import type { Plan, Projection, YearRow } from "../engine/types";
import { money } from "../format";
import type { DollarMode, TaxMode } from "../charts/ProjectionChart";
import { cashFlow } from "../charts/series";

interface Props {
  plan: Plan;
  projection: Projection;
  dollars: DollarMode;
  taxMode: TaxMode;
}

/** The same numbers as the chart, year by year. */
export function DataTable({ plan, projection, dollars, taxMode }: Props) {
  const adj = (r: YearRow, v: number) => (dollars === "today" ? v / r.inflationIndex : v);
  const income = (r: YearRow) => (taxMode === "before" ? r.income : r.incomeAfterTax);
  const columns: { label: string; value: (r: YearRow) => number }[] = [
    { label: "Salary", value: (r) => income(r).salary },
    { label: "Social Security", value: (r) => income(r).socialSecurity },
    { label: "Pension & other", value: (r) => income(r).other },
    { label: "RMDs", value: (r) => income(r).rmd },
    { label: "Withdrawals", value: (r) => income(r).withdrawals },
    { label: "Taxes", value: (r) => r.taxes.total },
    { label: "Spending", value: (r) => r.spending },
    { label: "Saved", value: (r) => r.saved },
    { label: "Shortfall", value: (r) => r.shortfall },
    { label: "Money in", value: (r) => cashFlow(r).inflow },
    { label: "Money out", value: (r) => cashFlow(r).outflow },
    { label: "Difference", value: (r) => cashFlow(r).net },
    { label: "Investments", value: (r) => r.balances.investments },
    { label: "Home & assets", value: (r) => r.balances.property },
    { label: "Debt", value: (r) => r.balances.debt },
    { label: "Net worth", value: (r) => r.balances.netWorth },
  ];
  const ageHeader = plan.hasSpouse ? `Ages (${plan.people.p1.name} / ${plan.people.p2.name})` : "Age";

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Year</th>
            <th>{ageHeader}</th>
            {columns.map((c) => (
              <th key={c.label}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {projection.rows.map((r) => (
            <tr key={r.year} className={r.shortfall > 0 ? "row-critical" : undefined}>
              <td>{r.year}</td>
              <td>{plan.hasSpouse ? `${r.ages.p1 ?? "–"} / ${r.ages.p2 ?? "–"}` : r.ages.p1}</td>
              {columns.map((c) => (
                <td key={c.label}>{money(adj(r, c.value(r)))}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
