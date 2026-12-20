import { useEffect, useMemo, useRef, useState } from "react";
import { project } from "./engine/project";
import { blankPlan, examplePlan } from "./engine/defaults";
import type { Plan } from "./engine/types";
import { downloadPlan, loadPlan, readPlanFile, savePlan } from "./storage";
import { Rail } from "./components/Rail";
import { Summary } from "./components/Summary";
import { Header } from "./components/Header";
import { questionText, quitQuestion } from "./brand/question";
import { DataTable } from "./components/DataTable";
import { ProjectionChart, type DollarMode } from "./charts/ProjectionChart";
import { ComparisonChart } from "./charts/ComparisonChart";
import { ScenarioRail } from "./components/ScenarioRail";
import { Scorecard } from "./components/Scorecard";
import { Segmented } from "./components/Segmented";
import { MobileApp } from "./mobile/MobileApp";
import { useOverlay } from "./mobile/Sheet";
import { useIsPhone } from "./mobile/useIsPhone";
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
  // Questions and notices show in the header's button row, not as browser
  // pop-ups: some browsers (like the one built into Claude) don't show
  // pop-ups and answer "no".
  const [asking, setAsking] = useState<{ question: string; yes: string; next: Plan } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  // Scenarios mode: a list of scenarios on the far left, stored as changes to
  // the plan (which is Baseline), compared on one net worth chart.
  const [mode, setMode] = useState<Mode>("off");
  const [scn, setScn] = useState<ScenarioState>(() => loadScenarios(plan));
  // Phones get their own layout (see MobileApp); the desktop one is untouched.
  const isPhone = useIsPhone();
  // A phone has no Scenarios mode: it always shows and edits Baseline.
  const scenarioMode = mode === "on" && !isPhone;
  // On a phone the Save, Open, Example and Blank buttons live in a menu.
  const [menuOpen, openMenu, closeMenu] = useOverlay("menu");
  // An unanswered "Replace your numbers?" doesn't wait inside a closed menu.
  useEffect(() => {
    if (!menuOpen) setAsking(null);
  }, [menuOpen]);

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
  // The header asks about the retirement ages entered ("Can We Quit at 65 and
  // 73?"), and the tab's title asks the same.
  const question = useMemo(() => questionText(quitQuestion(activePlan)), [activePlan]);
  useEffect(() => {
    document.title = `${question}?`;
  }, [question]);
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

  const replacePlan = (next: Plan, question: string, yes: string) => {
    setNotice(null);
    setAsking({ next, question, yes });
  };

  const calculate = () => {
    // Nothing to answer until there's someone with years to plan for.
    if (projection.rows.length === 0) {
      setNotice("Fill in a birthday and “Plan to live to” first.");
      return;
    }
    setRevealed(true);
    setRuns((n) => n + 1);
  };

  const header = (
    <Header
      state={revealed ? (canQuit ? "yes" : "no") : "wait"}
      couple={activePlan.hasSpouse}
      question={question}
      run={runs}
      onCalculate={calculate}
      menu={isPhone ? { open: menuOpen, onOpen: openMenu, onClose: closeMenu } : undefined}
      actions={
        asking ? (
          <div className="confirm" role="group" aria-label={asking.question}>
            <span className="confirm-text">{asking.question}</span>
            <button
              type="button"
              className="confirm-yes"
              onClick={() => {
                editPlan(asking.next);
                setAsking(null);
                closeMenu();
              }}
            >
              {asking.yes}
            </button>
            <button type="button" autoFocus onClick={() => setAsking(null)}>
              Cancel
            </button>
          </div>
        ) : (
          <>
            {notice && (
              <span className="confirm-text" role="status">
                {notice}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                downloadPlan(plan);
                closeMenu();
              }}
            >
              Save to file
            </button>
            <button type="button" onClick={() => fileRef.current?.click()}>
              Open file
            </button>
            <button
              type="button"
              onClick={() =>
                replacePlan(examplePlan(), "Replace your numbers with the example plan?", "Yes, replace")
              }
            >
              Load example
            </button>
            <button
              type="button"
              onClick={() => replacePlan(blankPlan(), "Clear all your numbers and start blank?", "Yes, clear")}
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
                  closeMenu();
                } catch {
                  setNotice("That file isn't a saved plan.");
                }
              }}
            />
          </>
        )
      }
    />
  );

  if (isPhone) {
    return (
      <MobileApp
        header={header}
        question={question}
        notice={menuOpen ? null : notice}
        revealed={revealed}
        canQuit={canQuit}
        onCalculate={calculate}
        plan={activePlan}
        projection={projection}
        onChange={editActive}
        dollars={dollars}
        onDollars={setDollars}
        view={view}
        onView={setView}
      />
    );
  }

  return (
    <div className={`app${scenarioMode ? " with-scenarios" : ""}`}>
      {header}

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

        <p className="notes">Not financial advice. Just math.</p>
      </main>
    </div>
  );
}
