"use client";

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type {
  BattleLogResponse,
  PlayerData,
  PlayerDbStats,
  PlayerHistoryResponse,
  PlayerSearchSummary,
  PlayerSkinInventoryResponse,
  PlayerSkinInventoryStatus,
} from "../types/brawl";
import { isValidPlayerTag, normalizePlayerTag } from "../utils/playerTag";
import { sendUsageEvent, trackProductAction } from "../utils/clientUsage";
import {
  buildOfficialSkinInventory,
  mergeSkinInventories,
} from "../utils/playerSkinInventory";
import {
  readPlayerSkinCache,
  writePlayerSkinCache,
} from "../utils/playerSkinCache";
import type { Locale } from "../i18n/config";
import { getComponentMessages } from "../i18n/componentMessages";
import type { LoadStatus } from "../utils/statStatus";

const invalidPlayerTagMessage: Record<Locale, string> = {
  ko: "플레이어 태그 형식을 확인해 주세요.",
  en: "Check the player tag format.",
  ja: "プレイヤータグの形式を確認してください。",
  "pt-br": "Confira o formato da tag do jogador.",
  es: "Comprueba el formato de la etiqueta de jugador.",
  tr: "Oyuncu etiketi biçimini kontrol et.",
  de: "Prüfe das Format des Spieler-Tags.",
  fr: "Vérifiez le format du tag joueur.",
  it: "Controlla il formato del tag giocatore.",
  ru: "Проверьте формат тега игрока.",
};

const RECENT_TAGS_KEY = "recentTags";
const FAVORITE_TAGS_KEY = "favoriteTags";
const EMPTY_STORED_TAGS = "[]";
const RECENT_TAGS_CHANGED_EVENT = "recentTagsChanged";
const FAVORITE_TAGS_CHANGED_EVENT = "favoriteTagsChanged";

function getStoredTagsSnapshot(key: string) {
  if (typeof window === "undefined") return EMPTY_STORED_TAGS;
  try {
    return window.localStorage.getItem(key) ?? EMPTY_STORED_TAGS;
  } catch {
    return EMPTY_STORED_TAGS;
  }
}

function persistStoredTags(key: string, tags: string[], eventName: string) {
  try {
    window.localStorage.setItem(key, JSON.stringify(tags));
    window.dispatchEvent(new Event(eventName));
    return true;
  } catch {
    // Storage denial must not turn a successful public lookup into an error.
  }
  return false;
}

function subscribeStoredTags(eventName: string, onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(eventName, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(eventName, onStoreChange);
  };
}

function parseStoredTags(snapshot: string) {
  try {
    const value = JSON.parse(snapshot) as unknown;
    return Array.isArray(value)
      ? value.filter((tag): tag is string => typeof tag === "string")
      : [];
  } catch {
    return [];
  }
}

async function fetchJson<T>(
  url: string,
  init: RequestInit | undefined,
  fallbackError: string,
  useServerError: boolean,
) {
  const response = await fetch(url, init);
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(useServerError ? data.error ?? fallbackError : fallbackError);
  }
  return data;
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

function readCachedSupplementalInventory(tag: string) {
  try {
    return readPlayerSkinCache(window.localStorage, tag);
  } catch {
    return null;
  }
}

function writeCachedSupplementalInventory(
  tag: string,
  inventory: PlayerSkinInventoryResponse,
) {
  if (inventory.coverage !== "owned" || inventory.supplementalStatus !== "ready") return;
  try {
    writePlayerSkinCache(window.localStorage, tag, inventory);
  } catch {
    // Browser storage can be unavailable or full. The live result still works without it.
  }
}

