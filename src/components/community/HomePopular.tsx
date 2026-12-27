"use client";

import { useEffect, useState } from "react";
import type { Locale } from "../../i18n/config";
import CommunityPopularPosts, { type CommunityPopularPeriod, type CommunityPopularPost } from "./CommunityPopularPosts";

type Feed = { key: string; posts: CommunityPopularPost[]; failed: boolean };

export default function HomePopular({ locale }: { locale: Locale }) {
  const [period, setPeriod] = useState<CommunityPopularPeriod>("week");
  const [revision, setRevision] = useState(0);
  const [feed, setFeed] = useState<Feed | null>(null);
  const key = locale + ":" + period + ":" + revision;
  const retry = () => setRevision(value => value + 1);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    async function load() {
      try {
        const response = await fetch("/api/community/popular?" + new URLSearchParams({ locale, period }),
          { cache: "no-store", credentials: "same-origin", signal });
        if (!response.ok) throw new Error("COMMUNITY_UNAVAILABLE");
        const value = await response.json();
        if (value.locale !== locale || value.period !== period || !Array.isArray(value.posts)) throw new Error("INVALID_FEED");
        if (!signal.aborted) setFeed({ key, posts: value.posts, failed: false });
      } catch {
        if (!signal.aborted) setFeed({ key, posts: [], failed: true });
      }
    }
    void load();
    const restore = (event: PageTransitionEvent) => { if (event.persisted) retry(); };
    window.addEventListener("pageshow", restore);
    return () => {
      controller.abort();
      window.removeEventListener("pageshow", restore);
    };
  }, [locale, period, key]);
  const current = feed?.key === key ? feed : null;
  return <CommunityPopularPosts locale={locale} period={period} posts={current?.posts ?? []}
    state={!current ? "loading" : current.failed ? "error" : "ready"} onPeriodChange={setPeriod} onRetry={retry} />;
}
