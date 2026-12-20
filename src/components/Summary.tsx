import type { Plan, Projection, YearRow } from "../engine/types";
import { compact } from "../format";
import type { DollarMode } from "../charts/ProjectionChart";

interface Props {
  plan: Plan;
  projection: Projection;
  dollars: DollarMode;
  /** False until Calculate is pressed: the "Money lasts" answer stays hidden. */
  revealed: boolean;
}

/** Four stat tiles that answer the big questions before anyone reads the chart. */
export function Summary({ plan, projection, dollars, revealed }: Props) {
  const rows = projection.rows;
  if (rows.length === 0) return null;
  const adj = (r: YearRow, v: number) => (dollars === "today" ? v / r.inflationIndex : v);
  const last = rows[rows.length - 1];
  const retireRow = rows.find((r) => r.householdRetired) ?? rows[0];
  const depleted = projection.depletionYear !== null
    ? rows.find((r) => r.year === projection.depletionYear)!
    : null;
  const lifetimeTaxes = rows.reduce((s, r) => s + adj(r, r.taxes.total), 0);
  /** "age 84" for one person; "Spouse 84" for a couple (whoever is still in the plan). */
  const ageText = (r: YearRow) => {
    const id = r.ages.p1 !== null ? "p1" : "p2";
    return plan.hasSpouse ? `${plan.people[id].name} ${r.ages[id]}` : `age ${r.ages[id]}`;
  };

  return (
    <div className="tiles">
      {revealed ? (
        <div className={`tile ${depleted ? "tile-critical" : "tile-good"}`}>
          <div className="tile-label">Money lasts</div>
          <div className="tile-value">
            <span className="status-icon" aria-hidden>
              {depleted ? "⚠" : "✓"}
            </span>
            {depleted ? `Until ${depleted.year}` : "For life"}
          </div>
          <div className="tile-sub">
            {depleted
              ? `Savings run out · ${ageText(depleted)}`
              : `Through ${last.year} · ${ageText(last)}`}
          </div>
        </div>
      ) : (
        <div className="tile">
          <div className="tile-label">Money lasts</div>
          <div className="tile-value tile-pending">???</div>
          <div className="tile-sub">Press Find out! for the answer</div>
        </div>
      )}
      <div className="tile">
        <div className="tile-label">Net worth at retirement</div>
        <div className="tile-value">{compact(adj(retireRow, retireRow.balances.netWorth))}</div>
        <div className="tile-sub">
          {compact(adj(retireRow, retireRow.balances.investments))} invested · {retireRow.year}
        </div>
      </div>
      <div className="tile">
        <div className="tile-label">Net worth at end of plan</div>
        <div className="tile-value">{compact(adj(last, last.balances.netWorth))}</div>
        <div className="tile-sub">
          {compact(adj(last, last.balances.investments))} invested · {last.year}
        </div>
      </div>
      <div className="tile">
        <div className="tile-label">Lifetime taxes</div>
        <div className="tile-value">{compact(lifetimeTaxes)}</div>
        <div className="tile-sub">Federal, state and payroll</div>
      </div>
    </div>
  );
}
