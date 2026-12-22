"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "../../components/AppLink";
import { useSearchParams } from "next/navigation";
import BrawlImage from "../../components/BrawlImage";
import GameModeIcon from "../../components/GameModeIcon";
import BrandHeader from "../../components/brand/BrandHeader";
import BrandFooter from "../../components/brand/BrandFooter";
import brandStyles from "../../components/brand/brand.module.css";
import OwnedBrawlerRecommendations from "../../components/OwnedBrawlerRecommendations";
import { generatedBrawlerImageIdByName } from "../../constants/generatedBrawlTranslations";
import { META_WINDOW_DAYS } from "../../constants/meta";
import { localizedHref, numberLocales, type Locale } from "../../i18n/config";
import { recommendationEvidenceMessages } from "../../i18n/recommendationEvidenceMessages";
import { recommendationFreshnessMessages } from "../../i18n/recommendationFreshnessMessages";
import { winRateInterval } from "../../utils/recommendationEvidence";
import {
  formatConfidenceOnly,
  formatMetaAllCandidates,
  formatMetaCandidateCount,
  formatMetaMinimumOption,
  formatMetaMinimumSample,
  formatMetaShowAll,
  formatMetaTopWinRate,
  formatMetaWindow,
  formatMetaWinRateSample,
  formatOtherLabel,
  formatSamples,
} from "../../i18n/formatters";
import { getMessages } from "../../i18n/messages";
import { translateBrawlerName, translateMapName, translateModeName } from "../../utils/brawlTranslations";
import { replaceBrowserSearch, useBrowserSearch } from "../../utils/urlState";
import { trackProductAction } from "../../utils/clientUsage";

const MODE_LIST = ["젬 그랩", "브롤 볼", "하이스트", "바운티", "핫 존", "녹아웃", "쇼다운", "기타"];
// Existing meta grouping names are not always precise game mode keys.
// Only unambiguous groups get an exact BrawlAPI mode icon.
const META_MODE_KEYS: Record<string, string> = {
  "젬 그랩": "gemGrab",
  "브롤 볼": "brawlBall",
  "하이스트": "heist",
  "바운티": "bounty",
  "핫 존": "hotZone",
  "녹아웃": "knockout",
};
const DEFAULT_VISIBLE_COUNT = 15;
const MIN_PLAY_OPTIONS = [5, 10, 20, 50];

type SampleConfidence = "LOW" | "MEDIUM" | "HIGH";
type ConfidenceFilter = "ALL" | SampleConfidence;
type MetaSortMode = "SCORE" | "WIN_RATE" | "PLAYS";

type BrawlerMapStat = {
  id?: number;
  name: string;
  plays: number;
  wins: number;
  draws: number;
  winRate: number;
  score: number;
  confidence: SampleConfidence;
  confidenceScore: number;
  recentPlays?: number;
  lastBattleAt?: string;
};

type MapStatsResponse = { mode: string; map: string; brawlers: BrawlerMapStat[] }[];

function MapPlayerRecommendations({ locale, stats }: { locale: Locale; stats: BrawlerMapStat[] }) {
  // Resolve the URL before mounting the lookup so hydration cannot first fetch
  // the account default or a different recent player.
  const params = useSearchParams();
  return <OwnedBrawlerRecommendations locale={locale} stats={stats} selectedTag={params.get("tag")} />;
}