export function usePlayerSearch(locale: Locale = "ko") {
  const copy = getComponentMessages(locale).searchErrors;
  const [tag, setTag] = useState("");
  const [playerData, setPlayerData] = useState<PlayerData | null>(null);
  const [battleLog, setBattleLog] = useState<BattleLogResponse | null>(null);
  const [dbStats, setDbStats] = useState<PlayerDbStats | null>(null);
  const [playerHistory, setPlayerHistory] = useState<PlayerHistoryResponse | null>(null);
  const [skinInventory, setSkinInventory] = useState<PlayerSkinInventoryResponse | null>(null);
  const [skinInventoryStatus, setSkinInventoryStatus] = useState<PlayerSkinInventoryStatus>("idle");
  const [skinInventoryError, setSkinInventoryError] = useState("");
  const [loadingTag, setLoadingTag] = useState<string | null>(null);
  // The battle log and the stored summary load after the profile, so each keeps its own outcome.
  const [battleStatus, setBattleStatus] = useState<LoadStatus>("idle");
  const [summaryStatus, setSummaryStatus] = useState<LoadStatus>("idle");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const activeRequest = useRef<AbortController | null>(null);
  const skinRequest = useRef<AbortController | null>(null);
  const requestSequence = useRef(0);
  const skinRequestSequence = useRef(0);

  const cancelRequests = useCallback(() => {
    requestSequence.current += 1;
    skinRequestSequence.current += 1;
    activeRequest.current?.abort();
    skinRequest.current?.abort();
  }, []);

  const resetSearch = useCallback(() => {
    cancelRequests();
    setTag("");
    setPlayerData(null);
    setBattleLog(null);
    setDbStats(null);
    setPlayerHistory(null);
    setSkinInventory(null);
    setSkinInventoryStatus("idle");
    setSkinInventoryError("");
    setLoadingTag(null);
    setBattleStatus("idle");
    setSummaryStatus("idle");
    setError("");
    setNotice("");
  }, [cancelRequests]);

  const addNotice = useCallback((message: string) =>
    setNotice((current) => current.includes(message) ? current : [current, message].filter(Boolean).join(" ")), []);

  const requestBattles = useCallback((safeTag: string, signal: AbortSignal) =>
    // Attach a rejection handler immediately so a fast failure cannot be unhandled.
    fetchJson<BattleLogResponse>(
      `/api/player/matches?tag=${safeTag}`,
      { method: "POST", signal },
      copy.dataLoad,
      locale === "ko",
    ).then(
      (value) => ({ status: "fulfilled" as const, value }),
      (reason: unknown) => ({ status: "rejected" as const, reason }),
    ), [copy, locale]);

  // Only an unresolved save for this hook and tag may be shared. A new profile
  // lookup still counts, and a completed save never masks the next battle.
  const pendingBattle = useRef<{
    tag: string; controller: AbortController; result: ReturnType<typeof requestBattles>;
  } | null>(null);

  const loadSummary = useCallback((safeTag: string, signal: AbortSignal, isCurrent: () => boolean) => {
    void fetchJson<PlayerSearchSummary>(
      `/api/player/summary?tag=${safeTag}`,
      { signal },
      copy.dataLoad,
      locale === "ko",
    ).then(
      ({ stats, history }) => {
        if (!isCurrent()) return;
        setDbStats(stats);
        setPlayerHistory(history);
        setSummaryStatus("ready");
      },
      (reason) => {
        if (!isCurrent() || isAbortError(reason)) return;
        setSummaryStatus("failed");
        addNotice(copy.statsNotice);
      },
    );
  }, [addNotice, copy, locale]);

  // DB summaries must follow persistence so this search's newly saved battles are included in the same view.
  const followBattleStats = useCallback((
    battleResult: ReturnType<typeof requestBattles>,
    safeTag: string,
    signal: AbortSignal,
    isCurrent: () => boolean,
  ) => {
    void battleResult.then((result) => {
      if (!isCurrent()) return;
      if (result.status === "fulfilled") {
        setBattleLog(result.value);
        setBattleStatus("ready");
        if (result.value.dataFreshness?.status === "stale") addNotice(copy.staleNotice);
        if (result.value.storageStatus === "unavailable") addNotice(copy.saveNotice);
      } else if (isAbortError(result.reason)) {
        return;
      } else {
        setBattleStatus("failed");
        addNotice(copy.battleNotice);
      }
      loadSummary(safeTag, signal, isCurrent);
    });
  }, [addNotice, copy, loadSummary]);

  const recentSnapshot = useSyncExternalStore(
    (onStoreChange) => subscribeStoredTags(RECENT_TAGS_CHANGED_EVENT, onStoreChange),
    () => getStoredTagsSnapshot(RECENT_TAGS_KEY),
    () => EMPTY_STORED_TAGS,
  );
  const favoriteSnapshot = useSyncExternalStore(
    (onStoreChange) => subscribeStoredTags(FAVORITE_TAGS_CHANGED_EVENT, onStoreChange),
    () => getStoredTagsSnapshot(FAVORITE_TAGS_KEY),
    () => EMPTY_STORED_TAGS,
  );
  const recentSearches = useMemo(() => parseStoredTags(recentSnapshot), [recentSnapshot]);
  const favoriteSearches = useMemo(() => parseStoredTags(favoriteSnapshot), [favoriteSnapshot]);

  const handleSearch = useCallback(
    async (searchTag?: string) => {
      const targetTag = normalizePlayerTag(searchTag ?? tag);
      if (!targetTag) {
        setError(copy.enterTag);
        return;
      }
      if (!isValidPlayerTag(targetTag)) {
        setError(invalidPlayerTagMessage[locale]);
        return;
      }

      const pending = pendingBattle.current;
      const shared = pending?.tag === targetTag && !pending.controller.signal.aborted ? pending : null;
      if (!shared) activeRequest.current?.abort();
      skinRequest.current?.abort();
      skinRequestSequence.current += 1;
      const controller = shared?.controller ?? new AbortController();
      activeRequest.current = controller;
      const sequence = requestSequence.current + 1;
      requestSequence.current = sequence;
      const isCurrent = () => requestSequence.current === sequence;
      const safeTag = encodeURIComponent(targetTag);

      setTag(targetTag);
      setLoadingTag(targetTag);
      setBattleStatus("loading");
      setSummaryStatus("loading");
      setError("");
      setNotice("");
      setPlayerData(null);
      setBattleLog(null);
      setDbStats(null);
      setPlayerHistory(null);
      setSkinInventory(null);
      setSkinInventoryStatus("idle");
      setSkinInventoryError("");

      // Start both calls together, but do not block profile rendering on battle persistence.
      const battleResult = shared?.result ?? requestBattles(safeTag, controller.signal);
      if (!shared) {
        pendingBattle.current = { tag: targetTag, controller, result: battleResult };
        // requestBattles settles both success and failure as a result object.
        void battleResult.then(() => {
          if (pendingBattle.current?.result === battleResult) pendingBattle.current = null;
        });
      }

      try {
        const profile = await fetchJson<PlayerData>(
          `/api/player?tag=${safeTag}`,
          { signal: controller.signal },
          copy.dataLoad,
          locale === "ko",
        );
        if (!isCurrent()) return;

        setPlayerData(profile);
        trackProductAction("search");
        setLoadingTag(null);
        const updatedRecent = [
          targetTag,
          ...recentSearches.filter((recentTag) => recentTag !== targetTag),
        ].slice(0, 5);
        persistStoredTags(RECENT_TAGS_KEY, updatedRecent, RECENT_TAGS_CHANGED_EVENT);

        if (profile.dataFreshness?.status === "stale") addNotice(copy.staleNotice);

        // Render the profile immediately; the battle log and summaries fill in behind it.
        followBattleStats(battleResult, safeTag, controller.signal, isCurrent);
      } catch (requestError) {
        if (!isAbortError(requestError) && isCurrent()) {
          controller.abort();
          setBattleStatus("idle");
          setSummaryStatus("idle");
          setSkinInventoryStatus("idle");
          setSkinInventoryError("");
          setError(
            requestError instanceof Error
              ? requestError.message
              : copy.serverConnection,
          );
        }
      } finally {
        if (isCurrent()) setLoadingTag(null);
      }
    },
    [addNotice, copy, followBattleStats, locale, recentSearches, requestBattles, tag],
  );

  /** Reloads the battle log and summaries for the displayed player without hiding the profile. */
  const retryStats = useCallback(() => {
    const targetTag = normalizePlayerTag(playerData?.tag ?? "");
    if (!isValidPlayerTag(targetTag)) return;

    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    const sequence = requestSequence.current + 1;
    requestSequence.current = sequence;
    const safeTag = encodeURIComponent(targetTag);

    const isCurrent = () => requestSequence.current === sequence;
    const clearNotice = (...messages: string[]) => setNotice((current) =>
      messages.reduce((text, message) => text.replace(message, ""), current).replace(/\s+/g, " ").trim());

    setSummaryStatus("loading");
    if (battleStatus === "ready") {
      // The battle log is already saved and on screen; only the summary is missing.
      clearNotice(copy.statsNotice);
      loadSummary(safeTag, controller.signal, isCurrent);
      return;
    }
    clearNotice(copy.battleNotice, copy.statsNotice);
    setBattleStatus("loading");
    followBattleStats(requestBattles(safeTag, controller.signal), safeTag, controller.signal, isCurrent);
  }, [battleStatus, copy, followBattleStats, loadSummary, playerData, requestBattles]);

  const loadSkinInventory = useCallback(async () => {
    const targetTag = normalizePlayerTag(playerData?.tag ?? "");
    if (!targetTag || !playerData) return;

    skinRequest.current?.abort();
    const controller = new AbortController();
    skinRequest.current = controller;
    const sequence = skinRequestSequence.current + 1;
    skinRequestSequence.current = sequence;
    const isCurrent = () => skinRequestSequence.current === sequence;

    const official = buildOfficialSkinInventory(playerData, targetTag);
    const cached = readCachedSupplementalInventory(targetTag);
    const baseline = cached ? mergeSkinInventories(official, cached) : official;
    setSkinInventory(baseline);
    setSkinInventoryStatus("loading");
    setSkinInventoryError("");

    try {
      const response = await fetch(
        `/api/player/skins?tag=${encodeURIComponent(targetTag)}&supplemental=1`,
        { signal: controller.signal },
      );
      if (response.status === 204) {
        if (!isCurrent()) return;
        setSkinInventory(baseline);
        setSkinInventoryStatus("ready");
        return;
      }
      const data = (await response.json().catch(() => ({}))) as PlayerSkinInventoryResponse & {
        error?: string;
      };
      if (!response.ok) {
        if (!isCurrent()) return;
        setSkinInventory(
          cached
            ? mergeSkinInventories(official, cached)
            : { ...official, supplementalStatus: "unavailable" },
        );
        setSkinInventoryStatus("ready");
        return;
      }
      if (!isCurrent()) return;
      writeCachedSupplementalInventory(targetTag, data);
      setSkinInventory(mergeSkinInventories(official, data));
      setSkinInventoryStatus("ready");
    } catch (skinError) {
      if (isAbortError(skinError) || !isCurrent()) return;
      setSkinInventory(
        cached
          ? mergeSkinInventories(official, cached)
          : { ...official, supplementalStatus: "unavailable" },
      );
      setSkinInventoryStatus("ready");
    }
  }, [playerData]);

  const toggleFavorite = useCallback(
    (target?: string) => {
      const targetTag = normalizePlayerTag(target ?? tag);
      if (!isValidPlayerTag(targetTag)) return;

      const nextFavorites = favoriteSearches.includes(targetTag)
        ? favoriteSearches.filter((favoriteTag) => favoriteTag !== targetTag)
        : [targetTag, ...favoriteSearches.filter((favoriteTag) => favoriteTag !== targetTag)].slice(0, 12);

      if (persistStoredTags(FAVORITE_TAGS_KEY, nextFavorites, FAVORITE_TAGS_CHANGED_EVENT)) {
        sendUsageEvent(favoriteSearches.includes(targetTag) ? "profile_unsave" : "profile_save");
      }
    },
    [favoriteSearches, tag],
  );

  return {
    tag,
    setTag,
    playerData,
    battleLog,
    dbStats,
    playerHistory,
    skinInventory,
    skinInventoryStatus,
    skinInventoryError,
    loading: loadingTag !== null,
    loadingTag,
    battleStatus,
    summaryStatus,
    error,
    notice,
    recentSearches,
    favoriteSearches,
    handleSearch,
    retryStats,
    resetSearch,
    loadSkinInventory,
    toggleFavorite,
  };
}
