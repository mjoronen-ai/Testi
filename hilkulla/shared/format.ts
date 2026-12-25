/** Number formatting for Finnish. Hand-written so that server, phone and tests agree exactly. */
import type { Metric } from "./data.ts";
import { fi } from "./i18n/fi.ts";

const NBSP = "\u00a0";
const MINUS = "\u2212";

function group(intDigits: string): string {
  return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

export function formatNumber(value: number, decimals = 0): string {
  const fixed = Math.abs(value).toFixed(decimals);
  const [int = "0", frac = ""] = fixed.split(".");
  const trimmed = frac.replace(/0+$/, "");
  const sign = value < 0 && Number(fixed) !== 0 ? MINUS : "";
  return sign + group(int) + (trimmed ? `,${trimmed}` : "");
}

type FormatSpec = Pick<Metric, "format" | "unit" | "unitSingular">;

function withUnit(text: string, unit: string): string {
  return unit ? `${text}${NBSP}${unit}` : text;
}

/** The bar: round numbers in words, "10 miljoonaa ihmistä". */
export function formatThreshold(value: number, metric: FormatSpec): string {
  if (metric.format === "year") return String(value);
  const big = (n: number, one: string, many: string) =>
    n === 1 ? one : `${formatNumber(n, 2)}${NBSP}${many}`;
  if (value >= 1e9) return withUnit(big(value / 1e9, fi.format.billion, fi.format.billions), metric.unit);
  if (value >= 1e6) return withUnit(big(value / 1e6, fi.format.million, fi.format.millions), metric.unit);
  return withUnit(formatNumber(value, 2), value === 1 ? (metric.unitSingular ?? metric.unit) : metric.unit);
}

/** An actual value, as precise as the source allows. */
export function formatValue(value: number, metric: FormatSpec): string {
  switch (metric.format) {
    case "year":
      return String(value);
    case "approx": {
      // Three decimals, so that 1,004 billion does not look like exactly one.
      if (value >= 1e9) return withUnit(`${formatNumber(value / 1e9, 3)}${NBSP}${fi.format.billionShort}`, metric.unit);
      if (value >= 1e6) {
        return withUnit(`${formatNumber(value / 1e6, value >= 1e8 ? 0 : 1)}${NBSP}${fi.format.millionShort}`, metric.unit);
      }
      return withUnit(formatNumber(Number(value.toPrecision(2))), metric.unit);
    }
    case "decimal":
      return withUnit(formatNumber(value, 1), metric.unit);
    case "integer":
      return withUnit(
        formatNumber(value, Math.abs(value) < 10 ? 2 : 0),
        value === 1 ? (metric.unitSingular ?? metric.unit) : metric.unit,
      );
  }
}

/** Distance from the bar with an explicit sign: "+7 114 km²". */
export function formatDifference(value: number, threshold: number, metric: FormatSpec): string {
  const diff = value - threshold;
  if (diff === 0) return fi.format.exact;
  const unit = metric.format === "year" ? fi.format.year : metric.unit;
  const spec = {
    format: metric.format === "year" ? ("integer" as const) : metric.format,
    unit,
    unitSingular: metric.unitSingular,
  };
  return (diff > 0 ? "+" : MINUS) + formatValue(Math.abs(diff), spec);
}
