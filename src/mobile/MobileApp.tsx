// The phone layout, built on its own (the desktop page is not reflowed into
// it). Modelled on Wealthfront's mobile planner:
//
//  - The answer comes first: headline numbers, then one chart at a time,
//    edge to edge, with a year you drag and its numbers under the chart.
//  - Your numbers are a short list of rows. Tapping one opens its fields
//    full-screen, with the result pinned on top so every change shows.
//  - Each number has one place to change it: its row in "Your numbers".
//  - Scenarios are left to the desktop page: a phone shows one plan.
//  - Calculate follows you: once the header scrolls away it waits in a bar
//    at the bottom, and pressing it there brings the cartoon back into view.

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Plan, Projection, YearRow } from "../engine/types";
import { compact } from "../format";
import type { DollarMode, Panel } from "../charts/ProjectionChart";
import { DataTable } from "../components/DataTable";
import { PhonePartsContext, type PhoneParts } from "../components/fields";
import { Rail } from "../components/Rail";
import { Segmented } from "../components/Segmented";
import { Summary } from "../components/Summary";
import { MobileChart } from "./MobileChart";
import { Sheet, SheetSettled, useOverlay } from "./Sheet";

type View = "chart" | "table";

interface Props {
  /** The header, built by App (the same component the desktop uses). */
  header: ReactNode;
  /** The header's question, without its "?": "Can We Quit at 65 and 73". */
  question: string;
  /** A short message to show for a few seconds (the Menu shows its own while open). */
  notice: string | null;
  revealed: boolean;
  canQuit: boolean;
  onCalculate: () => void;
  plan: Plan;
  projection: Projection;
  onChange: (plan: Plan) => void;
  dollars: DollarMode;
  onDollars: (d: DollarMode) => void;
  view: View;
  onView: (v: View) => void;
}

type Tab = Panel | "table";

