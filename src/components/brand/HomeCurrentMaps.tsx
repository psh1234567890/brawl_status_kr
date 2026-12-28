"use client";

import Link from "../AppLink";
import { useEffect, useId, useState } from "react";
import { localizedHref, numberLocales, type Locale } from "../../i18n/config";
import { eventRotationMessages } from "../../i18n/eventRotationMessages";
import type { EventRotationResponse, RotationEvent } from "../../types/events";
import { translateCatalogMap, translateCatalogMode, type CatalogNames } from "../../utils/catalogNameLookup";
import { isValidPlayerTag, normalizePlayerTag } from "../../utils/playerTag";
import { useBrowserSearch } from "../../utils/urlState";
import GameModeIcon from "../GameModeIcon";
import { BrandArrow } from "./BrandArt";
import { nextRotationTick } from "../../utils/rotationClock";
import styles from "./HomeCurrentMaps.module.css";

const MODE_DISPLAY_KEYS: Record<string, string> = { brawlArena: "arena", knockout5V5: "knockout5v5" };

// The same public rotation appears both above and below player results.
type Snapshot = { data: EventRotationResponse; refreshAt: number; reuseUntil: number };
let cached: Snapshot | undefined;
let pending: Promise<Snapshot> | undefined;

async function readRotation(): Promise<Snapshot> {
  if (cached && Date.now() < cached.reuseUntil) return cached;
  if (pending) return pending;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12_000);
  pending = fetch("/api/events", { signal: controller.signal }).then(async response => {
    if (!response.ok) throw new Error("rotation unavailable");
    const data: EventRotationResponse = await response.json();
    const fetched = Date.parse(data.fetchedAt);
    if (!Array.isArray(data.active) || !Array.isArray(data.upcoming) || !Number.isFinite(fetched)) {
      throw new Error("invalid rotation");
    }
    const now = Date.now();
    let refreshAt = now + 60_000;
    let reuseUntil = Math.min(now + 30_000, fetched + 300_000);
    for (const event of [...data.active, ...data.upcoming]) {
      const end = Date.parse(event.endTime);
      if (end > now) refreshAt = Math.min(refreshAt, end);
      const start = Date.parse(event.startTime);
      if (start > now) reuseUntil = Math.min(reuseUntil, start);
    }
    cached = { data, refreshAt, reuseUntil: Math.min(refreshAt, reuseUntil) };
    return cached;
  }).finally(() => {
    window.clearTimeout(timeout);
    pending = undefined;
  });
  return pending;
}

