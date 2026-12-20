"use client";

import dynamic from "next/dynamic";
import Link from "./AppLink";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { sendUsageEvent } from "../utils/clientUsage";
import { parsePublicProfiles, publicProfileSnapshot, rememberPublicProfile, subscribePublicProfiles, type CachedPublicProfile } from "../utils/publicProfileCache";
import { profileReturnMessages } from "../i18n/profileReturnMessages";
import MyTagSearchButton from "../components/account/MyTagSearchButton";
import StatSymbol from "../components/StatSymbol";
import PlayerProfile from "../components/PlayerProfile";
import { useEarlyInput } from "../hooks/useEarlyInput";
import { usePlayerSearch } from "../hooks/usePlayerSearch";
import { localizedHref, numberLocales, type Locale } from "../i18n/config";
import {
  formatBattleRecord,
  formatBattles,
  formatItems,
  formatWinLossDraw,
  formatWins,
} from "../i18n/formatters";
import { getMessages } from "../i18n/messages";
import { profileHubMessages, profileMapPicksLabels } from "../i18n/profileHubMessages";
import type {
  BattleLogItem,
  Brawler,
  PlayerHistoryResponse,
  PlayerOwnedSkin,
  RecentBattleSummary,
} from "../types/brawl";
import {
  calculateBrawlerStats,
  calculateRecentBattleSummary,
  estimatePlayTime,
} from "../utils/brawlHelpers";
import { translateCatalogMode, type CatalogNames } from "../utils/catalogNameLookup";
import { statState, statValue, type StatState } from "../utils/statStatus";
import { statStatusMessages } from "../i18n/statStatusMessages";
import { isValidPlayerTag, normalizePlayerTag } from "../utils/playerTag";
import { pushBrowserSearch } from "../utils/urlState";

const BattleDetailsModal = dynamic(() => import("../components/BattleDetailsModal"));
const BrawlerDetailsModal = dynamic(() => import("../components/BrawlerDetailsModal"));
const BattleLogList = dynamic(() => import("../components/BattleLogList"));
const BrawlerList = dynamic(() => import("../components/BrawlerList"));
const PlayerHistoryPanel = dynamic(() => import("../components/PlayerHistoryPanel"));
const PlayerProgressionPanel = dynamic(() => import("../components/PlayerProgressionPanel"));

import BrandHeader from "./brand/BrandHeader";
import BrandFooter from "./brand/BrandFooter";
import HomeDiscovery from "./brand/HomeDiscovery";
import HomeFeatureNav from "./brand/HomeFeatureNav";
import HomeCurrentMaps from "./brand/HomeCurrentMaps";
import { BrandCharacter, BrandArrow, SearchIcon } from "./brand/BrandArt";
import { getBrandMessages } from "../i18n/brandMessages";
import brandStyles from "./brand/brand.module.css";

type ResultPanel = "overview" | "matches" | "brawlers" | "history";

const RESULT_TAB_IDS: ResultPanel[] = ["overview", "matches", "brawlers", "history"];

// Only the URL observer suspends during prerendering; the home content stays in HTML.
function HomeSearchNavigation({ onTagChange }: { onTagChange: (tag: string) => void }) {
  const searchParams = useSearchParams();
  const tag = searchParams.get("tag") ?? "";
  const handleTagChange = useEffectEvent(onTagChange);
  useEffect(() => { handleTagChange(tag); }, [tag]);
  return null;
}

