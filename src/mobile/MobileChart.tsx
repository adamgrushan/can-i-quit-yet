// The phone's charts. One chart at a time, edge to edge, with almost no
// axis furniture: a few gridlines labelled inside the plot and three or four
// labels along the bottom. There is no hover on a phone, so a year is always
// picked: drag the handle (or tap) to move it, and that year's numbers sit in
// the page under the chart, never under a finger.

import {
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { scaleBand, scaleLinear, type ScaleLinear } from "d3-scale";
import { area, line } from "d3-shape";
import type { IncomeBySource, Plan, Projection, YearRow } from "../engine/types";
import { compact } from "../format";
import { INCOME_SERIES, INFLOW_SERIES, OUTFLOW_SERIES, WORTH_SERIES, cashFlow } from "../charts/series";
import { StackedBar, primaryAge, useWidth, type DollarMode, type Panel } from "../charts/ProjectionChart";
import { Tooltip } from "../charts/Tooltip";

const LANE = 26; // the picked year's label rides above the plot
const PLOT_H = 208;
const AXIS_H = 40;
const PAD = 6; // keeps the first and last year off the card's edge
const BAR_MAX = 18;
const TOP = LANE + 14; // room for the top gridline's label
const BOTTOM = LANE + PLOT_H;
const SVG_H = BOTTOM + AXIS_H;

const TITLES: Record<Panel, string> = {
  worth: "Net worth",
  income: "Income and spending each year",
  flow: "Money in vs. money out",
};

interface Props {
  plan: Plan;
  projection: Projection;
  dollars: DollarMode;
  panel: Panel;
}

export function MobileChart({ plan, projection, dollars, panel }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const width = useWidth(wrapRef);
  const rows = projection.rows;
  const adj = (row: YearRow, v: number) => (dollars === "today" ? v / row.inflationIndex : v);

  const x = useMemo(
    () =>
      scaleBand<number>()
        .domain(rows.map((r) => r.year))
        .range([PAD, Math.max(PAD + 1, width - PAD)])
        .paddingInner(0.3)
        .paddingOuter(0.15),
    [rows, width],
  );
  const scrub = useScrub(rows.length, wrapRef, (px) =>
    Math.floor((px - PAD - x.step() * x.paddingOuter()) / x.step()),
  );

  if (rows.length === 0) {
    return <div className="empty">Fill in a birthday and “Plan to live to” to see the charts.</div>;
  }

  // Until a year is picked, the handle waits at retirement: where the story turns.
  const retireAt = rows.findIndex((r) => r.householdRetired);
  const index = Math.min(rows.length - 1, scrub.picked ?? Math.max(0, retireAt));
  const row = rows[index];
  const barW = Math.min(BAR_MAX, x.bandwidth());
  const cx = (year: number) => (x(year) ?? 0) + x.bandwidth() / 2;
  const range: [number, number] = [BOTTOM, TOP];

  const incomeOf = (r: YearRow): IncomeBySource => r.income;
  const expenses = (r: YearRow) => adj(r, r.spending + r.taxes.total);
  const presentIncome = INCOME_SERIES.filter((s) => rows.some((r) => incomeOf(r)[s.key] > 1));
  const presentInflows = INFLOW_SERIES.filter((s) => rows.some((r) => r.income[s.key] > 1));
  const hasDebt = rows.some((r) => r.balances.debt > 1);
  const hasProperty = rows.some((r) => r.balances.property > 1);
  const hasLoanPayments = rows.some((r) => r.loanPayments > 1);
  const hasEvents = rows.some((r) => r.eventExpenses > 1);
  const flows = rows.map(cashFlow);

  // The same scales as the desktop charts (see ProjectionChart), in less room.
  let y: ScaleLinear<number, number>;
  if (panel === "income") {
    const top = Math.max(
      1,
      ...rows.map((r) =>
        Math.max(adj(r, INCOME_SERIES.reduce((s, k) => s + incomeOf(r)[k.key], 0)), expenses(r)),
      ),
    );
    y = scaleLinear().domain([0, top * 1.05]).range(range).nice(4);
  } else if (panel === "worth") {
    const top = Math.max(1, ...rows.map((r) => adj(r, r.balances.investments + r.balances.property)));
    const bottom = -Math.max(0, ...rows.map((r) => adj(r, r.balances.debt)));
    const niceTop = scaleLinear().domain([0, top * 1.05]).nice(4).domain()[1];
    y = scaleLinear().domain([bottom * 1.15, niceTop]).range(range);
  } else {
    const top = Math.max(1, ...rows.map((r, i) => adj(r, flows[i].inflow)));
    const bottom = -Math.max(1, ...rows.map((r, i) => adj(r, flows[i].outflow)));
    y = scaleLinear().domain([bottom * 1.08, top * 1.08]).range(range);
  }

  const pathOf = (f: (r: YearRow, i: number) => number) =>
    line<YearRow>()
      .x((r) => cx(r.year))
      .y((r, i) => y(f(r, i)))(rows) ?? "";
  const areaOf = (lo: (r: YearRow) => number, hi: (r: YearRow) => number) =>
    area<YearRow>()
      .x((r) => cx(r.year))
      .y0((r) => y(lo(r)))
      .y1((r) => y(hi(r)))(rows) ?? "";

  const inv = (r: YearRow) => adj(r, r.balances.investments);
  const invProp = (r: YearRow) => adj(r, r.balances.investments + r.balances.property);
  const negDebt = (r: YearRow) => -adj(r, r.balances.debt);
  const nw = (r: YearRow) => adj(r, r.balances.netWorth);
  const net = (r: YearRow, i: number) => adj(r, flows[i].net);

  // The two years that change the story, marked on the plot and named on the axis.
  const retireYear = retireAt > 0 ? rows[retireAt].year : null;
  const markers: Mark[] = [];
  if (retireYear !== null) markers.push({ year: retireYear, label: `Retire ${retireYear}`, critical: false });
  if (projection.depletionYear !== null) {
    markers.push({ year: projection.depletionYear, label: `Runs out ${projection.depletionYear}`, critical: true });
  }
  const markerX = (year: number) => (x(year) ?? 0) - (x.step() * x.paddingInner()) / 2;
  const ageOf = (year: number) => {
    const r = rows.find((q) => q.year === year);
    return r ? primaryAge(r) : "";
  };

  const spendingExtras = [hasLoanPayments && "loans", hasEvents && "life events"].filter(Boolean);
  const spendingLabel = spendingExtras.length
    ? `Spending${spendingExtras.length === 2 ? ", loans" : ""} & ${spendingExtras.at(-1)}`
    : null;
  const legend: Key[] =
    panel === "income"
      ? [
          ...presentIncome.map((s) => ({ label: s.label, color: s.color, kind: "rect" as const })),
          { label: "Total expenses", color: "var(--ink)", kind: "line" as const },
        ]
      : panel === "worth"
        ? [
            { label: WORTH_SERIES[0].label, color: WORTH_SERIES[0].color, kind: "rect" as const },
            ...(hasProperty ? [{ label: WORTH_SERIES[1].label, color: WORTH_SERIES[1].color, kind: "rect" as const }] : []),
            ...(hasDebt ? [{ label: "Debt", color: "var(--s-negative)", kind: "rect" as const }] : []),
            { label: "Net worth", color: "var(--ink)", kind: "line" as const },
          ]
        : [
            ...presentInflows.map((s) => ({ label: s.label, color: s.color, kind: "rect" as const })),
            ...OUTFLOW_SERIES.map((s) => ({
              label: s.key === "spending" && spendingLabel ? spendingLabel : s.label,
              color: s.color,
              kind: "rect" as const,
            })),
            { label: "Savings grow or shrink", color: "var(--ink)", kind: "line" as const },
          ];

  const dotY = panel === "income" ? y(expenses(row)) : panel === "worth" ? y(nw(row)) : y(net(row, index));

  return (
    <div
      className="chart-wrap m-chart"
      ref={wrapRef}
      tabIndex={0}
      role="group"
      aria-label={`${TITLES[panel]} chart. Drag across it, or use the left and right arrow keys, to pick a year.`}
      onKeyDown={scrub.onKeyDown(index)}
    >
      <ChartHead title={TITLES[panel]} legend={legend} />
      <svg width={width} height={SVG_H} className="chart-svg" role="img" aria-label={TITLES[panel]}>
        <GridLines y={y} ticks={4} width={width} />

        {panel === "income" && (
          <>
            {rows.map((r) => (
              <StackedBar
                key={r.year}
                y={y}
                left={cx(r.year) - barW / 2}
                width={barW}
                direction="up"
                segments={presentIncome.map((s) => ({ key: s.key, color: s.color, value: adj(r, incomeOf(r)[s.key]) }))}
              />
            ))}
            <line x1={0} x2={width} y1={y(0)} y2={y(0)} className="baseline" />
            <path d={pathOf(expenses)} className="series-line" style={{ stroke: "var(--ink)" }} />
          </>
        )}

        {panel === "worth" && (
          <>
            <path d={areaOf(() => 0, inv)} className="area" style={{ fill: "var(--s-investments)" }} />
            <path d={pathOf(inv)} className="edge-line" style={{ stroke: "var(--s-investments)" }} />
            {hasProperty && (
              <>
                <path d={areaOf(inv, invProp)} className="area" style={{ fill: "var(--s-property)" }} />
                <path d={pathOf(invProp)} className="edge-line" style={{ stroke: "var(--s-property)" }} />
              </>
            )}
            {hasDebt && (
              <>
                <path d={areaOf(negDebt, () => 0)} className="area area-negative" style={{ fill: "var(--s-negative)" }} />
                <path d={pathOf(negDebt)} className="edge-line" style={{ stroke: "var(--s-negative)" }} />
              </>
            )}
            <line x1={0} x2={width} y1={y(0)} y2={y(0)} className="baseline" />
            <path d={pathOf(nw)} className="series-line" style={{ stroke: "var(--ink)" }} />
          </>
        )}

        {panel === "flow" && (
          <>
            {rows.map((r, i) => (
              <g key={r.year}>
                <StackedBar
                  y={y}
                  left={cx(r.year) - barW / 2}
                  width={barW}
                  direction="up"
                  segments={presentInflows.map((s) => ({ key: s.key, color: s.color, value: adj(r, r.income[s.key]) }))}
                />
                <StackedBar
                  y={y}
                  left={cx(r.year) - barW / 2}
                  width={barW}
                  direction="down"
                  segments={OUTFLOW_SERIES.map((s) => ({ key: s.key, color: s.color, value: adj(r, flows[i].outflows[s.key]) }))}
                />
              </g>
            ))}
            <line x1={0} x2={width} y1={y(0)} y2={y(0)} className="baseline" />
            <path d={pathOf(net)} className="series-line" style={{ stroke: "var(--ink)" }} />
          </>
        )}

        <GridLabels y={y} ticks={4} />
        {markers.map((m) => (
          <line
            key={m.label}
            x1={markerX(m.year)}
            x2={markerX(m.year)}
            y1={TOP - 6}
            y2={BOTTOM}
            className={m.critical ? "m-mark critical" : "m-mark"}
          />
        ))}
        <Cursor x={cx(row.year)} dotY={dotY} label={String(row.year)} width={width} />
        <AxisLabels
          width={width}
          start={{ label: String(rows[0].year), sub: `age ${primaryAge(rows[0])}` }}
          end={{ label: String(rows[rows.length - 1].year), sub: `age ${primaryAge(rows[rows.length - 1])}` }}
          marks={markers.map((m) => ({ ...m, x: markerX(m.year), sub: `age ${ageOf(m.year)}` }))}
        />
        <rect x={0} y={0} width={width} height={SVG_H} className="m-touch" {...scrub.handlers} />
      </svg>

      <Tooltip
        docked
        row={row}
        panel={panel}
        plan={plan}
        projection={projection}
        dollars={dollars}
        left={0}
        top={0}
        containerWidth={0}
        containerHeight={0}
      />
    </div>
  );
}

// ---- Shared pieces ----------------------------------------------------------

interface Key {
  label: string;
  color: string;
  kind: "rect" | "line";
}

interface Mark {
  year: number;
  label: string;
  critical: boolean;
}

function ChartHead({ title, legend }: { title: string; legend: Key[] }) {
  return (
    <div className="panel-head">
      <h3>{title}</h3>
      <ul className="legend">
        {legend.map((l) => (
          <li key={l.label}>
            <span className={`key key-${l.kind}`} style={{ background: l.color }} />
            {l.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

const gridTicks = (y: ScaleLinear<number, number>, ticks: number) =>
  y.ticks(ticks).filter((t) => t >= y.domain()[0]);

/** Gridlines across the whole card, drawn under the bars and lines. */
function GridLines({ y, ticks, width }: { y: ScaleLinear<number, number>; ticks: number; width: number }) {
  return (
    <g>
      {gridTicks(y, ticks)
        .filter((t) => t !== 0)
        .map((t) => (
          <line key={t} x1={0} x2={width} y1={y(t)} y2={y(t)} className="grid" />
        ))}
    </g>
  );
}

/**
 * Each gridline's amount, inside the plot and just above its line, drawn over
 * the bars (with a white edge) so the first years can't hide it.
 */
function GridLabels({ y, ticks }: { y: ScaleLinear<number, number>; ticks: number }) {
  return (
    <g>
      {gridTicks(y, ticks).map((t) => (
        <text key={t} x={PAD} y={y(t) - 5} className="tick m-tick">
          {compact(t)}
        </text>
      ))}
    </g>
  );
}

/** The picked year: a line with its year on top and a grip to drag at the bottom. */
function Cursor({ x, dotY, label, width }: { x: number; dotY?: number; label: string; width: number }) {
  const pillW = 46;
  const pillX = Math.max(1, Math.min(width - pillW - 1, x - pillW / 2));
  return (
    <g className="m-cursor">
      <line x1={x} x2={x} y1={LANE - 4} y2={BOTTOM} />
      <rect x={pillX} y={2} width={pillW} height={20} rx={10} className="m-pill" />
      <text x={pillX + pillW / 2} y={12} dy="0.35em" textAnchor="middle" className="m-pill-text">
        {label}
      </text>
      {dotY !== undefined && <circle cx={x} cy={dotY} r={4.5} className="end-dot" style={{ fill: "var(--ink)" }} />}
      <g transform={`translate(${Math.max(16, Math.min(width - 16, x))},${BOTTOM - 9})`}>
        <rect x={-15} y={-8} width={30} height={16} rx={8} className="m-grip" />
        <path d="M-4,-3.5 L-7.5,0 L-4,3.5 M4,-3.5 L7.5,0 L4,3.5" className="m-grip-arrows" />
      </g>
    </g>
  );
}

/**
 * The bottom axis: the first and last year, plus the marked years where they
 * fit. A label that would run into one already placed is left out; the mark
 * on the plot and the numbers under the chart still tell it.
 */
function AxisLabels({
  width,
  start,
  end,
  marks,
}: {
  width: number;
  start: { label: string; sub: string };
  end: { label: string; sub: string };
  marks: (Mark & { x: number; sub: string })[];
}) {
  const CHAR = 7; // about one character of the 13px tick font
  const span = (label: string, sub: string) => Math.max(label.length, sub.length) * CHAR;
  const placed: { from: number; to: number }[] = [
    { from: PAD, to: PAD + span(start.label, start.sub) },
    { from: width - PAD - span(end.label, end.sub), to: width - PAD },
  ];
  const fits = (from: number, to: number) => placed.every((p) => to + 10 < p.from || from - 10 > p.to);
  const shown = [...marks]
    .sort((a, b) => Number(b.critical) - Number(a.critical))
    .flatMap((m) => {
      const w = span(m.label, m.sub);
      const from = Math.max(PAD, Math.min(width - PAD - w, m.x - w / 2));
      if (!fits(from, from + w)) return [];
      placed.push({ from, to: from + w });
      return [{ ...m, at: from + w / 2 }];
    });
  const top = BOTTOM + 17;
  return (
    <g>
      <text x={PAD} y={top} className="tick">
        {start.label}
        <tspan x={PAD} dy="1.25em" className="tick-sub">
          {start.sub}
        </tspan>
      </text>
      <text x={width - PAD} y={top} textAnchor="end" className="tick">
        {end.label}
        <tspan x={width - PAD} dy="1.25em" className="tick-sub">
          {end.sub}
        </tspan>
      </text>
      {shown.map((m) => (
        <text key={m.label} x={m.at} y={top} textAnchor="middle" className={m.critical ? "tick m-axis-critical" : "tick"}>
          {m.label}
          <tspan x={m.at} dy="1.25em" className="tick-sub">
            {m.sub}
          </tspan>
        </text>
      ))}
    </g>
  );
}

/**
 * Picking a year by touch. A sideways drag moves the handle; an up-and-down
 * drag is left to the page (the plot sets touch-action: pan-y), so scrolling
 * past the chart never moves it. A tap jumps the handle there. A mouse just
 * points.
 */
function useScrub(count: number, wrapRef: RefObject<HTMLDivElement | null>, toIndex: (px: number) => number) {
  const [picked, setPicked] = useState<number | null>(null);
  const touch = useRef<{ x: number; y: number; scrubbing: boolean } | null>(null);
  const clampIndex = (i: number) => Math.max(0, Math.min(count - 1, i));
  const pick = (e: PointerEvent<SVGRectElement>) => {
    const box = wrapRef.current!.getBoundingClientRect();
    setPicked(clampIndex(toIndex(e.clientX - box.left)));
  };
  const handlers = {
    onPointerDown: (e: PointerEvent<SVGRectElement>) => {
      if (e.pointerType === "mouse") pick(e);
      else touch.current = { x: e.clientX, y: e.clientY, scrubbing: false };
    },
    onPointerMove: (e: PointerEvent<SVGRectElement>) => {
      if (e.pointerType === "mouse") return pick(e);
      const t = touch.current;
      if (!t) return;
      const dx = Math.abs(e.clientX - t.x);
      if (!t.scrubbing && dx > 6 && dx > Math.abs(e.clientY - t.y)) t.scrubbing = true;
      if (t.scrubbing) pick(e);
    },
    onPointerUp: (e: PointerEvent<SVGRectElement>) => {
      const t = touch.current;
      touch.current = null;
      if (t && !t.scrubbing && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 10) pick(e);
    },
    onPointerCancel: () => {
      touch.current = null;
    },
  };
  const onKeyDown = (current: number) => (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setPicked(clampIndex(current + (e.key === "ArrowRight" ? 1 : -1)));
  };
  return { picked, handlers, onKeyDown };
}
