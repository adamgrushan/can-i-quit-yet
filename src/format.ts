const full = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export function money(v: number): string {
  return full.format(Math.round(v));
}

/**
 * $1.2M / $850K / $900 — for axes, tiles and tight labels. A value that rounds
 * up to 1,000 of one unit shows in the next: $999,700 is $1M, not $1000K.
 */
export function compact(v: number): string {
  const sign = v <= -0.5 ? "−" : "";
  const a = Math.abs(v);
  if (a >= 999_500_000) return `${sign}$${trim(a / 1e9)}B`;
  if (a >= 999_500) return `${sign}$${trim(a / 1e6)}M`;
  if (a >= 1e4) return `${sign}$${Math.round(a / 1e3)}K`;
  if (a >= 999.5) return `${sign}$${trim(a / 1e3)}K`;
  return `${sign}$${Math.round(a)}`;
}

function trim(v: number): string {
  return v >= 100 ? Math.round(v).toString() : v.toFixed(1).replace(/\.0$/, "");
}

/** Parses "$1,234.5" or "1234" into a number; empty becomes 0. */
export function parseNumber(text: string): number {
  const cleaned = text.replace(/[^0-9.\-]/g, "");
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}