export default function Home({ locale, catalog }: { locale: Locale; catalog: CatalogNames }) {
  const copy = getMessages(locale);
  const brand = getBrandMessages(locale);
  const actionCopy = profileHubMessages[locale];
  const search = usePlayerSearch(locale);
  const tagField = useEarlyInput(search.tag, search.setTag);
  const [activePanel, setActivePanel] = useState<ResultPanel>("overview");
  const [selectedBrawler, setSelectedBrawler] = useState<Brawler | null>(null);
  const [selectedBattle, setSelectedBattle] = useState<BattleLogItem | null>(null);
  const [shareFeedback, setShareFeedback] = useState<"idle" | "copied" | "failed">("idle");
  const activeTag = useRef("");
  const initialUrlRead = useRef(false);
  const profileSnapshot = useSyncExternalStore(subscribePublicProfiles, publicProfileSnapshot, () => "[]");
  const savedProfiles = useMemo(() => parsePublicProfiles(profileSnapshot), [profileSnapshot]);
  const cachedProfile = savedProfiles.find(item => item.tag === normalizePlayerTag(search.playerData?.tag ?? ""));
  useEffect(() => {
    if (!search.playerData) return;
    if (search.playerData.dataFreshness?.status !== "stale") rememberPublicProfile(search.playerData);
  }, [search.playerData]);

  const summary = useMemo(
    () => calculateRecentBattleSummary(search.battleLog),
    [search.battleLog],
  );
  const playTime = useMemo(
    () => (search.playerData ? estimatePlayTime(search.playerData) : { hours: 0, minutes: 0 }),
    [search.playerData],
  );
  const recentBrawlerStat = useMemo(
    () =>
      selectedBrawler && search.playerData
        ? {
            name: selectedBrawler.name,
            ...calculateBrawlerStats(
              search.battleLog,
              search.playerData.tag,
              selectedBrawler.name,
            ),
          }
        : null,
    [search.battleLog, search.playerData, selectedBrawler],
  );
  const dbBrawlerStat = useMemo(
    () =>
      selectedBrawler
        ? search.dbStats?.brawlers.find((stat) => stat.name === selectedBrawler.name)
        : undefined,
    [search.dbStats, selectedBrawler],
  );
  const selectedExternalSkins = useMemo(
    () =>
      selectedBrawler
        ? getExternalSkinsForBrawler(search.skinInventory?.byBrawler, selectedBrawler.name)
        : [],
    [search.skinInventory, selectedBrawler],
  );
  const nameColor = search.playerData?.nameColor?.replace("0x", "#") ?? "#111827";
  const normalizedCurrentTag = search.playerData ? normalizePlayerTag(search.playerData.tag) : "";
  const isFavorite = normalizedCurrentTag
    ? search.favoriteSearches.includes(normalizedCurrentTag)
    : false;
  const resultTabs = RESULT_TAB_IDS.map((id) => ({ id, label: copy.home.tabs[id] }));
  const statusCopy = statStatusMessages[locale];
  // Figures from the battle log and the stored summary arrive after the profile and can fail on their own.
  const recentState = statState(search.battleStatus, summary.total > 0);
  const bestModeState = statState(search.battleStatus, summary.maxModeWins > 0);
  const storedState = statState(search.summaryStatus);
  const statDetail = (state: StatState, detail: string, none: string) =>
    state === "value" ? detail : state === "none" ? none : statusCopy[state];
  const retryButton = (
    <button type="button" onClick={search.retryStats} className="mt-4 min-h-11 rounded-lg bg-slate-950 px-4 text-sm font-black text-white hover:bg-blue-700">
      {statusCopy.retry}
    </button>
  );

  function resetResultPanels() {
    setActivePanel("overview");
    setSelectedBrawler(null);
    setSelectedBattle(null);
    setShareFeedback("idle");
  }

  function syncSearchFromUrl(fromUrl: string) {
    // The URL observer can mount before or after the input adoption effect.
    // Preserve an early edit only on entry, never during Back or Forward.
    const nextTag = normalizePlayerTag(fromUrl);
    const isFirstRead = !initialUrlRead.current;
    initialUrlRead.current = true;
    if (activeTag.current === nextTag) return;
    activeTag.current = nextTag;
    if (isFirstRead && tagField.current?.value) return;
    resetResultPanels();
    if (!isValidPlayerTag(nextTag)) {
      search.resetSearch();
      if (nextTag) void search.handleSearch(nextTag);
      return;
    }
    void search.handleSearch(nextTag);
  }

  function runSearch(targetTag?: string) {
    const nextTag = normalizePlayerTag(targetTag ?? search.tag);
    resetResultPanels();
    // Keep the home entry so Back also works while a lookup is still pending.
    if (isValidPlayerTag(nextTag)) {
      activeTag.current = nextTag;
      if (new URLSearchParams(window.location.search).get("tag") !== nextTag) {
        pushBrowserSearch({ tag: nextTag });
      }
    }
    void search.handleSearch(nextTag);
  }

  async function shareProfile() {
    if (!search.playerData || !normalizedCurrentTag) return;
    const url = new URL(localizedHref(locale, "/"), window.location.origin);
    url.searchParams.set("tag", normalizedCurrentTag);
    try {
      if (navigator.share) {
        await navigator.share({ title: search.playerData.name, url: url.href });
        setShareFeedback("idle");
      } else {
        await navigator.clipboard.writeText(url.href);
        setShareFeedback("copied");
      }
      sendUsageEvent("profile_share");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setShareFeedback("failed");
    }
  }

  return (
    <div className={brandStyles.page} lang={locale}>
      <Suspense fallback={null}><HomeSearchNavigation onTagChange={syncSearchFromUrl} /></Suspense>
      <BrandHeader locale={locale} />
      <main className={brandStyles.main}>
        <section className={search.playerData ? brandStyles.compactSearch : brandStyles.searchHero} aria-label={copy.home.playerSearchAria}>
          <div className={brandStyles.heroContent}>
            {!search.playerData && <><h1 className={brandStyles.multiline}>{brand.hero}</h1><p className={brandStyles.heroIntro}>{brand.intro}</p></>}
            <form className={brandStyles.searchForm} onSubmit={(event) => { event.preventDefault(); runSearch(); }}>
              <SearchIcon />
              {/* The name matches the shared-link parameter, so submitting before the scripts load opens the same search. */}
              <input ref={tagField} name="tag" value={search.tag} onChange={(event) => search.setTag(event.target.value)} placeholder={copy.home.playerTagPlaceholder} aria-label={copy.home.playerTag} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={16} />
              <button type="submit" disabled={search.loading}>{search.loading ? copy.home.searching : copy.home.search}<BrandArrow /></button>
            </form>
            <MyTagSearchButton locale={locale} loading={search.loading} onSearch={runSearch} />
            {!search.playerData && <details className={brandStyles.tagHelp}><summary>{brand.tagHelp}</summary><p>{brand.tagHelpBody}</p><p>{copy.home.searchEvery25Body}</p></details>}
          </div>
          {!search.playerData && <div className={brandStyles.heroArt} aria-hidden="true"><span className={brandStyles.heroDisc} /><BrandCharacter id={16000005} className={brandStyles.heroSpike} eager /><BrandCharacter id={16000023} className={brandStyles.heroLeon} eager /><span className={brandStyles.heroLabel} lang={locale}>{brand.heroLabel}</span></div>}
        </section>
        {!search.playerData && <><HomeCurrentMaps locale={locale} catalog={catalog} /><HomeFeatureNav locale={locale} /></>}
        {(search.favoriteSearches.length > 0 || search.recentSearches.length > 0) && <div className={`${brandStyles.savedSearches} ${search.playerData ? brandStyles.hideSavedOnMobile : ""}`}>
          <SearchChipGroup label={copy.home.favorites} tags={search.favoriteSearches} profiles={savedProfiles} onSearch={runSearch} locale={locale} strong />
          <SearchChipGroup label={copy.home.recentSearches} tags={search.recentSearches} profiles={savedProfiles} onSearch={runSearch} locale={locale} />
        </div>}

        {search.error ? <Message text={search.error} tone="error" /> : null}
        {search.notice ? <Message text={search.notice} tone="notice" /> : null}

        {search.playerData ? (
          <section className="mt-5 space-y-4" aria-label={copy.home.results}>
            <PlayerProfile
              playerData={search.playerData}
              nameColor={nameColor}
              streakCount={summary.streakCount}
              playTime={playTime}
              recentMatches={summary.total}
              recentWinRate={summary.winRate}
              recentState={recentState}
              locale={locale}
              actionsLabel={actionCopy.actionLabel}
              actions={
                <>
                  <div className={brandStyles.profileActions}>
                  <button type="button" className={`${brandStyles.profileAction} ${brandStyles.profileActionPrimary}`} onClick={() => {
                    const picker = document.getElementById("current-maps");
                    picker?.focus({ preventScroll: true });
                    picker?.scrollIntoView({ block: "start" });
                  }}>
                    <StatSymbol kind="map" size={18} />
                    <span>{profileMapPicksLabels[locale]}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={isFavorite}
                    onClick={() => search.toggleFavorite(search.playerData?.tag)}
                    className={`${brandStyles.profileAction} ${isFavorite ? brandStyles.profileActionSaved : ""}`}
                  >
                    <StatSymbol kind="star" size={18} />
                    <span>{isFavorite ? actionCopy.saved : actionCopy.save}</span>
                  </button>
                  <Link
                    href={`${localizedHref(locale, "/compare")}?a=${encodeURIComponent(normalizedCurrentTag)}`}
                    onClick={() => sendUsageEvent("profile_compare")}
                    className={brandStyles.profileAction}
                  >
                    <StatSymbol kind="players" size={18} />
                    <span>{actionCopy.compare}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void shareProfile()}
                    className={brandStyles.profileAction}
                  >
                    <StatSymbol kind="share" size={18} />
                    <span>{shareFeedback === "copied" ? actionCopy.copied : actionCopy.share}</span>
                  </button>
                  </div>
                  {shareFeedback === "failed" ? <span role="status" className="self-center text-xs font-bold text-rose-700">{actionCopy.failed}</span> : null}
                  {cachedProfile?.previousTrophies !== undefined ? <span className="w-full self-center text-xs font-bold text-slate-600 sm:w-auto">
                    {profileReturnMessages[locale].previous} · {search.playerData.trophies - cachedProfile.previousTrophies > 0 ? "+" : ""}{(search.playerData.trophies - cachedProfile.previousTrophies).toLocaleString(numberLocales[locale])}
                    <StatSymbol kind="trophy" size={14} className="ml-1 inline" />
                  </span> : null}
                </>
              }
            />
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0">

              <div className="sticky top-0 z-20 -mx-4 border-y border-slate-200 bg-white px-4 py-2 sm:static sm:mx-0 sm:mb-4 sm:rounded-xl sm:border sm:bg-white sm:p-1">
                <div className="grid grid-cols-4 gap-1">
                  {resultTabs.map((tab) => (
                    <button
                      type="button"
                      key={tab.id}
                      onClick={() => setActivePanel(tab.id)}
                      className={`flex min-h-11 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-black transition-colors sm:text-sm ${
                        activePanel === tab.id
                          ? "bg-slate-950 text-white"
                          : "text-slate-500 hover:bg-slate-100 hover:text-slate-950"
                      }`}
                    >
                      <StatSymbol
                        kind={tab.id === "overview" ? "chart" : tab.id === "matches" ? "battle" : tab.id === "brawlers" ? "players" : "timer"}
                        size={15}
                        className="hidden sm:inline-block"
                      />
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {activePanel === "overview" ? (
                <>
                  <OverviewPanel
                    locale={locale}
                    catalog={catalog}
                    summary={summary}
                    history={search.playerHistory}
                    recentState={recentState}
                    bestModeState={bestModeState}
                    storedState={storedState}
                    brawlerCount={search.playerData.brawlers.length}
                    onOpenPanel={setActivePanel}
                  />
                  <PlayerProgressionPanel brawlers={search.playerData.brawlers} locale={locale} />
                </>
              ) : null}
              {activePanel === "matches" ? (
                search.battleLog ? (
                  <BattleLogList
                    battleLog={search.battleLog}
                    summary={summary}
                    onSelectBattle={setSelectedBattle}
                    locale={locale}
                  />
                ) : search.battleStatus === "loading" ? (
                  <LoadingPanel label={copy.home.tabs.matches} loadingText={copy.home.searching} />
                ) : search.battleStatus === "failed" ? (
                  <EmptyPanel title={copy.home.battleMissingTitle} body={statusCopy.battleFailedBody} action={retryButton} />
                ) : (
                  <EmptyPanel title={copy.home.battleMissingTitle} body={copy.home.battleMissingBody} />
                )
              ) : null}
              {activePanel === "brawlers" ? (
                <BrawlerList
                  brawlers={search.playerData.brawlers}
                  skinInventory={search.skinInventory}
                  skinInventoryStatus={search.skinInventoryStatus}
                  skinInventoryError={search.skinInventoryError}
                  onLoadSkinInventory={search.loadSkinInventory}
                  onSelectBrawler={setSelectedBrawler}
                  locale={locale}
                />
              ) : null}
              {activePanel === "history" ? (
                search.playerHistory ? (
                  <PlayerHistoryPanel history={search.playerHistory} locale={locale} />
                ) : search.summaryStatus === "loading" ? (
                  <LoadingPanel label={copy.home.tabs.history} loadingText={copy.home.searching} />
                ) : search.summaryStatus === "failed" ? (
                  <EmptyPanel title={statusCopy.historyFailedTitle} body={statusCopy.historyFailedBody} action={retryButton} />
                ) : (
                  <EmptyPanel title={copy.home.historyPreparingTitle} body={copy.home.historyPreparingBody} />
                )
              ) : null}
            </div>

            <aside className="hidden flex-col gap-4 lg:flex">
              <SideSummary title={copy.home.recentWinRate} value={statValue(recentState, `${summary.winRate}%`)} detail={statDetail(recentState, formatWinLossDraw(locale, summary.wins, summary.defeats, summary.draws), statusCopy.none)} />
              <SideSummary title={copy.home.bestMode} value={statValue(bestModeState, translateCatalogMode(summary.bestMode, locale, catalog))} detail={statDetail(bestModeState, formatWins(locale, summary.maxModeWins), copy.home.battleDataShort)} />
              <SideSummary title={copy.home.ownedBrawlers} value={formatItems(locale, search.playerData.brawlers.length)} detail={copy.home.brawlerTabDetail} />
              <SideSummary title={copy.home.storedBattles} value={statValue(storedState, formatBattles(locale, search.playerHistory?.totalTrackedGames ?? 0))} detail={statDetail(storedState, copy.home.friendlyExcluded, copy.home.friendlyExcluded)} />
            </aside>
            </div>
            <HomeCurrentMaps locale={locale} catalog={catalog} />
            <HomeFeatureNav locale={locale} />
          </section>
        ) : (
          <HomeDiscovery locale={locale} />
        )}

        {selectedBrawler && recentBrawlerStat ? (
          <BrawlerDetailsModal
            brawler={selectedBrawler}
            externalSkins={selectedExternalSkins}
            skinInventoryCoverage={search.skinInventory?.coverage}
            skinSupplementalStatus={search.skinInventory?.supplementalStatus}
            skinInventoryStatus={search.skinInventoryStatus}
            skinInventoryError={search.skinInventoryError}
            recentStat={recentBrawlerStat}
            dbStat={dbBrawlerStat}
            recentStatPending={search.battleStatus === "loading" || search.battleStatus === "failed" ? statusCopy[search.battleStatus] : undefined}
            dbStatPending={search.summaryStatus === "loading" || search.summaryStatus === "failed" ? statusCopy[search.summaryStatus] : undefined}
            locale={locale}
            onClose={() => setSelectedBrawler(null)}
          />
        ) : null}
        {selectedBattle ? (
          <BattleDetailsModal
            battle={selectedBattle}
            locale={locale}
            onClose={() => setSelectedBattle(null)}
            onSelectPlayer={(playerTag) => {
              setSelectedBattle(null);
              runSearch(playerTag);
            }}
          />
        ) : null}

      </main>
      <BrandFooter locale={locale} />
    </div>
  );
}

function SearchChipGroup({
  label,
  tags,
  locale,
  strong = false,
  onSearch,
  profiles,
}: {
  label: string;
  tags: string[];
  locale: Locale;
  strong?: boolean;
  onSearch: (tag: string) => void;
  profiles: CachedPublicProfile[];
}) {
  if (tags.length === 0) return null;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-black text-slate-500">{label}</span>
        <span className="text-[11px] font-bold text-slate-400">{formatItems(locale, tags.length)}</span>
      </div>
      {tags.length ? (
        <div className="flex flex-wrap gap-2">
          {tags.map((savedTag) => {
            const profile = profiles.find(item => item.tag === normalizePlayerTag(savedTag));
            return (
            <button
              type="button"
              key={savedTag}
              onClick={() => { sendUsageEvent("profile_reopen"); onSearch(savedTag); }}
              title={profile ? `${profileReturnMessages[locale].local}: ${new Date(profile.checkedAt).toLocaleString(numberLocales[locale])}` : undefined}
              className={`min-h-11 rounded-lg px-3 text-xs font-black transition-colors ${
                strong
                  ? "bg-slate-950 text-white hover:bg-blue-700"
                  : "border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:text-blue-700"
              }`}
            >
              {profile ? <span className="block max-w-48 [overflow-wrap:anywhere]">{profile.name} · {profile.trophies.toLocaleString(numberLocales[locale])}</span> : null}
              <span className={profile ? "block text-[10px] opacity-70" : ""}>{savedTag}</span>
            </button>
          ); })}
        </div>
      ) : null}
    </div>
  );
}

function OverviewPanel({
  locale,
  catalog,
  summary,
  history,
  recentState,
  bestModeState,
  storedState,
  brawlerCount,
  onOpenPanel,
}: {
  locale: Locale;
  catalog: CatalogNames;
  summary: RecentBattleSummary;
  history: PlayerHistoryResponse | null;
  recentState: StatState;
  bestModeState: StatState;
  storedState: StatState;
  brawlerCount: number;
  onOpenPanel: (panel: ResultPanel) => void;
}) {
  const copy = getMessages(locale);
  const statusCopy = statStatusMessages[locale];
  const statDetail = (state: StatState, detail: string, none: string) =>
    state === "value" ? detail : state === "none" ? none : statusCopy[state];
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div>
        <div>
          <h2 className="text-lg font-black text-slate-950">{copy.home.overviewTitle}</h2>
          <p className="mt-1 text-sm font-bold leading-6 text-slate-500">
            {copy.home.overviewBody}
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <OverviewMetric
          label={copy.home.recentWinRate}
          value={statValue(recentState, `${summary.winRate}%`)}
          detail={statDetail(recentState, formatBattleRecord(locale, summary.total, summary.wins, summary.defeats), statusCopy.none)}
          onClick={() => onOpenPanel("matches")}
        />
        <OverviewMetric
          label={copy.home.bestMode}
          value={statValue(bestModeState, translateCatalogMode(summary.bestMode, locale, catalog))}
          detail={statDetail(bestModeState, formatWins(locale, summary.maxModeWins), copy.home.dataShort)}
          onClick={() => onOpenPanel("matches")}
        />
        <OverviewMetric
          label={copy.home.ownedBrawlers}
          value={formatItems(locale, brawlerCount)}
          detail={copy.home.gearDetail}
          onClick={() => onOpenPanel("brawlers")}
        />
        <OverviewMetric
          label={copy.home.storedBattles}
          value={statValue(storedState, formatBattles(locale, history?.totalTrackedGames ?? 0))}
          detail={statDetail(storedState, copy.home.accumulates, copy.home.accumulates)}
          onClick={() => onOpenPanel("history")}
        />
      </div>
    </section>
  );
}