export default function HomeCurrentMaps({ locale, catalog, expanded = false }: { locale: Locale; catalog: CatalogNames; expanded?: boolean }) {
  const copy = eventRotationMessages[locale];
  const rotationId = useId();
  const search = useBrowserSearch();
  const requestedTag = normalizePlayerTag(new URLSearchParams(search).get("tag") ?? "");
  const selectedTag = isValidPlayerTag(requestedTag) ? requestedTag : "";
  const eventsHref = localizedHref(locale, "/events") +
    (selectedTag ? `?${new URLSearchParams({ tag: selectedTag })}` : "");
  const [{ data, now, failed: unavailable }, setRotation] = useState<{
    data: EventRotationResponse | null; now: number; failed: boolean;
  }>({ data: null, now: 0, failed: false });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let snapshot: EventRotationResponse | null = null;
    let loading = false;
    let disposed = false;
    let failed = false;
    let timer: number | undefined;
    let refreshAt = 0;

    async function refresh() {
      loading = true;
      try {
        const current = await readRotation();
        snapshot = current.data;
        refreshAt = current.refreshAt;
        failed = false;
      } catch {
        failed = true;
        refreshAt = Date.now() + 60_000;
      } finally {
        loading = false;
        if (!disposed) tick();
      }
    }

    function tick() {
      window.clearTimeout(timer);
      if (disposed || document.visibilityState === "hidden") return;
      const current = Date.now();
      const stale = snapshot && current - Date.parse(snapshot.fetchedAt) > 300_000;
      setRotation({ data: snapshot, now: current, failed: failed && (!snapshot || !!stale) });
      if (!loading && current >= refreshAt) void refresh();
      const update = snapshot ? nextRotationTick(snapshot, current) : Infinity;
      const due = Math.min(loading ? Infinity : refreshAt, update);
      if (Number.isFinite(due)) timer = window.setTimeout(tick, Math.max(1, due - current));
    }

    timer = window.setTimeout(tick, 0);
    document.addEventListener("visibilitychange", tick);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [attempt]);

  const tooOld = Boolean(data && now && now - Date.parse(data.fetchedAt) > 300_000);
  const active = data && !tooOld && now
    ? [...data.active, ...data.upcoming].filter(event => Date.parse(event.startTime) <= now && now < Date.parse(event.endTime)) : [];
  const upcoming = data && !tooOld && now ? data.upcoming.filter(event => Date.parse(event.startTime) > now) : [];
  const failed = unavailable || tooOld;
  const loading = !data && !failed;
  const justExpired = Boolean(data?.active.length && !active.length);

  function cards(events: RotationEvent[], future = false) {
    return <div className={expanded ? styles.grid : styles.rail}>
      {events.map((event, index) => {
        const modeKey = MODE_DISPLAY_KEYS[event.mode] ?? event.mode;
        const mode = translateCatalogMode(modeKey, locale, catalog);
        const map = translateCatalogMap(event.map, catalog);
        const timeId = [rotationId, future ? "upcoming" : "active", index].join("-");
        const time = future
          ? new Intl.DateTimeFormat(numberLocales[locale], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(event.startTime))
          : remainingTime(Date.parse(event.endTime) - now, locale);
        const params = new URLSearchParams({ map: event.map, gameMode: event.mode });
        if (selectedTag) params.set("tag", selectedTag);
        const href = `${localizedHref(locale, "/meta")}?${params}`;
        return <Link key={`${event.slotId}-${event.mapId}-${event.startTime}`} href={href} className={styles.card} aria-describedby={timeId} aria-label={`${mode} · ${map} · ${copy.recommendation}`}>
          <span className={styles.mode}><GameModeIcon mode={translateCatalogMode(modeKey, "en", { modes: [catalog.englishModes] })} size={20} /><span>{mode}</span></span>
          <strong>{map}</strong>
          <span className={styles.bottom}>
            <time
              id={future ? timeId : undefined}
              className={future ? undefined : styles.remaining}
              dateTime={future ? event.startTime : event.endTime}
              aria-hidden={future ? undefined : true}
            >
              {time}
            </time>
            {!future && <span id={timeId} className="sr-only">{copy.endsIn.replace("{time}", time)}</span>}
          </span>
          <span className={styles.recommendation}><span>{copy.recommendation}</span><BrandArrow size={14} /></span>
        </Link>;
      })}
    </div>;
  }

  return <section id="current-maps" tabIndex={-1} className={styles.rotation} aria-label={copy.title} data-testid="current-maps">
    <div className={styles.heading}>
      <h2><span aria-hidden="true" className={styles.liveDot} />{copy.title}</h2>
      {!expanded && <Link href={eventsHref}>{copy.allEvents}<BrandArrow size={14} /></Link>}
    </div>
    {active.length ? cards(active) : <div className={styles.message} role="status">
      <span>{failed ? copy.unavailable : loading ? copy.loading : justExpired ? copy.refreshing : copy.empty}</span>
      {failed && <button type="button" onClick={() => setAttempt(value => value + 1)}>{copy.retry}</button>}
    </div>}
    {expanded && upcoming.length > 0 && <><h2 className={styles.upcoming}>{copy.upcoming}</h2>{cards(upcoming, true)}</>}
  </section>;
}

function remainingTime(milliseconds: number, locale: Locale) {
  const minutes = Math.max(1, Math.ceil(milliseconds / 60_000));
  const hours = Math.floor(minutes / 60);
  const minutePart = minutes % 60;
  const format = (value: number, unit: "hour" | "minute") => new Intl.NumberFormat(numberLocales[locale], { style: "unit", unit, unitDisplay: "narrow" }).format(value);
  return [hours ? format(hours, "hour") : "", minutePart ? format(minutePart, "minute") : ""].filter(Boolean).join(" ");
}
