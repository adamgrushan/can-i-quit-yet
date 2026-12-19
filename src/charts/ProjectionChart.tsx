import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { scaleBand, scaleLinear } from "d3-scale";
import { area, line } from "d3-shape";
import type { IncomeBySource, Plan, Projection, YearRow } from "../engine/types";
import { compact } from "../format";
import { INCOME_SERIES, INFLOW_SERIES, OUTFLOW_SERIES, WORTH_SERIES, cashFlow } from "./series";
import { Tooltip } from "./Tooltip";

export type DollarMode = "today" | "future";
export type Panel = "income" | "worth" | "flow";
export type TaxMode = "before" | "after";

interface Props {
  plan: Plan;
  projection: Projection;
  dollars: DollarMode;
  taxMode: TaxMode;
}

const MARGIN = { left: 60, right: 100 };
const LANE = 40; // milestone labels above the income plot
const INCOME_H = 300;
const WORTH_H = 190;
const FLOW_H = 220;
const AXIS_H = 44;
const BAR_MAX = 24;
const GAP = 2;
const RADIUS = 4;

export function ProjectionChart({ plan, projection, dollars, taxMode }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const width = useWidth(wrapRef);
  const [hover, setHover] = useState<{ index: number; y: number; panel: Panel } | null>(null);

  const rows = projection.rows;
  const adj = (row: YearRow, v: number) => (dollars === "today" ? v / row.inflationIndex : v);
  const incomeOf = (row: YearRow): IncomeBySource =>
    taxMode === "before" ? row.income : row.incomeAfterTax;
  // Before tax, the line is total expenses including taxes. After tax, the bars
  // already have taxes taken out, so the line is spending without taxes.
  const lineValue = (row: YearRow) =>
    taxMode === "before" ? row.spending + row.taxes.total : row.spending;
  const lineLabel = taxMode === "before" ? "Total expenses" : "Spending";

  const presentIncome = INCOME_SERIES.filter((s) => rows.some((r) => incomeOf(r)[s.key] > 1));
  const hasDebt = rows.some((r) => r.balances.debt > 1);
  const hasLoanPayments = rows.some((r) => r.loanPayments > 1);
  const hasProperty = rows.some((r) => r.balances.property > 1);

  const plotW = Math.max(200, width - MARGIN.left - MARGIN.right);
  const x = useMemo(
    () =>
      scaleBand<number>()
        .domain(rows.map((r) => r.year))
        .range([MARGIN.left, MARGIN.left + plotW])
        .paddingInner(0.3)
        .paddingOuter(0.15),
    [rows, plotW],
  );
  const barW = Math.min(BAR_MAX, x.bandwidth());
  const cx = (year: number) => (x(year) ?? 0) + x.bandwidth() / 2;

  // ---- Income panel scale ------------------------------------------------
  const incomeTop = Math.max(
    1,
    ...rows.map((r) =>
      Math.max(
        adj(r, INCOME_SERIES.reduce((s, k) => s + incomeOf(r)[k.key], 0)),
        adj(r, lineValue(r)),
      ),
    ),
  );
  const incomeBottom =
    taxMode === "before" ? -Math.max(0, ...rows.map((r) => adj(r, r.taxes.total))) : 0;
  const yIncome = scaleLinear()
    .domain([incomeBottom, incomeTop * 1.05])
    .range([LANE + INCOME_H, LANE])
    .nice(5);

  // ---- Net worth panel scale ---------------------------------------------
  const worthTop = Math.max(
    1,
    ...rows.map((r) => adj(r, r.balances.investments + r.balances.property)),
  );
  const worthBottom = -Math.max(0, ...rows.map((r) => adj(r, r.balances.debt)));
  // Round the top to a clean tick but keep the bottom tight, so a small debt
  // doesn't stretch the axis down to a whole tick step.
  const worthNiceTop = scaleLinear().domain([0, worthTop * 1.05]).nice(4).domain()[1];
  const yWorth = scaleLinear()
    .domain([worthBottom * 1.15, worthNiceTop])
    .range([WORTH_H, 8]);

  // ---- Cash flow panel scale ----------------------------------------------
  const flows = rows.map(cashFlow);
  const presentInflows = INFLOW_SERIES.filter((s) => rows.some((r) => r.income[s.key] > 1));
  const flowTop = Math.max(1, ...rows.map((r, i) => adj(r, flows[i].inflow)));
  const flowBottom = -Math.max(1, ...rows.map((r, i) => adj(r, flows[i].outflow)));
  // Not "niced": rounding both ends out to a whole tick step leaves dead space.
  const yFlow = scaleLinear().domain([flowBottom * 1.08, flowTop * 1.08]).range([FLOW_H, 8]);

  // ---- Milestones (only the two that change the story) --------------------
  const retireYear = rows.find((r) => r.householdRetired)?.year ?? null;
  const markers: { year: number; label: string; critical: boolean }[] = [];
  if (retireYear !== null && retireYear > rows[0]?.year) {
    markers.push({ year: retireYear, label: plan.hasSpouse ? "Both retired" : "Retired", critical: false });
  }
  if (projection.depletionYear !== null) {
    const row = rows.find((r) => r.year === projection.depletionYear)!;
    markers.push({
      year: projection.depletionYear,
      label: `Savings run out · age ${primaryAge(row)}`,
      critical: true,
    });
  }
  const markerX = (year: number) => (x(year) ?? 0) - (x.step() * x.paddingInner()) / 2;

  // ---- Hover ---------------------------------------------------------------
  const indexAt = (px: number) => {
    const i = Math.floor((px - MARGIN.left - x.step() * x.paddingOuter()) / x.step());
    return Math.max(0, Math.min(rows.length - 1, i));
  };
  const onMove = (panel: Panel) => (e: PointerEvent<SVGRectElement>) => {
    const box = wrapRef.current!.getBoundingClientRect();
    setHover({ index: indexAt(e.clientX - box.left), y: e.clientY - box.top, panel });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const cur = hover?.index ?? 0;
    const next = Math.max(0, Math.min(rows.length - 1, cur + (e.key === "ArrowRight" ? 1 : -1)));
    setHover({ index: next, y: hover?.y ?? LANE + 40, panel: hover?.panel ?? "income" });
  };
  const hovered = hover ? rows[hover.index] : null;
  // Hover effects (line, fading, dot) stay on the chart under the pointer.
  const dimmed = (panel: Panel, i: number) =>
    hover !== null && hover.panel === panel && hover.index !== i;

  // ---- X axis ticks ----------------------------------------------------------
  const tickEvery = [1, 2, 5, 10, 20].find((n) => n * x.step() >= 56) ?? 20;
  const ticks = rows.filter((r) => r.year % tickEvery === 0);

  const fullH = LANE + INCOME_H + 8;
  const worthSvgH = WORTH_H + 8;
  const flowSvgH = FLOW_H + AXIS_H;

  const incomeLegend = [
    ...presentIncome.map((s) => ({ label: s.label, color: s.color, kind: "rect" as const })),
    ...(taxMode === "before"
      ? [{ label: "Taxes", color: "var(--s-negative)", kind: "rect" as const }]
      : []),
    { label: lineLabel, color: "var(--ink)", kind: "line" as const },
  ];
  const worthLegend = [
    { label: WORTH_SERIES[0].label, color: WORTH_SERIES[0].color, kind: "rect" as const },
    ...(hasProperty
      ? [{ label: WORTH_SERIES[1].label, color: WORTH_SERIES[1].color, kind: "rect" as const }]
      : []),
    ...(hasDebt ? [{ label: "Debt", color: "var(--s-negative)", kind: "rect" as const }] : []),
    { label: "Net worth", color: "var(--ink)", kind: "line" as const },
  ];
  const flowLegend = [
    ...presentInflows.map((s) => ({ label: s.label, color: s.color, kind: "rect" as const })),
    ...OUTFLOW_SERIES.map((s) => ({
      label: s.key === "spending" && hasLoanPayments ? "Everyday spending & loans" : s.label,
      color: s.color,
      kind: "rect" as const,
    })),
    { label: "Difference", color: "var(--ink)", kind: "line" as const },
  ];
  const netPath =
    line<YearRow>()
      .x((r) => cx(r.year))
      .y((r, i) => yFlow(adj(r, flows[i].net)))(rows) ?? "";

  const spendingPath =
    line<YearRow>()
      .x((r) => cx(r.year))
      .y((r) => yIncome(adj(r, lineValue(r))))(rows) ?? "";

  const worthArea = (lo: (r: YearRow) => number, hi: (r: YearRow) => number) =>
    area<YearRow>()
      .x((r) => cx(r.year))
      .y0((r) => yWorth(lo(r)))
      .y1((r) => yWorth(hi(r)))(rows) ?? "";
  const worthLine = (f: (r: YearRow) => number) =>
    line<YearRow>()
      .x((r) => cx(r.year))
      .y((r) => yWorth(f(r)))(rows) ?? "";

  const inv = (r: YearRow) => adj(r, r.balances.investments);
  const invProp = (r: YearRow) => adj(r, r.balances.investments + r.balances.property);
  const negDebt = (r: YearRow) => -adj(r, r.balances.debt);
  const nw = (r: YearRow) => adj(r, r.balances.netWorth);
  const last = rows[rows.length - 1];

  if (rows.length === 0) {
    return <div className="empty">Add a person with a plan-until age in the future to see a projection.</div>;
  }

  return (
    <div
      className="chart-wrap"
      ref={wrapRef}
      tabIndex={0}
      role="group"
      aria-label="Projection chart. Use left and right arrow keys to step through years."
      onKeyDown={onKey}
      onBlur={() => setHover(null)}
    >
      <PanelHeader
        title={taxMode === "before" ? "Income and spending each year" : "After-tax income and spending each year"}
        legend={incomeLegend}
      />
      <svg width={width} height={fullH} className="chart-svg" role="img" aria-label={`Income by source, stacked by year, with ${lineLabel.toLowerCase()} as a line`}>
        <GridY scale={yIncome} ticks={5} right={MARGIN.left + plotW} />
        {rows.map((r, i) => (
          <g key={r.year} opacity={dimmed("income", i) ? 0.55 : 1}>
            <StackedBar
              y={yIncome}
              left={cx(r.year) - barW / 2}
              width={barW}
              direction="up"
              segments={presentIncome.map((s) => ({ key: s.key, color: s.color, value: adj(r, incomeOf(r)[s.key]) }))}
            />
            {taxMode === "before" && (
              <StackedBar
                y={yIncome}
                left={cx(r.year) - barW / 2}
                width={barW}
                direction="down"
                segments={[{ key: "taxes", color: "var(--s-negative)", value: adj(r, r.taxes.total) }]}
              />
            )}
          </g>
        ))}
        <line x1={MARGIN.left} x2={MARGIN.left + plotW} y1={yIncome(0)} y2={yIncome(0)} className="baseline" />
        {/* Total expenses (or spending, after tax) line */}
        <path d={spendingPath} className="series-line" style={{ stroke: "var(--ink)" }} />
        <circle cx={cx(last.year)} cy={yIncome(adj(last, lineValue(last)))} r={4} className="end-dot" style={{ fill: "var(--ink)" }} />
        <text x={cx(last.year) + 10} y={yIncome(adj(last, lineValue(last)))} dy="0.35em" className="end-label">
          {lineLabel}
        </text>
        <Markers markers={markers} x={markerX} top={LANE} bottom={LANE + INCOME_H} labelled />
        {hovered && hover?.panel === "income" && (
          <line x1={cx(hovered.year)} x2={cx(hovered.year)} y1={LANE} y2={LANE + INCOME_H} className="crosshair" />
        )}
        <rect
          x={MARGIN.left}
          y={0}
          width={plotW}
          height={fullH}
          fill="transparent"
          onPointerMove={onMove("income")}
          onPointerLeave={() => setHover(null)}
        />
      </svg>

      <PanelHeader title="Net worth" legend={worthLegend} />
      <svg width={width} height={worthSvgH} className="chart-svg" role="img" aria-label="Net worth over time: investments, home and other assets, minus debt">
        <GridY scale={yWorth} ticks={4} right={MARGIN.left + plotW} />
        <path d={worthArea(() => 0, inv)} className="area" style={{ fill: "var(--s-investments)" }} />
        <path d={worthLine(inv)} className="edge-line" style={{ stroke: "var(--s-investments)" }} />
        {hasProperty && (
          <>
            <path d={worthArea(inv, invProp)} className="area" style={{ fill: "var(--s-property)" }} />
            <path d={worthLine(invProp)} className="edge-line" style={{ stroke: "var(--s-property)" }} />
          </>
        )}
        {hasDebt && (
          <>
            <path d={worthArea(negDebt, () => 0)} className="area area-negative" style={{ fill: "var(--s-negative)" }} />
            <path d={worthLine(negDebt)} className="edge-line" style={{ stroke: "var(--s-negative)" }} />
          </>
        )}
        <line x1={MARGIN.left} x2={MARGIN.left + plotW} y1={yWorth(0)} y2={yWorth(0)} className="baseline" />
        <path d={worthLine(nw)} className="series-line" style={{ stroke: "var(--ink)" }} />
        <circle cx={cx(last.year)} cy={yWorth(nw(last))} r={4} className="end-dot" style={{ fill: "var(--ink)" }} />
        <text x={cx(last.year) + 10} y={yWorth(nw(last))} dy="0.35em" className="end-label strong">
          {compact(nw(last))}
        </text>
        <Markers markers={markers} x={markerX} top={8} bottom={WORTH_H} />
        {hovered && hover?.panel === "worth" && (
          <>
            <line x1={cx(hovered.year)} x2={cx(hovered.year)} y1={8} y2={WORTH_H} className="crosshair" />
            <circle cx={cx(hovered.year)} cy={yWorth(nw(hovered))} r={4} className="end-dot" style={{ fill: "var(--ink)" }} />
          </>
        )}
        <rect
          x={MARGIN.left}
          y={0}
          width={plotW}
          height={worthSvgH}
          fill="transparent"
          onPointerMove={onMove("worth")}
          onPointerLeave={() => setHover(null)}
        />
      </svg>

      <PanelHeader title="Money in vs. money out" legend={flowLegend} />
      <svg width={width} height={flowSvgH} className="chart-svg" role="img" aria-label="Cash flow each year: income above zero, spending and taxes below, and the difference as a line">
        <GridY scale={yFlow} ticks={5} right={MARGIN.left + plotW} />
        {rows.map((r, i) => (
          <g key={r.year} opacity={dimmed("flow", i) ? 0.55 : 1}>
            <StackedBar
              y={yFlow}
              left={cx(r.year) - barW / 2}
              width={barW}
              direction="up"
              segments={presentInflows.map((s) => ({ key: s.key, color: s.color, value: adj(r, r.income[s.key]) }))}
            />
            <StackedBar
              y={yFlow}
              left={cx(r.year) - barW / 2}
              width={barW}
              direction="down"
              segments={OUTFLOW_SERIES.map((s) => ({ key: s.key, color: s.color, value: adj(r, flows[i].outflows[s.key]) }))}
            />
          </g>
        ))}
        <line x1={MARGIN.left} x2={MARGIN.left + plotW} y1={yFlow(0)} y2={yFlow(0)} className="baseline" />
        <path d={netPath} className="series-line" style={{ stroke: "var(--ink)" }} />
        <circle cx={cx(last.year)} cy={yFlow(adj(last, flows[rows.length - 1].net))} r={4} className="end-dot" style={{ fill: "var(--ink)" }} />
        <text x={cx(last.year) + 10} y={yFlow(adj(last, flows[rows.length - 1].net))} dy="0.35em" className="end-label strong">
          {compact(adj(last, flows[rows.length - 1].net))}
        </text>
        <Markers markers={markers} x={markerX} top={8} bottom={FLOW_H} />
        {hovered && hover?.panel === "flow" && (
          <>
            <line x1={cx(hovered.year)} x2={cx(hovered.year)} y1={8} y2={FLOW_H} className="crosshair" />
            <circle cx={cx(hovered.year)} cy={yFlow(adj(hovered, flows[hover.index].net))} r={4} className="end-dot" style={{ fill: "var(--ink)" }} />
          </>
        )}
        {/* Shared x axis */}
        {ticks.map((r) => (
          <g key={r.year} transform={`translate(${cx(r.year)},${FLOW_H + 18})`}>
            <text className="tick" textAnchor="middle">{r.year}</text>
            <text className="tick tick-sub" textAnchor="middle" dy="1.25em">
              {primaryAge(r)}
            </text>
          </g>
        ))}
        <text x={MARGIN.left - 10} y={FLOW_H + 18} className="tick" textAnchor="end">Year</text>
        <text x={MARGIN.left - 10} y={FLOW_H + 18} dy="1.25em" className="tick tick-sub" textAnchor="end">
          Age
        </text>
        <rect
          x={MARGIN.left}
          y={0}
          width={plotW}
          height={flowSvgH}
          fill="transparent"
          onPointerMove={onMove("flow")}
          onPointerLeave={() => setHover(null)}
        />
      </svg>

      {hovered && hover && (
        <Tooltip
          row={hovered}
          panel={hover.panel}
          plan={plan}
          projection={projection}
          dollars={dollars}
          taxMode={taxMode}
          left={cx(hovered.year)}
          top={hover.y}
          containerWidth={width}
          containerHeight={wrapRef.current?.clientHeight ?? 0}
        />
      )}
    </div>
  );
}

