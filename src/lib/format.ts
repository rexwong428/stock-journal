const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const usdWhole = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatUsd(value: number | null | undefined, opts?: { whole?: boolean }): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return (opts?.whole ? usdWhole : usd).format(value);
}

export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

export function formatR(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}R`;
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  return value.slice(0, 10);
}

/** Calendar days between two YYYY-MM-DD dates (min 1 for same-day round
 *  trips; a negative span from corrupt data stays visible as negative). */
export function daysBetween(entry: string, exit: string | null | undefined): number | null {
  if (!exit) return null;
  const ms = new Date(exit.slice(0, 10)).getTime() - new Date(entry.slice(0, 10)).getTime();
  if (Number.isNaN(ms)) return null;
  const days = Math.round(ms / 86_400_000);
  return days < 0 ? days : Math.max(1, days);
}