function OverviewMetric({
  label,
  value,
  detail,
  onClick,
}: {
  label: string;
  value: ReactNode;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-28 rounded-lg border border-slate-200 bg-slate-50 p-4 text-left transition-colors hover:border-blue-300 hover:bg-blue-50"
    >
      <span className="block text-xs font-black text-slate-500">{label}</span>
      <span className="mt-2 block text-2xl font-black text-slate-950 [overflow-wrap:anywhere]">{value}</span>
      <span className="mt-1 block text-xs font-bold text-slate-500">{detail}</span>
    </button>
  );
}

function SideSummary({
  title,
  value,
  detail,
}: {
  title: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-black text-slate-500">{title}</p>
      <p className="mt-2 text-2xl font-black text-slate-950 [overflow-wrap:anywhere]">{value}</p>
      <p className="mt-1 text-xs font-bold text-slate-500">{detail}</p>
    </div>
  );
}

function EmptyPanel({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <section className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center shadow-sm">
      <h2 className="text-lg font-black text-slate-950">{title}</h2>
      <p className="mt-2 text-sm font-bold leading-6 text-slate-500">{body}</p>
      {action}
    </section>
  );
}

function LoadingPanel({ label, loadingText }: { label: string; loadingText: string }) {
  return (
    <section role="status" aria-live="polite" className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-base font-black text-slate-800">{label} · {loadingText}</h2>
      <div aria-hidden="true" className="mt-4 animate-pulse space-y-3">
        <div className="h-6 w-2/3 rounded-lg bg-slate-100" />
        <div className="h-16 rounded-lg bg-slate-100" />
        <div className="h-16 rounded-lg bg-slate-100" />
      </div>
    </section>
  );
}

function Message({ text, tone }: { text: string; tone: "error" | "notice" }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`mt-4 rounded-lg border px-4 py-3 text-sm font-black shadow-sm ${
        tone === "error"
          ? "border-red-200 bg-red-50 text-red-700"
          : "border-amber-200 bg-amber-50 text-amber-700"
      }`}
    >
      {text}
    </div>
  );
}

function getExternalSkinsForBrawler(
  byBrawler: Record<string, PlayerOwnedSkin[]> | undefined,
  brawlerName: string,
) {
  return byBrawler?.[normalizeBrawlerSkinKey(brawlerName)] ?? [];
}

function normalizeBrawlerSkinKey(value: string) {
  return value
    .toUpperCase()
    .replace(/&/g, "AND")
    .replace(/[^A-Z0-9]+/g, "");
}
