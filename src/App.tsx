import { useEffect, useMemo, useRef, useState } from "react";
import { project } from "./engine/project";
import { blankPlan, examplePlan } from "./engine/defaults";
import type { Plan } from "./engine/types";
import { downloadPlan, loadPlan, readPlanFile, savePlan } from "./storage";
import { Rail } from "./components/Rail";
import { Summary } from "./components/Summary";
import { Header } from "./components/Header";
import { DataTable } from "./components/DataTable";
import { ProjectionChart, type DollarMode, type TaxMode } from "./charts/ProjectionChart";

type View = "chart" | "table";

export default function App() {
  const [plan, setPlan] = useState<Plan>(loadPlan);
  const [dollars, setDollars] = useState<DollarMode>("today");
  const [taxMode, setTaxMode] = useState<TaxMode>("before");
  const [view, setView] = useState<View>("chart");
  // The answer stays hidden until Calculate is pressed. Any change to the plan
  // hides it again (back to the waiting room); the charts still update live.
  const [revealed, setRevealed] = useState(false);
  // Counts Calculate presses, so the answer's cartoon replays each time.
  const [runs, setRuns] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => savePlan(plan), [plan]);
  const projection = useMemo(() => project(plan), [plan]);
  // The whole app answers one question. Yes means the money lasts the whole plan.
  const canQuit = projection.depletionYear === null;

  const editPlan = (next: Plan) => {
    setPlan(next);
    setRevealed(false);
  };

  const replacePlan = (next: Plan, message: string) => {
    if (!window.confirm(message)) return;
    editPlan(next);
  };

  return (
    <div className="app">
      <Header
        state={revealed ? (canQuit ? "yes" : "no") : "wait"}
        run={runs}
        onCalculate={() => {
          setRevealed(true);
          setRuns((n) => n + 1);
        }}
        actions={
          <>
            <button type="button" onClick={() => downloadPlan(plan)}>
              Save to file
            </button>
            <button type="button" onClick={() => fileRef.current?.click()}>
              Open file
            </button>
            <button
              type="button"
              onClick={() => replacePlan(examplePlan(), "Replace your numbers with the example plan?")}
            >
              Load example
            </button>
            <button
              type="button"
              onClick={() => replacePlan(blankPlan(), "Clear all your numbers and start blank?")}
            >
              Start blank
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try {
                  editPlan(await readPlanFile(file));
                } catch {
                  window.alert("That file isn't a saved plan.");
                }
              }}
            />
          </>
        }
      />

      <aside className="rail" aria-label="Your numbers">
        <Rail plan={plan} onChange={editPlan} />
      </aside>

      <main className="main">
        <div className="controls" role="toolbar" aria-label="Chart options">
          <Segmented
            label="Dollars"
            value={dollars}
            onChange={setDollars}
            options={[
              { value: "today", label: "Today's dollars" },
              { value: "future", label: "Future dollars" },
            ]}
          />
          <Segmented
            label="Income"
            value={taxMode}
            onChange={setTaxMode}
            options={[
              { value: "before", label: "Before tax" },
              { value: "after", label: "After tax" },
            ]}
          />
          <Segmented
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: "chart", label: "Chart" },
              { value: "table", label: "Table" },
            ]}
          />
        </div>

        <Summary plan={plan} projection={projection} dollars={dollars} revealed={revealed} />

        <section className="card">
          {view === "chart" ? (
            <ProjectionChart plan={plan} projection={projection} dollars={dollars} taxMode={taxMode} />
          ) : (
            <DataTable plan={plan} projection={projection} dollars={dollars} taxMode={taxMode} />
          )}
        </section>

        <p className="notes">Your numbers stay on this computer. Not financial advice. Just math.</p>
      </main>
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={value === o.value ? "on" : undefined}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