export default function MetaDashboard({ locale = "ko" }: { locale?: Locale }) {
  const copy = getMessages(locale);
  const evidenceCopy = recommendationEvidenceMessages[locale];
  const [data, setData] = useState<MapStatsResponse>([]);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const search = useBrowserSearch();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const requestedMin = Number(params.get("min"));
  const minPlays = MIN_PLAY_OPTIONS.includes(requestedMin) ? requestedMin : 5;
  const requestedConfidence = params.get("confidence") as ConfidenceFilter | null;
  const confidenceFilter =
    requestedConfidence && ["ALL", "LOW", "MEDIUM", "HIGH"].includes(requestedConfidence)
      ? requestedConfidence
      : "ALL";
  const requestedSort = params.get("sort") as MetaSortMode | null;
  const sortMode =
    requestedSort && ["SCORE", "WIN_RATE", "PLAYS"].includes(requestedSort)
      ? requestedSort
      : "SCORE";
  const showAll = params.get("all") === "1";

  useEffect(() => {
    const controller = new AbortController();

    async function loadMetaStats() {
      try {
        const response = await fetch("/api/meta", { signal: controller.signal });
        const json = (await response.json().catch(() => ({}))) as MapStatsResponse | { error?: string };
        if (!response.ok) {
          throw new Error(locale === "ko" && !Array.isArray(json) ? json.error ?? copy.meta.error : copy.meta.error);
        }

        setData(json as MapStatsResponse);
        const timestamp = response.headers.get("x-meta-refreshed-at");
        setRefreshedAt(timestamp && Number.isFinite(Date.parse(timestamp)) ? timestamp : null);
      } catch (loadError) {
        if (loadError instanceof DOMException && loadError.name === "AbortError") return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : copy.meta.error,
        );
      } finally {
        setLoading(false);
      }
    }

    void loadMetaStats();
    return () => controller.abort();
  }, [copy.meta.error, locale]);

  const confidenceLabels: Record<SampleConfidence, string> = {
    HIGH: copy.meta.high,
    MEDIUM: copy.meta.medium,
    LOW: copy.meta.low,
  };
  const confidenceFilterLabels: Record<ConfidenceFilter, string> = {
    ALL: copy.meta.all,
    HIGH: formatConfidenceOnly(locale, "high", copy.meta.high),
    MEDIUM: formatConfidenceOnly(locale, "medium", copy.meta.medium),
    LOW: formatConfidenceOnly(locale, "low", copy.meta.low),
  };
  const sortModeLabels: Record<MetaSortMode, string> = {
    SCORE: copy.meta.scoreSort,
    WIN_RATE: copy.meta.winRateSort,
    PLAYS: copy.meta.playsSort,
  };

  const requestedMap = params.get("map");
  const requestedModeParam = params.get("mode");
  const requestedGameMode = params.get("gameMode");
  const requestedMode = MODE_LIST.includes(requestedModeParam ?? "")
    ? requestedModeParam ?? undefined
    : undefined;
  const requestedEntry = requestedMap
    ? data.find((entry) =>
        entry.map === requestedMap &&
        (!requestedMode || getMetaMode(entry.mode) === requestedMode) &&
        (!requestedGameMode || entry.mode === requestedGameMode),
      )
    : undefined;
  const selectedMode = requestedMode ?? (
    requestedGameMode
      ? getMetaMode(requestedGameMode)
      : requestedEntry ? getMetaMode(requestedEntry.mode) : "젬 그랩"
  );

  const filteredMaps = useMemo(
    () => data.filter((entry) => getMetaMode(entry.mode) === selectedMode),
    [data, selectedMode],
  );
  const selectedEntry = requestedMap ? requestedEntry : filteredMaps[0];
  const selectedMap = selectedEntry?.map ?? requestedMap ?? "";
  const currentData = useMemo(
    () => selectedEntry?.brawlers ?? [],
    [selectedEntry],
  );
  const filteredCurrentData = useMemo(
    () =>
      currentData
        .filter((brawler) => brawler.plays >= minPlays)
        .filter((brawler) => confidenceFilter === "ALL" || brawler.confidence === confidenceFilter)
        .sort((left, right) => compareMetaStat(left, right, sortMode)),
    [confidenceFilter, currentData, minPlays, sortMode],
  );
  const visibleData = showAll ? filteredCurrentData : filteredCurrentData.slice(0, DEFAULT_VISIBLE_COUNT);
  const hasRecommendations = !loading && !error && visibleData.length > 0;
  useEffect(() => {
    if (hasRecommendations) trackProductAction("meta");
  }, [hasRecommendations, selectedMap]);
  const mapSummary = useMemo(() => {
    const totalSamples = filteredCurrentData.reduce((sum, brawler) => sum + brawler.plays, 0);
    const reliableCount = filteredCurrentData.filter((brawler) => brawler.confidence === "HIGH").length;
    const topWinRate = filteredCurrentData.reduce((max, brawler) => Math.max(max, brawler.winRate), 0);
    return { reliableCount, topWinRate, totalSamples };
  }, [filteredCurrentData]);

  function selectMode(modeName: string) {
    const nextEntry = data.find((entry) => getMetaMode(entry.mode) === modeName);
    syncMetaUrl({ mode: modeName, map: nextEntry?.map ?? "", gameMode: nextEntry?.mode ?? "", showAll: false });
  }

  function selectMap(entry: MapStatsResponse[number]) {
    syncMetaUrl({ mode: getMetaMode(entry.mode), map: entry.map, gameMode: entry.mode, showAll: false });
  }

  function syncMetaUrl(
    overrides: Partial<{
      mode: string;
      map: string;
      gameMode: string;
      minPlays: number;
      confidenceFilter: ConfidenceFilter;
      sortMode: MetaSortMode;
      showAll: boolean;
    }> = {},
  ) {
    const nextMode = overrides.mode ?? selectedMode;
    const nextMap = overrides.map ?? selectedMap;
    const nextGameMode = overrides.gameMode ?? selectedEntry?.mode;
    const nextMinPlays = overrides.minPlays ?? minPlays;
    const nextConfidence = overrides.confidenceFilter ?? confidenceFilter;
    const nextSort = overrides.sortMode ?? sortMode;
    const nextShowAll = overrides.showAll ?? showAll;
    replaceBrowserSearch({
      mode: nextMode || null,
      map: nextMap || null,
      gameMode: nextGameMode || null,
      min: nextMinPlays === 5 ? null : String(nextMinPlays),
      confidence: nextConfidence === "ALL" ? null : nextConfidence,
      sort: nextSort === "SCORE" ? null : nextSort,
      all: nextShowAll ? "1" : null,
    });
  }

  return (
    <div className={brandStyles.page} lang={locale}>
    <BrandHeader locale={locale} />
    <main className="min-h-screen bg-white pb-12 text-slate-950">
      <div className="mx-auto w-full max-w-[1232px] px-4 pb-8 pt-3 sm:px-6 lg:px-6">
        {locale === "ko" ? <Link href="/meta/draft" className="mb-4 inline-flex min-h-11 items-center rounded-lg border border-[#d6ccef] bg-[#f4f0ff] px-4 py-2 text-sm font-bold text-[#5842ce]">아군과 상대를 입력해 팀 조합 추천 받기</Link> : null}
        <header className="flex flex-col gap-4 lg:py-2">
          <div className="relative overflow-hidden rounded-[20px] border border-[#e7c75f] bg-[#ffdf6b] px-5 py-7 sm:px-8 sm:py-9">
            <p className="text-xs font-black uppercase tracking-[0.08em] text-[#5842ce]">
              {copy.common.meta}
            </p>
            <h1 className={`mt-2 max-w-3xl text-3xl font-black tracking-tight text-[#232238] sm:text-[42px] sm:leading-tight ${locale === "ko" ? "break-keep" : ""}`}>
              {copy.meta.title}
            </h1>
            <p className="mt-3 max-w-3xl text-sm font-semibold leading-6 text-[#514729] sm:text-base">
              {copy.meta.subtitle}
            </p>
            <p className="mt-2 text-xs font-bold text-[#5842ce]">
              {formatMetaWindow(locale, META_WINDOW_DAYS)}
            </p>
          </div>
        </header>

      {loading ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-5 rounded-xl border border-slate-200 bg-white px-8 py-8 text-center text-lg font-black text-blue-600 shadow-sm"
        >
          {copy.meta.loading}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-lg border-l-4 border-red-500 bg-red-100 px-6 py-4 font-bold text-red-700 shadow-md"
        >
          {error}
          <div className="mt-2 flex flex-wrap gap-x-4 text-[#5842ce]">
            <Link className="inline-flex min-h-11 items-center underline" href={localizedHref(locale, "/maps")}>{copy.common.maps}</Link>
            <Link className="inline-flex min-h-11 items-center underline" href={localizedHref(locale, "/brawlers")}>{copy.common.brawlers}</Link>
          </div>
        </div>
      ) : (
        <div className="mt-5 flex w-full flex-col items-stretch">
          <div className="mb-5 flex w-full flex-wrap gap-2 rounded-xl border border-[#e5dff7] bg-[#f8f6ff] p-2">
            {MODE_LIST.map((modeName) => (
              <button
                type="button"
                key={modeName}
                onClick={() => selectMode(modeName)}
                aria-pressed={modeName === selectedMode}
                className={`min-h-11 whitespace-nowrap rounded-lg px-4 py-2.5 text-sm font-black transition-colors ${
                  modeName === selectedMode
                    ? "bg-[#5842ce] text-white shadow-sm"
                    : "text-[#514979] hover:bg-white hover:text-[#5842ce]"
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <GameModeIcon mode={META_MODE_KEYS[modeName]} size={20} />
                  {translateMetaModeLabel(modeName, locale)}
                </span>
              </button>
            ))}
          </div>

          <div className="mb-5 flex w-full flex-wrap gap-2">
            {filteredMaps.length ? (
              filteredMaps.map((entry) => (
                <button
                  type="button"
                  key={`${entry.mode}:${entry.map}`}
                  onClick={() => selectMap(entry)}
                  aria-pressed={entry === selectedEntry}
                  className={`min-h-11 rounded-lg border px-4 py-2.5 text-sm font-black transition-colors ${
                    entry === selectedEntry
                      ? "border-[#5842ce] bg-[#f2edff] text-[#4732b0]"
                      : "border-[#e5dff7] bg-white text-[#56516b] hover:border-[#b8a9ed] hover:text-[#5842ce]"
                  }`}
                >
                  {translateMapName(entry.map, locale)}
                  {filteredMaps.some((other) => other !== entry && other.map === entry.map)
                    ? ` · ${translateModeName(entry.mode, locale)}`
                    : null}
                </button>
              ))
            ) : (
              <div
                role="status"
                className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-3 text-sm font-bold text-slate-400"
              >
                {copy.meta.noMaps}
              </div>
            )}
          </div>

          {currentData.length ? (
            <section className="w-full rounded-2xl border border-[#e9e5f1] bg-white p-4 shadow-sm sm:p-6">
              <h2 className="mb-6 flex flex-col gap-2 border-b border-[#e9e5f1] pb-4 text-xl font-black text-[#232238] sm:flex-row sm:items-end sm:justify-between sm:text-2xl">
                <span>{translateMapName(selectedMap, locale)} {copy.meta.recommendation}</span>
                <span className="text-sm font-bold text-slate-400">{formatMetaMinimumSample(locale, minPlays)}</span>
              </h2>

              {refreshedAt ? (
                <p className="mb-4 break-words text-xs font-medium text-slate-500">
                  {evidenceCopy.updated}{" · "}
                  <time dateTime={refreshedAt}>{new Intl.DateTimeFormat(numberLocales[locale], {
                    dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul",
                  }).format(new Date(refreshedAt))}</time>
                </p>
              ) : null}

              <div className="mb-6 grid gap-3 sm:grid-cols-3">
                <FilterField label={copy.meta.minimumSample}>
                  <select
                    value={minPlays}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      syncMetaUrl({ minPlays: value, showAll: false });
                    }}
                    className="min-h-11 w-full rounded-lg border border-[#d8d0ec] bg-white px-3 py-2.5 text-sm font-bold text-[#232238] outline-none focus:border-[#5842ce] focus:ring-4 focus:ring-[#eee9ff]"
                  >
                    {MIN_PLAY_OPTIONS.map((value) => (
                      <option key={value} value={value}>{formatMetaMinimumOption(locale, value)}</option>
                    ))}
                  </select>
                </FilterField>
                <FilterField label={evidenceCopy.sample}>
                  <select
                    value={confidenceFilter}
                    onChange={(event) => {
                      const value = event.target.value as ConfidenceFilter;
                      syncMetaUrl({ confidenceFilter: value, showAll: false });
                    }}
                    className="min-h-11 w-full rounded-lg border border-[#d8d0ec] bg-white px-3 py-2.5 text-sm font-bold text-[#232238] outline-none focus:border-[#5842ce] focus:ring-4 focus:ring-[#eee9ff]"
                  >
                    {(Object.keys(confidenceFilterLabels) as ConfidenceFilter[]).map((value) => (
                      <option key={value} value={value}>{confidenceFilterLabels[value]}</option>
                    ))}
                  </select>
                </FilterField>
                <FilterField label={copy.meta.sort}>
                  <select
                    value={sortMode}
                    onChange={(event) => {
                      const value = event.target.value as MetaSortMode;
                      syncMetaUrl({ sortMode: value, showAll: false });
                    }}
                    className="min-h-11 w-full rounded-lg border border-[#d8d0ec] bg-white px-3 py-2.5 text-sm font-bold text-[#232238] outline-none focus:border-[#5842ce] focus:ring-4 focus:ring-[#eee9ff]"
                  >
                    {(Object.keys(sortModeLabels) as MetaSortMode[]).map((value) => (
                      <option key={value} value={value}>{sortModeLabels[value]}</option>
                    ))}
                  </select>
                </FilterField>
              </div>

              <div className="mb-6 grid gap-3 sm:grid-cols-3">
                <SummaryStat
                  label={copy.meta.candidates}
                  value={formatMetaCandidateCount(locale, filteredCurrentData.length)}
                  subValue={formatMetaAllCandidates(locale, currentData.length)}
                />
                <SummaryStat label={copy.meta.aggregatedSamples} value={formatSamples(locale, mapSummary.totalSamples)} />
                <SummaryStat
                  label={`${evidenceCopy.sample} ≥ 50`}
                  value={formatMetaCandidateCount(locale, mapSummary.reliableCount)}
                  subValue={formatMetaTopWinRate(locale, mapSummary.topWinRate)}
                />
              </div>

              <Suspense fallback={null}>
                <MapPlayerRecommendations locale={locale} stats={filteredCurrentData} />
              </Suspense>

              {filteredCurrentData.length ? (
                <div className="flex flex-col gap-4">
                  {visibleData.map((brawler, index) => {
                  const displayName = translateBrawlerName(brawler.name, locale);
                  const brawlerId =
                    brawler.id ??
                    generatedBrawlerImageIdByName[brawler.name] ??
                    generatedBrawlerImageIdByName[brawler.name.toUpperCase()];
                  return (
                    <article key={brawler.name} className="flex min-w-0 flex-col gap-4 rounded-xl border border-[#e7e3ee] bg-[#faf9ff] p-4 transition-colors hover:border-[#c8baf2] sm:flex-row sm:items-center sm:justify-between sm:p-5">
                      <div className="flex min-w-0 items-center gap-4">
                        <span className="w-8 shrink-0 text-center text-2xl font-black text-[#b1a2e8] sm:w-10 sm:text-3xl">#{index + 1}</span>
                        {brawlerId ? (
                          <BrawlImage
                            src={`https://cdn.brawlify.com/brawlers/borders/${brawlerId}.png`}
                            alt={displayName}
                            width={48}
                            height={48}
                            className="h-12 w-12 rounded-lg border border-slate-200 bg-blue-50 shadow-sm"
                          />
                        ) : (
                          <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-blue-50 font-black text-blue-300">
                            {displayName.slice(0, 1)}
                          </span>
                        )}
                        <span className="min-w-0 break-words text-lg font-black text-[#232238] sm:text-xl">{displayName}</span>
                      </div>
                      <div className="flex w-full min-w-0 flex-col gap-3 border-t border-slate-100 pt-3 sm:w-[300px] sm:shrink-0 sm:border-0 sm:pt-0">
                        <div className="grid grid-cols-2 gap-2 text-left sm:gap-4 sm:text-right">
                          <Stat label={copy.common.recommendationScore} value={formatScore(locale, brawler.score)} />
                          <Stat label={copy.common.winRate} value={formatMetaWinRateSample(locale, brawler.winRate, brawler.plays)} />
                        </div>
                        <RecommendationEvidence stat={brawler} locale={locale} confidenceLabels={confidenceLabels} />
                      </div>
                    </article>
                  );
                })}
                </div>
              ) : (
                <p
                  role="status"
                  className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm font-bold text-slate-500"
                >
                  {copy.meta.noCandidates}
                </p>
              )}

              {filteredCurrentData.length > DEFAULT_VISIBLE_COUNT ? (
                <div className="mt-6 flex justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showAll;
                      syncMetaUrl({ showAll: next });
                    }}
                    className="min-h-11 rounded-lg bg-[#5842ce] px-6 py-3 text-sm font-black text-white shadow-sm transition-colors hover:bg-[#4732b0]"
                  >
                    {formatMetaShowAll(locale, showAll, filteredCurrentData.length)}
                  </button>
                </div>
              ) : null}
            </section>
          ) : (
            <div
              role="status"
              className="w-full rounded-xl border border-slate-200 bg-white px-8 py-8 text-center text-lg font-bold text-slate-500 shadow-sm"
            >
              {selectedMap ? (
                <p className="mb-2 font-black text-[#232238]">{translateMapName(selectedMap, locale)}</p>
              ) : null}
              <p>{copy.meta.insufficient}</p>
            </div>
          )}
        </div>
      )}
      <section aria-labelledby="meta-methodology-heading" className="mt-6 min-w-0 rounded-xl border border-[#e5dff7] bg-[#f8f6ff] p-4 text-sm leading-6 text-[#514979] [overflow-wrap:anywhere] sm:p-5">
        <h2 id="meta-methodology-heading" className="font-black text-[#232238]">{evidenceCopy.why}</h2>
        <p className="mt-2">{evidenceCopy.method}</p>
        <p className="mt-2">{evidenceCopy.limits}</p>
        <Link href={localizedHref(locale, "/methodology")} className="mt-2 inline-flex min-h-11 items-center font-bold text-[#5842ce] underline underline-offset-4">
          {copy.common.methodology}
        </Link>
      </section>
      </div>
    </main>
    <BrandFooter locale={locale} />
    </div>
  );
}