export function MobileApp(props: Props) {
  const { plan, projection, dollars, view, revealed, canQuit } = props;
  const [panel, setPanel] = useState<Panel>("worth");
  const tab: Tab = view === "table" ? "table" : panel;

  // Calculate waits in the bottom bar whenever the header's own is out of sight.
  const headRef = useRef<HTMLDivElement>(null);
  const [headInView, setHeadInView] = useState(true);
  useEffect(() => {
    const el = headRef.current;
    if (!el) return;
    const watcher = new IntersectionObserver(([entry]) => setHeadInView(entry.isIntersecting), {
      threshold: 0.4,
    });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);

  const rows = projection.rows;
  const last = rows[rows.length - 1];
  const verdict = canQuit
    ? last
      ? `Money lasts through ${last.year}`
      : ""
    : `Savings run out in ${projection.depletionYear}`;

  const peek = <Peek projection={projection} dollars={dollars} />;

  return (
    <div className="m-app">
      <div ref={headRef}>{props.header}</div>

      <main className="m-main">
        <Summary plan={plan} projection={projection} dollars={dollars} revealed={revealed} />

        <section className="m-card m-chart-card" aria-label="Charts">
          <Segmented<Tab>
            label="Show"
            value={tab}
            onChange={(next) => {
              if (next === "table") return props.onView("table");
              setPanel(next);
              props.onView("chart");
            }}
            options={[
              { value: "worth", label: "Net worth" },
              { value: "income", label: "Income" },
              { value: "flow", label: "In & out" },
              { value: "table", label: "Table" },
            ]}
          />

          {view === "chart" ? (
            <MobileChart plan={plan} projection={projection} dollars={dollars} panel={panel} />
          ) : (
            <DataTable plan={plan} projection={projection} dollars={dollars} />
          )}

          <div className="m-dollars">
            <Segmented
              label="Dollars"
              value={dollars}
              onChange={props.onDollars}
              options={[
                { value: "future", label: "Not inflation adjusted" },
                { value: "today", label: "Inflation adjusted" },
              ]}
            />
          </div>
        </section>

        <section className="m-card m-numbers" aria-label="Your numbers">
          <div className="m-card-head">
            <h2>Your numbers</h2>
          </div>
          <PeekContext.Provider value={peek}>
            <PhonePartsContext.Provider value={PHONE_PARTS}>
              <Rail plan={plan} onChange={props.onChange} />
            </PhonePartsContext.Provider>
          </PeekContext.Provider>
        </section>

        <p className="notes">Not financial advice. Just math.</p>
      </main>

      {props.notice && (
        <p className="m-notice" role="status">
          {props.notice}
        </p>
      )}

      <div className={`m-bar${headInView ? "" : " show"}`} inert={headInView}>
        {revealed ? (
          <p className={`m-bar-answer ${canQuit ? "yes" : "no"}`}>
            <strong>{canQuit ? "YES!" : "NOT YET."}</strong>
            <span>{verdict}</span>
          </p>
        ) : (
          <>
            <p className="m-bar-ask">{props.question}?</p>
            <button
              type="button"
              className="calculate"
              onClick={() => {
                // Jump to the top first, so the cartoon plays in view.
                window.scrollTo(0, 0);
                props.onCalculate();
              }}
            >
              Calculate
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ---- A section: a row that opens its fields full-screen ---------------------

/** The live result shown on top of every open section. */
const PeekContext = createContext<ReactNode>(null);

function PhoneSection({ title, summary, children }: { title: string; summary?: string; children: ReactNode }) {
  const [open, show, hide] = useOverlay(`section:${title}`);
  const peek = useContext(PeekContext);
  return (
    <>
      <button type="button" className="m-row" aria-haspopup="dialog" onClick={show}>
        <span className="m-row-title">{title}</span>
        {summary && <span className="m-row-value">{summary}</span>}
        <span className="m-chevron" aria-hidden>
          ›
        </span>
      </button>
      {open && (
        <Sheet title={title} onClose={hide} peek={peek}>
          <div className="section-body">{children}</div>
        </Sheet>
      )}
    </>
  );
}

/**
 * One account, loan and so on: its name and amount, opening to its fields.
 * Cards already there when the section opens start closed, so a long list
 * reads as a list; one just added starts open, ready to fill in.
 */
function PhoneItemCard({
  title,
  summary,
  onRemove,
  children,
}: {
  title: string;
  summary?: string;
  onRemove: () => void;
  children: ReactNode;
}) {
  const settled = useContext(SheetSettled);
  const [open, setOpen] = useState(() => settled.current);
  return (
    <div className={`item-card m-item${open ? " open" : ""}`}>
      <button type="button" className="m-item-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="item-title">{title || "Untitled"}</span>
        {summary && <span className="m-row-value">{summary}</span>}
        <span className="m-chevron" aria-hidden>
          ›
        </span>
      </button>
      {open && (
        <div className="item-grid">
          {children}
          <button type="button" className="m-remove" onClick={onRemove}>
            Remove {title || "this"}
          </button>
        </div>
      )}
    </div>
  );
}

const PHONE_PARTS: PhoneParts = { Section: PhoneSection, ItemCard: PhoneItemCard };

// ---- The result, small ------------------------------------------------------

/**
 * Net worth at retirement and at the end, with the whole net worth line
 * between them. It stays on top of an open section, and moves as you type.
 */
function Peek({ projection, dollars }: { projection: Projection; dollars: DollarMode }) {
  const rows = projection.rows;
  if (rows.length === 0) return null;
  const adj = (r: YearRow, v: number) => (dollars === "today" ? v / r.inflationIndex : v);
  const last = rows[rows.length - 1];
  const retireRow = rows.find((r) => r.householdRetired) ?? rows[0];
  const values = rows.map((r) => adj(r, r.balances.netWorth));
  const top = Math.max(1, ...values);
  const bottom = Math.min(0, ...values);
  const W = 100;
  const H = 36;
  const px = (i: number) => (rows.length > 1 ? (i / (rows.length - 1)) * W : 0);
  const py = (v: number) => H - 2 - ((v - bottom) / (top - bottom)) * (H - 4);
  const points = values.map((v, i) => `${px(i).toFixed(2)},${py(v).toFixed(2)}`).join(" L");
  const mark = (year: number | null) => {
    const i = rows.findIndex((r) => r.year === year);
    return i > 0 ? px(i) : null;
  };
  const retireX = mark(retireRow.year);
  const outX = mark(projection.depletionYear);
  return (
    <div className="peek">
      <div className="peek-row">
        <p className="peek-stat">
          <span>At retirement</span>
          <strong>{compact(adj(retireRow, retireRow.balances.netWorth))}</strong>
        </p>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Net worth over the plan">
          <path d={`M${points} L${W},${py(0)} L0,${py(0)} Z`} className="peek-area" />
          <path d={`M0,${py(0)} H${W}`} className="peek-zero" />
          {retireX !== null && <path d={`M${retireX},0 V${H}`} className="peek-mark" />}
          {outX !== null && <path d={`M${outX},0 V${H}`} className="peek-mark critical" />}
          <path d={`M${points}`} className="peek-line" />
        </svg>
        <p className="peek-stat end">
          <span>At the end</span>
          <strong>{compact(adj(last, last.balances.netWorth))}</strong>
        </p>
      </div>
    </div>
  );
}
