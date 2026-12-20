import { useEffect, useId, useState, type ReactNode } from "react";
import { parseNumber } from "../format";

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (v: number) => void;
  kind?: "money" | "percent" | "age" | "year" | "plain";
  /** Adds a slider under the field for quick what-ifs. */
  slider?: { min: number; max: number; step: number };
  hint?: ReactNode;
  min?: number;
  max?: number;
  /** Show 0 as an empty box (for ages and years, where 0 means "not entered"). */
  blankZero?: boolean;
}

const groupFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function display(value: number, kind: NumberFieldProps["kind"], blankZero = false) {
  if (blankZero && value === 0) return "";
  if (kind === "year") return String(value);
  return groupFormat.format(value);
}

/**
 * A number input that formats on blur and updates the plan on every
 * keystroke, so the chart reacts immediately.
 */
export function NumberField({
  label,
  value,
  onChange,
  kind = "plain",
  slider,
  hint,
  min,
  max,
  blankZero = false,
}: NumberFieldProps) {
  const id = useId();
  const [text, setText] = useState(display(value, kind, blankZero));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(display(value, kind, blankZero));
  }, [value, kind, focused, blankZero]);

  const clamp = (v: number) => {
    let out = v;
    if (min !== undefined) out = Math.max(min, out);
    if (max !== undefined) out = Math.min(max, out);
    return out;
  };

  const prefix = kind === "money" ? "$" : null;
  const suffix = kind === "percent" ? "%" : null;
  const sliderMax = slider ? Math.max(slider.max, value) : 0;

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        {prefix && <span className="affix">{prefix}</span>}
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={text}
          onFocus={(e) => {
            setFocused(true);
            setText(blankZero && value === 0 ? "" : String(value));
            requestAnimationFrame(() => e.target.select());
          }}
          onBlur={() => {
            setFocused(false);
            setText(display(value, kind, blankZero));
          }}
          onChange={(e) => {
            setText(e.target.value);
            onChange(clamp(parseNumber(e.target.value)));
          }}
        />
        {suffix && <span className="affix">{suffix}</span>}
      </div>
      {slider && (
        <input
          className="slider"
          type="range"
          aria-label={`${label} slider`}
          min={slider.min}
          max={sliderMax}
          step={slider.step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      )}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

/** A calendar date picker for a birthday; reports year, month and day. */
export function DateField({
  label,
  year,
  month,
  day,
  onChange,
  hint,
}: {
  label: string;
  year: number;
  month: number;
  day: number;
  onChange: (v: { year: number; month: number; day: number }) => void;
  hint?: ReactNode;
}) {
  const id = useId();
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  const thisYear = new Date().getFullYear();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        <input
          id={id}
          type="date"
          // A birth year of 0 means not entered yet: an empty date box.
          value={year > 0 ? `${pad(year, 4)}-${pad(month)}-${pad(day)}` : ""}
          onChange={(e) => {
            const [y, m, d] = e.target.value.split("-").map(Number);
            // Ignore half-typed years (the picker reports 0019 while typing 1970).
            if (y >= 1900 && y <= thisYear && m && d) onChange({ year: y, month: m, day: d });
          }}
        />
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export function TextField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        <input id={id} type="text" value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
    </div>
  );
}

export function SelectField<T extends string>({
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
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function CheckField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Section({
  title,
  summary,
  defaultOpen = false,
  children,
}: {
  title: string;
  summary?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="section" open={defaultOpen}>
      <summary>
        <span className="section-title">{title}</span>
        {summary && <span className="section-summary">{summary}</span>}
      </summary>
      <div className="section-body">{children}</div>
    </details>
  );
}

/** A removable card inside a list section (one account, loan, etc.). */
export function ItemCard({
  title,
  onRemove,
  children,
}: {
  title: string;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <div className="item-card">
      <div className="item-head">
        <span className="item-title">{title || "Untitled"}</span>
        <button type="button" className="link danger" onClick={onRemove}>
          Remove
        </button>
      </div>
      <div className="item-grid">{children}</div>
    </div>
  );
}
