// Net worth (everything owned, home included, minus debts) over time, one
// line per scenario that's checked in the scenarios rail. One measure across
// scenarios, so they can share a chart; the other charts show one scenario.

import { useMemo, useRef, useState, type PointerEvent } from "react";
import { scaleLinear } from "d3-scale";
import { line } from "d3-shape";
import type { Plan, Projection, YearRow } from "../engine/types";
import { compact, money } from "../format";
import { scenarioColor } from "../scenarios/storage";
import { useWidth, type DollarMode } from "./ProjectionChart";

export interface ComparedScenario {
  id: string;
  name: string;
  colorIndex: number;
  projection: Projection;
}

interface Props {
  scenarios: ComparedScenario[];
  /** Drawn a little heavier: the one being edited. */
  selectedId: string;
  /** Baseline's plan, for the ages under the years. */
  baseline: Plan;
  dollars: DollarMode;
}

const MARGIN = { top: 16, right: 168, bottom: 44, left: 64 };
const PLOT_H = 380;
const LABEL_GAP = 16;
const TOOLTIP_W = 260;

export function ComparisonChart({ scenarios, selectedId, baseline, dollars }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const width = useWidth(wrapRef);
  const [hover, setHover] = useState<{ year: number; y: number } | null>(null);

  const series = useMemo(
    () =>
      scenarios.map((s) => ({
        ...s,
        points: s.projection.rows.map((r) => ({ year: r.year, value: netWorth(r, dollars) })),
      })),
    [scenarios, dollars],
  );
  const years = series.flatMap((s) => s.points.map((p) => p.year));
  if (series.length === 0 || years.length === 0) {
    return (
      <div className="chart-wrap" ref={wrapRef}>
        <p className="empty">Check a scenario in the list to draw it here.</p>
      </div>
    );
  }

  const minYear = Math.min(...years);
  const maxYear = Math.max(...years);
  const plotW = Math.max(200, width - MARGIN.left - MARGIN.right);
  const x = scaleLinear().domain([minYear, maxYear]).range([MARGIN.left, MARGIN.left + plotW]);
  const values = series.flatMap((s) => s.points.map((p) => p.value));
  const top = Math.max(1, ...values);
  // Net worth can go below zero when debts outweigh everything owned.
  const bottom = Math.min(0, ...values);
  const y = scaleLinear()
    .domain([bottom * 1.05, top * 1.05])
    .range([MARGIN.top + PLOT_H, MARGIN.top])
    .nice(5);
  const path = line<{ year: number; value: number }>()
    .x((p) => x(p.year))
    .y((p) => y(p.value));

  // End labels, nudged apart so names never overlap; a short leader line
  // connects each one to the end of its line.
  const ends = series
    .map((s) => {
      const last = s.points[s.points.length - 1];
      return { s, x: x(last.year), y: y(last.value), labelY: y(last.value), value: last.value };
    })
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) {
    ends[i].labelY = Math.max(ends[i].labelY, ends[i - 1].labelY + LABEL_GAP);
  }
  const overflow = ends.length ? ends[ends.length - 1].labelY - (MARGIN.top + PLOT_H) : 0;
  if (overflow > 0) for (const e of ends) e.labelY -= overflow;

  const tickEvery = [1, 2, 5, 10, 20].find((n) => (n * plotW) / Math.max(1, maxYear - minYear) >= 56) ?? 20;
  const xTicks: number[] = [];
  for (let yr = Math.ceil(minYear / tickEvery) * tickEvery; yr <= maxYear; yr += tickEvery) xTicks.push(yr);
  const ageIn = (year: number) => year - baseline.people.p1.birthYear;

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const box = wrapRef.current!.getBoundingClientRect();
    const year = Math.round(x.invert(e.clientX - box.left));
    setHover({ year: Math.max(minYear, Math.min(maxYear, year)), y: e.clientY - box.top });
  };

  const svgH = MARGIN.top + PLOT_H + MARGIN.bottom;
  const hoverX = hover ? x(hover.year) : 0;
  const flip = hoverX + 16 + TOOLTIP_W > width;

  return (
    <div className="chart-wrap" ref={wrapRef}>
      <div className="panel-head">
        <h3>Net worth by scenario</h3>
        <ul className="legend">
          {series.map((s) => (
            <li key={s.id}>
              <span className="key key-line" style={{ background: scenarioColor(s.colorIndex) }} />
              {s.name}
            </li>
          ))}
        </ul>
      </div>
      <svg
        width={width}
        height={svgH}
        className="chart-svg"
        role="img"
        aria-label="Net worth over time, one line per scenario"
      >
        {y.ticks(5).map((t) => (
          <g key={t}>
            {t !== 0 && (
              <line x1={MARGIN.left} x2={MARGIN.left + plotW} y1={y(t)} y2={y(t)} className="grid" />
            )}
            <text x={MARGIN.left - 10} y={y(t)} dy="0.35em" textAnchor="end" className="tick">
              {compact(t)}
            </text>
          </g>
        ))}
        <line x1={MARGIN.left} x2={MARGIN.left + plotW} y1={y(0)} y2={y(0)} className="baseline" />

        {/* Other scenarios first, so the selected one draws on top. */}
        {[...series]
          .sort((a, b) => Number(a.id === selectedId) - Number(b.id === selectedId))
          .map((s) => (
            <path
              key={s.id}
              d={path(s.points) ?? ""}
              className="series-line"
              style={{ stroke: scenarioColor(s.colorIndex), strokeWidth: s.id === selectedId ? 3 : 2 }}
            />
          ))}

        {/* Where a scenario's savings run out, on its line: net worth
            doesn't reach zero then, since the home still counts. */}
        {series.map((s) => {
          const year = s.projection.depletionYear;
          const at = s.points.find((p) => p.year === year);
          if (year === null || !at) return null;
          return (
            <g key={s.id} className="runs-out">
              <circle cx={x(year)} cy={y(at.value)} r={5} style={{ fill: scenarioColor(s.colorIndex) }} className="end-dot" />
              <text x={x(year)} y={y(at.value) - 10} textAnchor="middle">
                Savings run out {year}
              </text>
            </g>
          );
        })}

        {ends.map((e) => (
          <g key={e.s.id}>
            <circle cx={e.x} cy={e.y} r={4} className="end-dot" style={{ fill: scenarioColor(e.s.colorIndex) }} />
            {Math.abs(e.labelY - e.y) > 1 && (
              <line x1={e.x + 5} y1={e.y} x2={e.x + 12} y2={e.labelY} className="leader" />
            )}
            <text x={e.x + 14} y={e.labelY} dy="0.35em" className="end-label">
              <tspan className="end-name">{e.s.name}</tspan> {compact(e.value)}
            </text>
          </g>
        ))}

        {xTicks.map((yr) => (
          <g key={yr} transform={`translate(${x(yr)},${MARGIN.top + PLOT_H + 18})`}>
            <text className="tick" textAnchor="middle">{yr}</text>
            <text className="tick tick-sub" textAnchor="middle" dy="1.25em">
              {ageIn(yr)}
            </text>
          </g>
        ))}
        <text x={MARGIN.left - 10} y={MARGIN.top + PLOT_H + 18} className="tick" textAnchor="end">
          Year
        </text>
        <text x={MARGIN.left - 10} y={MARGIN.top + PLOT_H + 18} dy="1.25em" className="tick tick-sub" textAnchor="end">
          Age
        </text>

        {hover && (
          <>
            <line x1={hoverX} x2={hoverX} y1={MARGIN.top} y2={MARGIN.top + PLOT_H} className="crosshair" />
            {series.map((s) => {
              const p = s.points.find((q) => q.year === hover.year);
              return p ? (
                <circle key={s.id} cx={hoverX} cy={y(p.value)} r={4} className="end-dot" style={{ fill: scenarioColor(s.colorIndex) }} />
              ) : null;
            })}
          </>
        )}
        <rect
          x={MARGIN.left}
          y={0}
          width={plotW}
          height={svgH}
          fill="transparent"
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        />
      </svg>

      {hover && (
        <div
          className="tooltip"
          style={{ left: flip ? hoverX - 16 - TOOLTIP_W : hoverX + 16, top: Math.max(8, hover.y - 40), width: TOOLTIP_W }}
          role="status"
        >
          <div className="tt-head">
            <strong>{hover.year}</strong>
            <span>Age {ageIn(hover.year)}</span>
          </div>
          <div className="tt-group-label">Net worth</div>
          {series
            .map((s) => ({ s, p: s.points.find((q) => q.year === hover.year) }))
            .sort((a, b) => (b.p?.value ?? -1) - (a.p?.value ?? -1))
            .map(({ s, p }) => (
              <div key={s.id} className={`tt-row${s.id === selectedId ? " strong" : ""}`}>
                <span className="tt-key" style={{ background: scenarioColor(s.colorIndex) }} />
                <span className="tt-value">{p ? money(p.value) : "—"}</span>
                <span className="tt-label">{s.name}</span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

/** Net worth at the start of the year: everything owned minus debts. */
function netWorth(r: YearRow, dollars: DollarMode): number {
  const v = r.balances.netWorth;
  return dollars === "today" ? v / r.inflationIndex : v;
}