function getMetaMode(gameMode: string) {
  return metaModeByApiMode[gameMode] ?? "기타";
}

function SummaryStat({ label, value, subValue }: { label: string; value: string; subValue?: string }) {
  return (
    <div className="rounded-lg border border-[#e9e2ff] bg-[#f7f4ff] px-4 py-3">
      <span className="text-xs font-black text-[#5842ce]">{label}</span>
      <strong className="mt-1 block text-xl font-black text-[#302260]">{value}</strong>
      {subValue ? <span className="mt-1 block text-xs font-bold text-[#6a55ba]">{subValue}</span> : null}
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-black uppercase tracking-[0.05em] text-slate-500">
      {label}
      {children}
    </label>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <span className="mb-1 text-xs font-bold text-slate-500">{label}</span>
      <span className="break-words text-base font-black tabular-nums text-[#5842ce] sm:text-lg">{value}</span>
    </div>
  );
}

function RecommendationEvidence({
  stat,
  locale,
  confidenceLabels,
}: {
  stat: BrawlerMapStat;
  locale: Locale;
  confidenceLabels: Record<SampleConfidence, string>;
}) {
  const confidenceLabel = confidenceLabels[stat.confidence];
  const evidence = recommendationEvidenceMessages[locale];
  const freshness = recommendationFreshnessMessages[locale];
  const recentPlays = typeof stat.recentPlays === "number" && Number.isSafeInteger(stat.recentPlays) && stat.recentPlays >= 0 && stat.recentPlays <= stat.plays ? stat.recentPlays : null;
  const lastBattle = stat.lastBattleAt && Number.isFinite(Date.parse(stat.lastBattleAt)) ? new Date(stat.lastBattleAt) : null;
  const recentLow = recentPlays !== null && recentPlays < 5;
  const interval = winRateInterval(stat.wins, stat.plays);
  const percent = new Intl.NumberFormat(numberLocales[locale], { maximumFractionDigits: 0, style: "percent" });
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-3">
        <span className="text-xs font-bold text-slate-500">{freshness.sample}</span>
        <span className={`rounded-full px-2 py-1 text-[11px] font-black ${confidenceBadgeClasses[stat.confidence]}`}>
          {confidenceLabel}
        </span>
      </div>
      {recentPlays !== null || lastBattle ? <dl className="mt-3 grid grid-cols-2 gap-3 text-xs leading-relaxed">
        {recentPlays !== null ? <div className="min-w-0"><dt className="text-slate-500">{freshness.recent}</dt><dd className="font-bold">{new Intl.NumberFormat(numberLocales[locale]).format(recentPlays)}</dd></div> : null}
        {lastBattle ? <div className="min-w-0"><dt className="text-slate-500">{freshness.lastBattle}</dt><dd className="font-bold"><time dateTime={lastBattle.toISOString()}>{new Intl.DateTimeFormat(numberLocales[locale], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Seoul" }).format(lastBattle)}</time></dd></div> : null}
      </dl> : null}
      {recentLow || stat.confidence === "LOW" ? <p className="mt-2 text-xs leading-relaxed text-slate-600">{recentLow ? freshness.low : evidence.low}</p> : null}
      <details className="mt-1 text-xs leading-relaxed text-slate-600">
        <summary className="min-h-11 cursor-pointer content-center rounded-md py-2 font-bold text-[#5842ce] underline decoration-[#c8baf2] underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5842ce]">{evidence.why}</summary>
        <div className="space-y-2 pb-2">
          <p>{evidence.method}</p>
          {recentPlays !== null || lastBattle ? <p>{freshness.explanation}</p> : null}
          {interval ? <p className="font-semibold">{evidence.interval}: {percent.format(interval[0] / 100)}–{percent.format(interval[1] / 100)}</p> : null}
          <p>{evidence.limits}</p>
        </div>
      </details>
    </div>
  );
}

const confidenceBadgeClasses: Record<SampleConfidence, string> = {
  HIGH: "bg-emerald-100 text-emerald-700",
  MEDIUM: "bg-amber-100 text-amber-700",
  LOW: "bg-gray-100 text-gray-500",
};

function compareMetaStat(left: BrawlerMapStat, right: BrawlerMapStat, mode: MetaSortMode) {
  if (mode === "WIN_RATE") {
    return right.winRate - left.winRate || right.plays - left.plays || right.score - left.score;
  }

  if (mode === "PLAYS") {
    return right.plays - left.plays || right.score - left.score || right.winRate - left.winRate;
  }

  return right.score - left.score || right.plays - left.plays || right.winRate - left.winRate;
}

const modeKeyByKoreanLabel: Record<string, string> = {
  "젬 그랩": "gemGrab",
  "브롤 볼": "brawlBall",
  "하이스트": "heist",
  "바운티": "bounty",
  "핫 존": "hotZone",
  "녹아웃": "knockout",
  "쇼다운": "soloShowdown",
};

const metaModeByApiMode: Record<string, string> = Object.fromEntries(
  Object.entries(modeKeyByKoreanLabel).map(([label, mode]) => [mode, label]),
);

function translateMetaModeLabel(modeName: string, locale: Locale) {
  if (modeName === "기타") return formatOtherLabel(locale);
  return translateModeName(modeKeyByKoreanLabel[modeName] ?? modeName, locale);
}

function formatScore(locale: Locale, value: number) {
  if (locale === "ko") return `${value}점`;
  if (locale === "ja") return `${value}点`;
  return String(value);
}
