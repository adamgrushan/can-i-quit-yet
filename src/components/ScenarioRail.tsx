// The scenario list, like Quicksilver's: add, duplicate, rename, reset and
// delete; a checkbox for whether each one is drawn; its headline result; and
// how it differs from Baseline, in plain words.

import { useState } from "react";
import type { Plan, Projection, YearRow } from "../engine/types";
import { compact } from "../format";
import type { DollarMode } from "../charts/ProjectionChart";
import type { Scenario } from "../scenarios/types";
import { describeChanges } from "../scenarios/describe";
import { baselineName, scenarioColor } from "../scenarios/storage";

interface Props {
  scenarios: Scenario[];
  selectedId: string;
  /** Baseline's plan: what every scenario's differences are measured against. */
  baseline: Plan;
  projections: Record<string, Projection>;
  /** False until Calculate is pressed: results stay hidden, like the main answer. */
  revealed: boolean;
  dollars: DollarMode;
  onSelect: (id: string) => void;
  onToggleActive: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onAdd: () => void;
  onDuplicate: (id: string) => void;
  onReset: (id: string) => void;
  onDelete: (id: string) => void;
}

const MAX_LINES = 6;

export function ScenarioRail(props: Props) {
  const { scenarios, selectedId, baseline, projections, revealed, dollars } = props;
  const [editingId, setEditingId] = useState<string | null>(null);
  // Delete asks in the row itself, not with a browser pop-up (some browsers,
  // like the one built into Claude, don't show pop-ups and answer "no").
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const baseName = baselineName(scenarios);

  return (
    <div className="scenarios">
      <div className="scenarios-head">
        <h2>Scenarios</h2>
        <button type="button" className="scenario-new" onClick={props.onAdd}>
          + New
        </button>
      </div>
      <ul className="scenario-list">
        {scenarios.map((s) => {
          const projection = projections[s.id];
          const changes = s.isBaseline ? [] : describeChanges(baseline, s.overrides);
          const selected = s.id === selectedId;
          return (
            <li
              key={s.id}
              className={`scenario${selected ? " selected" : ""}`}
              onClick={() => props.onSelect(s.id)}
              aria-current={selected ? "true" : undefined}
            >
              <div className="scenario-title">
                <input
                  type="checkbox"
                  checked={s.active}
                  onChange={() => props.onToggleActive(s.id)}
                  onClick={(e) => e.stopPropagation()}
                  aria-label={`Show ${s.name} on the chart`}
                  title="Show on chart"
                />
                <span className="scenario-dot" style={{ background: scenarioColor(s.colorIndex) }} />
                {editingId === s.id ? (
                  <input
                    className="scenario-name-input"
                    autoFocus
                    defaultValue={s.name}
                    aria-label="Scenario name"
                    onFocus={(e) => e.target.select()}
                    onClick={(e) => e.stopPropagation()}
                    onBlur={(e) => {
                      props.onRename(s.id, e.target.value.trim() || s.name);
                      setEditingId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") {
                        // Skip the blur handler, which would save.
                        e.currentTarget.value = s.name;
                        setEditingId(null);
                      }
                    }}
                  />
                ) : (
                  <span
                    className="scenario-name"
                    title="Double-click to rename"
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setEditingId(s.id);
                    }}
                  >
                    {s.name}
                  </span>
                )}
              </div>

              {projection && <Headline projection={projection} revealed={revealed} dollars={dollars} />}

              {!s.isBaseline && (
                <div className="scenario-changes">
                  {changes.length === 0 ? (
                    <p className="scenario-same">Same as {baseName}</p>
                  ) : (
                    <ul>
                      {changes.slice(0, MAX_LINES).map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                      {changes.length > MAX_LINES && (
                        <li className="scenario-more">+{changes.length - MAX_LINES} more</li>
                      )}
                    </ul>
                  )}
                </div>
              )}

              {deletingId === s.id ? (
                <div className="scenario-actions scenario-confirm" role="group" aria-label={`Delete ${s.name}?`}>
                  <span>Delete this scenario?</span>
                  <button
                    type="button"
                    className="link danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeletingId(null);
                      props.onDelete(s.id);
                    }}
                  >
                    Yes, delete
                  </button>
                  <button
                    type="button"
                    className="link"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeletingId(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="scenario-actions">
                  <button
                    type="button"
                    className="link"
                    onClick={(e) => {
                      e.stopPropagation();
                      // Select it too, as double-clicking the name does, so the
                      // editing note names the scenario being renamed.
                      props.onSelect(s.id);
                      setEditingId(s.id);
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className="link"
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onDuplicate(s.id);
                    }}
                  >
                    Duplicate
                  </button>
                  {!s.isBaseline && (
                    <>
                      <button
                        type="button"
                        className="link"
                        onClick={(e) => {
                          e.stopPropagation();
                          props.onReset(s.id);
                        }}
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        className="link danger"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeletingId(s.id);
                        }}
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Headline({
  projection,
  revealed,
  dollars,
}: {
  projection: Projection;
  revealed: boolean;
  dollars: DollarMode;
}) {
  const rows = projection.rows;
  if (rows.length === 0) return null;
  const last = rows[rows.length - 1];
  const adj = (r: YearRow, v: number) => (dollars === "today" ? v / r.inflationIndex : v);
  const lasts = projection.depletionYear === null;
  if (!revealed) {
    return (
      <div className="scenario-headline">
        <span className="scenario-answer pending">???</span>
        <span className="scenario-detail">Press Find out! for the answer</span>
      </div>
    );
  }
  return (
    <div className="scenario-headline">
      <span className={`scenario-answer ${lasts ? "yes" : "no"}`}>{lasts ? "Yes." : "No."}</span>
      <span className="scenario-detail">
        {lasts
          ? `Money lasts through ${last.year} · ${compact(adj(last, last.balances.investments))} left`
          : `Savings run out in ${projection.depletionYear}`}
      </span>
    </div>
  );
}
