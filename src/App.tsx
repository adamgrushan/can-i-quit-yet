import { useEffect, useMemo, useRef, useState } from "react";
import { project } from "./engine/project";
import { blankPlan, examplePlan } from "./engine/defaults";
import type { Plan } from "./engine/types";
import { downloadPlan, loadPlan, readPlanFile, savePlan } from "./storage";
import { Rail } from "./components/Rail";
import { Summary } from "./components/Summary";
import { DataTable } from "./components/DataTable";
import { ProjectionChart, type DollarMode, type TaxMode } from "./charts/ProjectionChart";

type View = "chart" | "table";

export default function App() {
  const [plan, setPlan] = useState<Plan>(loadPlan);
  const [dollars, setDollars] = useState<DollarMode>("today");
  const [taxMode, setTaxMode] = useState<TaxMode>("before");
  const [view, setView] = useState<View>("chart");
  // The answer stays "???" until Calculate is pressed; after that it updates live.
  // It starts hidden each time the app opens and whenever the plan is replaced.
  const [revealed, setRevealed] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => savePlan(plan), [plan]);
  const projection = useMemo(() => project(plan), [plan]);
  // The whole app answers one question. Yes means the money lasts the whole plan.
  const canQuit = projection.depletionYear === null;

  const replacePlan = (next: Plan, message: string) => {
    if (!window.confirm(message)) return;
    setPlan(next);
    setRevealed(false);
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <h1>Can I Quit Yet?</h1>
          {revealed ? (
            <span
              // A new key replays the pop-in when the answer flips.
              key={canQuit ? "yes" : "no"}
              className={`answer answer-revealed ${canQuit ? "answer-yes" : "answer-no"}`}
              role="status"
              aria-live="polite"
            >
              {canQuit ? "Yes." : "No."}
            </span>
          ) : (
            <>
              <span className="answer answer-pending" aria-label="Not calculated yet">
                ???
              </span>
              <button type="button" className="calculate" onClick={() => setRevealed(true)}>
                Calculate
              </button>
            </>
          )}
        </div>
        <div className="actions">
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
                setPlan(await readPlanFile(file));
                setRevealed(false);
              } catch {
                window.alert("That file isn't a saved plan.");
              }
            }}
          />
        </div>
      </header>

      <aside className="rail" aria-label="Your numbers">
        <Rail plan={plan} onChange={setPlan} />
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
