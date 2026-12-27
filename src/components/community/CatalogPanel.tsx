"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { getCommunityMessages } from "../../i18n/communityMessages";
import { getCommunityGuestMessages } from "../../i18n/communityGuestMessages";
import AppLink from "../AppLink";
import CommunityCatalogDiscussion, { type CommunityCatalogTab, type CommunityCatalogPost } from "./CommunityCatalogDiscussion";
import type { SlotProps } from "./CatalogSlot";
import styles from "./community.module.css";

const Editor = dynamic(() => import("./CatalogEditor"));
export type PanelProps = SlotProps & { userId?: string; guest: boolean };
type Batch = { posts: CommunityCatalogPost[]; hasMore: boolean };
type Selection = { tab: CommunityCatalogTab; page: number; version: number };
type Feed = Batch & { selection: Selection; error?: string };

export default function CatalogPanel(props: PanelProps) {
  const { target, locale, recommendationHref, recommendationLabel } = props;
  const [selection, select] = useState<Selection>({
    tab: target.kind === "map" ? "recommendation" : "setup", page: 1, version: 0,
  });
  const { tab, page } = selection;
  const [feed, setFeed] = useState<Feed>();
  const [editor, edit] = useState<string | null>(null);
  const [notice, notify] = useState<"postSent" | "commentSent" | null>(null);
  const [missing, remove] = useState<string | null>(null);
  const copy = getCommunityMessages(locale);
  const scope = { locale, target, tab };
  const ready = feed?.selection === selection;
  const more = !ready && page > 1 && feed?.selection.tab === tab;
  function reset(next: CommunityCatalogTab) {
    edit(null); remove(null); notify(null);
    select(old => ({ tab: next, page: 1, version: old.version + 1 }));
  }
  useEffect(() => {
    if (tab === "recommendation") return;
    const controller = new AbortController();
    const params = new URLSearchParams({ locale, tab, page: String(page) });
    if (target.kind === "map") {
      params.set("mapId", String(target.mapId)); params.set("modeId", target.modeId);
    } else params.set("brawlerId", String(target.brawlerId));
    async function load() {
      try {
        const response = await fetch("/api/community/catalog?" + params, {
          signal: controller.signal, credentials: "same-origin", cache: "no-store",
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (data.locale !== locale || data.tab !== tab || data.target?.kind !== target.kind || !Array.isArray(data.posts) ||
          (target.kind === "map" ? data.target.mapId !== target.mapId || data.target.modeId !== target.modeId
            : data.target.brawlerId !== target.brawlerId)) throw new Error("COMMUNITY_UNAVAILABLE");
        if (!controller.signal.aborted) setFeed(old => ({
          selection, hasMore: data.hasMore, posts: page === 1 ? data.posts : [...old?.posts ?? [], ...data.posts],
        }));
      } catch (error) {
        if (!controller.signal.aborted) setFeed({ selection, posts: [], hasMore: false,
          error: error instanceof Error ? error.message : "COMMUNITY_UNAVAILABLE" });
      }
    }
    void load();
    const restore = (event: PageTransitionEvent) => { if (event.persisted) reset(tab); };
    window.addEventListener("pageshow", restore);
    return () => { controller.abort(); window.removeEventListener("pageshow", restore); };
  }, [selection, page, tab, locale, target]);

  const compose = () => { notify(null); remove(null); edit("new"); };
  function form(id?: string) {
    return <Editor key={id ?? "new"} {...props} tab={tab} postId={id} onCancel={() => edit(null)}
      onSaved={() => { reset(tab); notify(id ? "commentSent" : "postSent"); }}
      onMissing={() => {
        if (id) {
          edit(null); remove(id);
          setFeed(old => old && { ...old, posts: old.posts.filter(post => post.id !== id) });
        }
      }} />;
  }
  return <div className="grid min-w-0 gap-3">
    <CommunityCatalogDiscussion {...scope} onTabChange={reset}
      result={ready && feed.error ? { ...scope, state: "error", error: feed.error }
        : (ready || more) && feed ? { ...scope, state: "ready", posts: feed.posts, hasMore: feed.hasMore, loadingMore: more }
        : { ...scope, state: "loading" }}
      onRetry={() => reset(tab)} onMore={() => select(old => ({ ...old, page: old.page + 1 }))}
      onCompose={editor === "new" ? undefined : compose}
      onComment={id => { notify(null); remove(null); edit(old => old === id ? null : id); }}
      activeComment={missing ? { ...scope, activePostId: missing, error: "NOT_FOUND" }
        : editor && editor !== "new" ? { ...scope, activePostId: editor } : null}
      renderComment={form}
      renderRecommendation={() => recommendationHref && <AppLink href={recommendationHref} prefetch={false}
        className={styles.primary}>{recommendationLabel}</AppLink>} />
    {notice && <p role="status" className={styles.success}>{copy[notice]}</p>}
    {editor === "new" ? <>
      {!props.guest && <button type="button" className={styles.secondary} onClick={() => edit(null)}>{getCommunityGuestMessages(locale).cancel}</button>}
      {form()}
    </> : ready && !!feed.posts.length && !editor &&
      <button type="button" className={styles.secondary} onClick={compose}>{copy.write}</button>}
  </div>;
}