/** The age shown on the axis: the first person's, or the survivor's. */
function primaryAge(r: YearRow): string {
  return String(r.ages.p1 ?? r.ages.p2 ?? "");
}

function PanelHeader({
  title,
  legend,
}: {
  title: string;
  legend: { label: string; color: string; kind: "rect" | "line" }[];
}) {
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

function GridY({
  scale,
  ticks,
  right,
}: {
  scale: ReturnType<typeof scaleLinear<number, number>>;
  ticks: number;
  right: number;
}) {
  return (
    <g>
      {scale.ticks(ticks).filter((t) => t >= scale.domain()[0]).map((t) => (
        <g key={t}>
          {t !== 0 && <line x1={MARGIN.left} x2={right} y1={scale(t)} y2={scale(t)} className="grid" />}
          <text x={MARGIN.left - 10} y={scale(t)} dy="0.35em" textAnchor="end" className="tick">
            {compact(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

function Markers({
  markers,
  x,
  top,
  bottom,
  labelled = false,
}: {
  markers: { year: number; label: string; critical: boolean }[];
  x: (year: number) => number;
  top: number;
  bottom: number;
  labelled?: boolean;
}) {
  let lastLabelX = -Infinity;
  let row = 0;
  return (
    <g>
      {markers.map((m) => {
        const mx = x(m.year);
        if (labelled) {
          row = mx - lastLabelX < 150 ? row + 1 : 0;
          lastLabelX = mx;
        }
        const baseline = 13 + row * 16;
        return (
          <g key={m.label} className={m.critical ? "marker critical" : "marker"}>
            <line x1={mx} x2={mx} y1={labelled ? baseline - 11 : top} y2={bottom} />
            {labelled && (
              <text x={mx + 6} y={baseline}>
                {m.critical ? "⚠ " : ""}
                {m.label}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

/**
 * One year's stacked bar, growing up from zero or down from zero. Segments are
 * separated by a 2px gap; only the outer end is rounded.
 */
function StackedBar({
  y,
  left,
  width,
  direction,
  segments,
}: {
  y: ReturnType<typeof scaleLinear<number, number>>;
  left: number;
  width: number;
  direction: "up" | "down";
  segments: { key: string; color: string; value: number }[];
}) {
  const sign = direction === "up" ? 1 : -1;
  const visible = segments.filter((s) => Math.abs(y(sign * s.value) - y(0)) >= 0.5);
  let cum = 0;
  return (
    <>
      {visible.map((s, i) => {
        const from = cum;
        cum += s.value;
        const isEnd = i === visible.length - 1;
        if (direction === "up") {
          const top = y(cum);
          const h = y(from) - (i > 0 ? GAP : 0) - top;
          if (h <= 0.3) return null;
          return <path key={s.key} d={roundedRect(left, top, width, h, isEnd ? RADIUS : 0, "top")} style={{ fill: s.color }} />;
        }
        const top = y(-from) + GAP;
        const h = y(-cum) - top;
        if (h <= 0.3) return null;
        return <path key={s.key} d={roundedRect(left, top, width, h, isEnd ? RADIUS : 0, "bottom")} style={{ fill: s.color }} />;
      })}
    </>
  );
}

/** A bar with rounded corners on its data end only; the baseline end stays square. */
function roundedRect(x: number, y: number, w: number, h: number, r: number, end: "top" | "bottom") {
  const rr = Math.max(0, Math.min(r, w / 2, h));
  if (rr === 0) return `M${x},${y}h${w}v${h}h${-w}Z`;
  if (end === "top") {
    return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
  }
  return `M${x},${y}H${x + w}V${y + h - rr}Q${x + w},${y + h} ${x + w - rr},${y + h}H${x + rr}Q${x},${y + h} ${x},${y + h - rr}Z`;
}

function useWidth(ref: RefObject<HTMLDivElement | null>) {
  const [width, setWidth] = useState(900);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}
