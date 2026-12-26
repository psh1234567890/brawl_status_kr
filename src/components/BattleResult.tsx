import { numberLocales, type Locale } from "../i18n/config";
import StatSymbol from "./StatSymbol";

const resultColors = {
  victory: "text-emerald-700",
  defeat: "text-rose-700",
  draw: "text-slate-600",
};

export function BattleOutcome({ outcome, label, rank }: {
  outcome: keyof typeof resultColors; label: string; rank?: number;
}) {
  return <span className={resultColors[outcome]}>{label}{rank
    ? <span className="ms-1 text-sm">#{rank}</span>
    : null}</span>;
}

export function TrophyDelta({ value, locale, label }: { value: number; locale: Locale; label: string }) {
  const display = new Intl.NumberFormat(numberLocales[locale], { signDisplay: "exceptZero" }).format(value);
  const color = value > 0 ? resultColors.victory : value < 0 ? resultColors.defeat : resultColors.draw;
  return <span className={"inline-flex items-center gap-1 tabular-nums " + color}>
    <StatSymbol kind="trophy" size={14} /> {display} {label}
  </span>;
}
