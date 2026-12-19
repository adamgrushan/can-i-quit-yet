// Key results side by side, one column per scenario, with each scenario's
// difference from Baseline underneath. The Table view in Scenarios mode.

import type { Projection, YearRow } from "../engine/types";
import { compact } from "../format";
import type { DollarMode } from "../charts/ProjectionChart";
import type { Scenario } from "../scenarios/types";
import { baselineName, scenarioColor } from "../scenarios/storage";

interface Props {
  scenarios: Scenario[];
  projections: Record<string, Projection>;
  dollars: DollarMode;
  /** The answer rows stay hidden until Calculate is pressed. */
  revealed: boolean;
}

interface Metric {
  label: string;
  /** A number to compare with Baseline, or null for text-only rows. */
  value: (p: Projection) => number | null;
  text: (p: Projection) => string;
  /** Hidden until Calculate. */
  answer?: boolean;
  /** Signed difference vs Baseline, already formatted. */
  delta?: (diff: number) => string;
}

export function Scorecard({ scenarios, projections, dollars, revealed }: Props) {
  const adj = (r: YearRow, v: number) => (dollars === "today" ? v / r.inflationIndex : v);
  const lastRow = (p: Projection) => p.rows[p.rows.length - 1];
  const retireRow = (p: Projection) => p.rows.find((r) => r.householdRetired) ?? p.rows[0];
  const signedMoney = (d: number) => `${d >= 0 ? "+" : "−"}${compact(Math.abs(d))}`;

  const metrics: Metric[] = [
    {
      label: "Can I quit?",
      value: () => null,
      text: (p) => (p.depletionYear === null ? "Yes." : "No."),
      answer: true,
    },
    {
      label: "Money lasts",
      value: (p) => (p.depletionYear ?? lastRow(p).year + 1),
      text: (p) => (p.depletionYear === null ? `Through ${lastRow(p).year}` : `Until ${p.depletionYear}`),
      answer: true,
      delta: (d) => `${d >= 0 ? "+" : "−"}${Math.abs(d)} yr`,
    },
    {
      label: "Spendable savings at retirement",
      value: (p) => adj(retireRow(p), retireRow(p).balances.investments),
      text: (p) => compact(adj(retireRow(p), retireRow(p).balances.investments)),
      delta: signedMoney,
    },
    {
      label: "Spendable savings at the end",
      value: (p) => adj(lastRow(p), lastRow(p).balances.investments),
      text: (p) => compact(adj(lastRow(p), lastRow(p).balances.investments)),
      delta: signedMoney,
    },
    {
      label: "Net worth at the end",
      value: (p) => adj(lastRow(p), lastRow(p).balances.netWorth),
      text: (p) => compact(adj(lastRow(p), lastRow(p).balances.netWorth)),
      delta: signedMoney,
    },
    {
      label: "Lifetime taxes",
      value: (p) => p.rows.reduce((s, r) => s + adj(r, r.taxes.total), 0),
      text: (p) => compact(p.rows.reduce((s, r) => s + adj(r, r.taxes.total), 0)),
      delta: signedMoney,
    },
  ];

  const baseline = scenarios.find((s) => s.isBaseline);
  const baseName = baselineName(scenarios);
  const baseProjection = baseline ? projections[baseline.id] : undefined;
  const shown = scenarios.filter((s) => projections[s.id]?.rows.length);

  return (
    <div className="table-wrap scorecard">
      <table>
        <thead>
          <tr>
            <th />
            {shown.map((s) => (
              <th key={s.id}>
                <span className="scenario-dot" style={{ background: scenarioColor(s.colorIndex) }} />
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {metrics.map((m) => (
            <tr key={m.label}>
              <th scope="row">{m.label}</th>
              {shown.map((s) => {
                const p = projections[s.id];
                if (m.answer && !revealed) {
                  return (
                    <td key={s.id} className="pending">
                      ???
                    </td>
                  );
                }
                const v = m.value(p);
                const b = baseProjection ? m.value(baseProjection) : null;
                const showDelta = !s.isBaseline && m.delta && v !== null && b !== null && Math.abs(v - b) >= 0.5;
                const answerClass =
                  m.label === "Can I quit?" ? (p.depletionYear === null ? " answer-yes" : " answer-no") : "";
                return (
                  <td key={s.id} className={answerClass}>
                    <span className="score-value">{m.text(p)}</span>
                    {showDelta && <span className="score-delta">{m.delta!(v! - b!)} vs. {baseName}</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
