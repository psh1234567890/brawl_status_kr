import { useState } from "react";
import { createRoot } from "react-dom/client";
import CommunityGrowth, { type CommunityGrowthProps } from "../../src/components/community/CommunityGrowth";
import { isLocale } from "../../src/i18n/config";
import type { GrowthPeriod, GrowthReport, GrowthStats } from "../../src/utils/communityGrowth";
import "../../src/components/theme.css";

const params = new URLSearchParams(location.search);
const requested = params.get("locale");
const locale = requested && isLocale(requested) ? requested : "en";
document.documentElement.lang = locale;
document.documentElement.dataset.theme = params.get("theme") === "dark" ? "dark" : "light";

const blank: GrowthStats = { games: 0, wins: 0, defeats: 0, draws: 0, unknown: 0, winRate: null, trophyChange: null, missingTrophies: 0 };
const losses = { ...blank, games: 5, wins: 2, defeats: 2, draws: 1, winRate: 40, trophyChange: -12 };
const gains = { ...blank, games: 5, wins: 3, defeats: 1, draws: 1, winRate: 60, trophyChange: 24 };
const noChanges = { ...losses, trophyChange: 0 };
const missing = { ...blank, games: 1, unknown: 1, missingTrophies: 1 };
const shortSample = { ...blank, games: 5, wins: 3, defeats: 1, unknown: 1, missingTrophies: 1 };

function report(period: GrowthPeriod, state: string | null): GrowthReport {
  const count = { day: 14, week: 8, month: 6 }[period];
  const mid = count / 2;
  const dates = Array.from({ length: count + 1 }, (_, index) => {
    const date = period === "month" ? new Date(Date.UTC(2026, 6 + index, 1))
      : new Date(Date.UTC(2026, 11, (period === "week" ? 7 : 21) + index * (period === "week" ? 7 : 1)));
    return date.toISOString().slice(0, 10);
  });
  const empty = state === "empty";
  const samples = new Map([[0, losses], [1, noChanges], [2, missing], [mid, gains]]);
  return {
    period, timeZone: "Asia/Seoul", minimum: 5,
    progress: empty || state === "no-tag" ?
      { activeDays: 0, points: 0, level: 1, nextLevel: 50, title: "rookie", achievements: [], badges: [] } :
      state === "mentor" ?
        { activeDays: 20, points: 200, level: 5, nextLevel: 250, title: "mentor", achievements: ["first", "sevenDays", "guide"], badges: ["guide", "admin"] } :
        { activeDays: 7, points: 70, level: 2, nextLevel: 100, title: "regular", achievements: ["first", "sevenDays", "guide"], badges: ["guide"] },
    battles: state === "no-tag" ? null : {
      previous: { ...(empty ? blank : { ...losses, games: 11, wins: 4, defeats: 4, draws: 2, unknown: 1, trophyChange: null, missingTrophies: 1 }),
        start: dates[0], end: dates[mid] },
      recent: { ...(empty ? blank : gains), start: dates[mid], end: dates[count] },
      deltaPoints: empty ? null : 20,
      buckets: dates.slice(0, -1).map((start, index) => ({ ...(empty ? blank : samples.get(index) ?? blank), start, end: dates[index + 1] })),
      brawlers: empty ? [] : [
        { ...gains, rank: 1, name: "SHELLY" },
        { ...gains, rank: 1, name: "COLT" },
        { ...losses, rank: 3, name: "SPIKE" },
        { ...shortSample, rank: null, name: "A very long synthetic brawler name for narrow screens" },
      ],
      modes: empty ? [] : [{ ...gains, rank: 1, name: "gemGrab" }, { ...shortSample, rank: null, name: "brawlBall" }],
    },
  };
}

function Fixture() {
  const state = params.get("state");
  const [period, setPeriod] = useState<GrowthPeriod>("day");
  const [scopeVersion, setScopeVersion] = useState(1);
  const [result, setResult] = useState<CommunityGrowthProps["result"]>(() => ({
    scopeVersion: 1, state: "ready", data: report("day", state),
  }));

  async function read(next: GrowthPeriod, scope: number) {
    const response = await fetch("/fixture-growth?period=" + next + "&scope=" + scope);
    if (!response.ok) {
      const { error } = await response.json() as { error: string };
      setResult({ scopeVersion: scope, state: "error", error });
    } else {
      const nextState = response.headers.get("X-Fixture-State") ?? state;
      setResult({ scopeVersion: scope, state: "ready", data: report(next, nextState) });
    }
    document.documentElement.dataset.fixtureResult = next + "-" + scope;
  }

  return <>
    <CommunityGrowth key={scopeVersion} locale={locale} scopeVersion={scopeVersion} result={result} period={period}
      onPeriodChange={next => { setPeriod(next); void read(next, scopeVersion); }}
      onRetry={() => { setResult({ scopeVersion, state: "loading" }); void read(period, scopeVersion); }} />
    <nav aria-label="Fixture controls">
      <button type="button" onClick={() => setScopeVersion(scopeVersion + 1)}>Switch fixture account</button>
      <button type="button" onClick={() => { void read(period, scopeVersion); }}>Load fixture account</button>
    </nav>
  </>;
}

createRoot(document.getElementById("root")!).render(<Fixture />);
