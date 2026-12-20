import {
  createContext,
  useContext,
  useId,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import { parseNumber } from "../format";

/**
 * The phone layout swaps how sections and item cards are drawn: a section is
 * a row that opens its fields full-screen, and an item card folds down to its
 * name and amount. With no provider (desktop) both draw as they always have.
 */
export interface PhoneParts {
  Section: ComponentType<{ title: string; summary: string; children: ReactNode }>;
  ItemCard: ComponentType<{ title: string; summary: string; onRemove: () => void; children: ReactNode }>;
}

export const PhonePartsContext = createContext<PhoneParts | null>(null);

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (v: number) => void;
  kind?: "money" | "percent" | "year";
  /** Adds a slider under the field for quick what-ifs. */
  slider?: { min: number; max: number; step: number };
  hint?: ReactNode;
  min?: number;
  max?: number;
  /** Show 0 as an empty box (for ages and years, where 0 means "not entered"). */
  blankZero?: boolean;
}

const groupFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function display(value: number, kind: NumberFieldProps["kind"], blankZero: boolean) {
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
  kind,
  slider,
  hint,
  min,
  max,
  blankZero = false,
}: NumberFieldProps) {
  const id = useId();
  // What's typed, while the box has focus; otherwise the value, formatted.
  const [draft, setDraft] = useState<string | null>(null);

  const clamp = (v: number) => {
    let out = v;
    if (min !== undefined) out = Math.max(min, out);
    if (max !== undefined) out = Math.min(max, out);
    return out;
  };

  const prefix = kind === "money" ? "$" : null;
  const suffix = kind === "percent" ? "%" : null;
  const sliderMax = slider ? Math.max(slider.max, value) : 0;
  // How full the slider is, for the phone's own track (desktop ignores it).
  const fill = slider ? ((value - slider.min) / (sliderMax - slider.min)) * 100 : 0;

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        {prefix && <span className="affix">{prefix}</span>}
        <input
          id={id}
          type="text"
          inputMode="decimal"
          enterKeyHint="done"
          value={draft ?? display(value, kind, blankZero)}
          onFocus={(e) => {
            setDraft(blankZero && value === 0 ? "" : String(value));
            requestAnimationFrame(() => e.target.select());
          }}
          onBlur={() => setDraft(null)}
          onChange={(e) => {
            setDraft(e.target.value);
            // An emptied box means "not entered" (0), not the field's minimum.
            onChange(blankZero && e.target.value === "" ? 0 : clamp(parseNumber(e.target.value)));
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
          style={{ "--fill": `${Math.max(0, fill)}%` } as CSSProperties}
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
  // What the box holds while it has focus. Typing a year reports 0001, 0019,
  // 0199, 1995 in turn; showing the saved date instead would put the old year
  // back after each digit and restart the typing, so the box keeps its own.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        <input
          id={id}
          type="date"
          // A birth year of 0 means not entered yet: an empty date box.
          value={draft ?? (year > 0 ? `${pad(year, 4)}-${pad(month)}-${pad(day)}` : "")}
          onBlur={() => setDraft(null)}
          onChange={(e) => {
            setDraft(e.target.value);
            const [y, m, d] = e.target.value.split("-").map(Number);
            // Save only a whole year, not one still being typed.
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
        <input id={id} type="text" enterKeyHint="done" value={value} onChange={(e) => onChange(e.target.value)} />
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
  summary: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const phone = useContext(PhonePartsContext);
  if (phone) {
    return (
      <phone.Section title={title} summary={summary}>
        {children}
      </phone.Section>
    );
  }
  return (
    <details className="section" open={defaultOpen}>
      <summary>
        <span className="section-title">{title}</span>
        <span className="section-summary">{summary}</span>
      </summary>
      <div className="section-body">{children}</div>
    </details>
  );
}

/** A removable card inside a list section (one account, loan, etc.). */
export function ItemCard({
  title,
  summary,
  onRemove,
  children,
}: {
  title: string;
  /** The item's headline amount. Only the phone layout shows it. */
  summary: string;
  onRemove: () => void;
  children: ReactNode;
}) {
  const phone = useContext(PhonePartsContext);
  if (phone) {
    return (
      <phone.ItemCard title={title} summary={summary} onRemove={onRemove}>
        {children}
      </phone.ItemCard>
    );
  }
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
