import { useEffect, useMemo, useRef, useState } from "react";
import { project } from "./engine/project";
import { blankPlan, examplePlan } from "./engine/defaults";
import type { Plan } from "./engine/types";
import { downloadPlan, loadPlan, readPlanFile, savePlan } from "./storage";
import { Rail } from "./components/Rail";
import { Summary } from "./components/Summary";
import { Header } from "./components/Header";
import { DataTable } from "./components/DataTable";
import { ProjectionChart, type DollarMode } from "./charts/ProjectionChart";
import { ComparisonChart } from "./charts/ComparisonChart";
import { ScenarioRail } from "./components/ScenarioRail";
import { Scorecard } from "./components/Scorecard";
import { applyOverrides, diffPlan } from "./scenarios/overrides";
import { BASELINE_ID, baselineName, loadScenarios, newScenario, saveScenarios } from "./scenarios/storage";
import type { ScenarioState } from "./scenarios/types";

type View = "chart" | "table";
type Mode = "off" | "on";

export default function App() {
  const [plan, setPlan] = useState<Plan>(loadPlan);
  // "Not inflation adjusted" (future dollars: the amounts as they'll actually
  // be) is the default; "Inflation adjusted" (today's dollars) is one click
  // away for comparing against prices now.
  const [dollars, setDollars] = useState<DollarMode>("future");
  const [view, setView] = useState<View>("chart");
  // The answer stays hidden until Calculate is pressed. Any change to the plan
  // hides it again (back to the waiting room); the charts still update live.
  const [revealed, setRevealed] = useState(false);
  // Counts Calculate presses, so the answer's cartoon replays each time.
  const [runs, setRuns] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  // Scenarios mode: a list of scenarios on the far left, stored as changes to
  // the plan (which is Baseline), compared on one spendable-savings chart.
  const [mode, setMode] = useState<Mode>("off");
  const [scn, setScn] = useState<ScenarioState>(() => loadScenarios(plan));
  const scenarioMode = mode === "on";

  useEffect(() => savePlan(plan), [plan]);
  useEffect(() => saveScenarios(scn), [scn]);

  // Every scenario's full plan: Baseline with its changes applied.
  const plans = useMemo(
    () =>
      Object.fromEntries(
        scn.scenarios.map((s) => [s.id, s.isBaseline ? plan : applyOverrides(plan, s.overrides)]),
      ),
    [plan, scn.scenarios],
  );
  // Outside Scenarios mode only Baseline is projected.
  const projections = useMemo(
    () =>
      Object.fromEntries(
        scn.scenarios
          .filter((s) => scenarioMode || s.isBaseline)
          .map((s) => [s.id, project(plans[s.id])]),
      ),
    [plans, scn.scenarios, scenarioMode],
  );
  const baselineId = scn.scenarios.find((s) => s.isBaseline)?.id ?? BASELINE_ID;
  // Baseline can be renamed, so text that names it uses its current name.
  const baseName = baselineName(scn.scenarios);
  // The scenario on screen: the selected one in Scenarios mode, else Baseline.
  const activeId = scenarioMode && plans[scn.selectedId] ? scn.selectedId : baselineId;
  const activePlan = plans[activeId];
  const projection = projections[activeId];
  const activeScenario = scn.scenarios.find((s) => s.id === activeId)!;
  // The whole app answers one question. Yes means the money lasts the whole plan.
  const canQuit = projection.depletionYear === null;

  /** Replaces Baseline outright (Load example, Start blank, Open file). */
  const editPlan = (next: Plan) => {
    setPlan(next);
    setRevealed(false);
  };

  /**
   * Edits from the input rail: to Baseline itself, or saved as the selected
   * scenario's changes. Like any change, it goes back to the waiting room.
   */
  const editActive = (next: Plan) => {
    setRevealed(false);
    if (activeScenario.isBaseline) {
      setPlan(next);
      return;
    }
    const overrides = diffPlan(plan, next);
    setScn((prev) => ({
      ...prev,
      scenarios: prev.scenarios.map((s) => (s.id === activeId ? { ...s, overrides } : s)),
    }));
  };

  const updateScenarios = (fn: (prev: ScenarioState) => ScenarioState) => setScn(fn);
  const addScenario = (name: string, overrides = {}) =>
    updateScenarios((prev) => {
      const s = newScenario(prev.scenarios, name, overrides);
      return { ...prev, scenarios: [...prev.scenarios, s], selectedId: s.id };
    });

  const replacePlan = (next: Plan, message: string) => {
    if (!window.confirm(message)) return;
    editPlan(next);
  };

  return (
    <div className={`app${scenarioMode ? " with-scenarios" : ""}`}>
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

      {scenarioMode && (
        <aside className="scenario-rail" aria-label="Scenarios">
          <ScenarioRail
            scenarios={scn.scenarios}
            selectedId={activeId}
            baseline={plan}
            projections={projections}
            revealed={revealed}
            dollars={dollars}
            onSelect={(id) => updateScenarios((prev) => ({ ...prev, selectedId: id }))}
            onToggleActive={(id) =>
              updateScenarios((prev) => ({
                ...prev,
                scenarios: prev.scenarios.map((s) => (s.id === id ? { ...s, active: !s.active } : s)),
              }))
            }
            onRename={(id, name) =>
              updateScenarios((prev) => ({
                ...prev,
                scenarios: prev.scenarios.map((s) => (s.id === id ? { ...s, name } : s)),
              }))
            }
            onAdd={() => addScenario(`Scenario ${scn.scenarios.length}`)}
            onDuplicate={(id) => {
              const source = scn.scenarios.find((s) => s.id === id);
              if (source) addScenario(`${source.name} copy`, source.overrides);
            }}
            onReset={(id) =>
              updateScenarios((prev) => ({
                ...prev,
                scenarios: prev.scenarios.map((s) => (s.id === id ? { ...s, overrides: {} } : s)),
              }))
            }
            onDelete={(id) => {
              const target = scn.scenarios.find((s) => s.id === id);
              if (!target || target.isBaseline) return;
              if (!window.confirm(`Delete the scenario "${target.name}"?`)) return;
              updateScenarios((prev) => ({
                ...prev,
                scenarios: prev.scenarios.filter((s) => s.id !== id),
                selectedId: prev.selectedId === id ? baselineId : prev.selectedId,
              }));
            }}
          />
        </aside>
      )}

      <aside className="rail" aria-label="Your numbers">
        {scenarioMode && (
          <p className="editing-note">
            {activeScenario.isBaseline ? (
              <>
                Editing <strong>{baseName}</strong>. Every scenario follows these numbers except
                what it changes.
              </>
            ) : (
              <>
                Editing <strong>{activeScenario.name}</strong>. Changes are saved as differences
                from {baseName}.
              </>
            )}
          </p>
        )}
        <Rail plan={activePlan} onChange={editActive} />
      </aside>

      <main className="main">
        <div className="controls" role="toolbar" aria-label="Chart options">
          <Segmented
            label="Dollars"
            value={dollars}
            onChange={setDollars}
            options={[
              { value: "future", label: "Not inflation adjusted" },
              { value: "today", label: "Inflation adjusted" },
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
          <Segmented
            label="Scenarios"
            value={mode}
            onChange={setMode}
            options={[
              { value: "off", label: "No scenarios" },
              { value: "on", label: "Scenarios" },
            ]}
          />
        </div>

        <Summary plan={activePlan} projection={projection} dollars={dollars} revealed={revealed} />

        <section className="card">
          {scenarioMode ? (
            view === "chart" ? (
              <ComparisonChart
                scenarios={scn.scenarios
                  .filter((s) => s.active && projections[s.id])
                  .map((s) => ({ id: s.id, name: s.name, colorIndex: s.colorIndex, projection: projections[s.id] }))}
                selectedId={activeId}
                baseline={plan}
                dollars={dollars}
              />
            ) : (
              <Scorecard
                scenarios={scn.scenarios}
                projections={projections}
                dollars={dollars}
                revealed={revealed}
              />
            )
          ) : view === "chart" ? (
            <ProjectionChart plan={activePlan} projection={projection} dollars={dollars} />
          ) : (
            <DataTable plan={activePlan} projection={projection} dollars={dollars} />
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
