"use client";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { getCommunityCatalogMessages } from "../../i18n/communityCatalogMessages";
import { getCommunityEngagementMessages } from "../../i18n/communityEngagementMessages";
import { communityGuestError } from "../../i18n/communityGuestMessages";
import { getCommunityListingMessages, guestLabels } from "../../i18n/communityListingMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import { localizedHref, numberLocales, type Locale } from "../../i18n/config";
import { isCommunityId, type CommunityEntry } from "../../utils/community";
import AppLink from "../AppLink";
import styles from "./CommunityCatalogDiscussion.module.css";

const mapTabs = ["recommendation", "team", "guide", "opinion"] as const;
const brawlerTabs = ["setup", "discussion", "counter"] as const;
export type CommunityCatalogTab = (typeof mapTabs)[number] | (typeof brawlerTabs)[number];
export type CommunityCatalogTarget =
  | { kind: "map"; mapId: number; modeId: string }
  | { kind: "brawler"; brawlerId: number };

type Scope = { locale: Locale; target: CommunityCatalogTarget; tab: CommunityCatalogTab };
export type CommunityCatalogPost =
  Pick<CommunityEntry, "id" | "title" | "category" | "authorType" | "alias" | "status" | "commentCount" | "createdAt">
  & { patchState: "current" | "previous" | "unknown" };

export type CommunityCatalogResult = Scope & (
  | { state: "loading" }
  | { state: "ready"; posts: readonly CommunityCatalogPost[]; hasMore: boolean; loadingMore?: boolean }
  | { state: "error"; error: string }
);

export type CommunityCatalogComment = Scope & { activePostId: string; error?: string };

export type CommunityCatalogDiscussionProps = Scope & {
  result?: CommunityCatalogResult | null;
  activeComment?: CommunityCatalogComment | null;
  onTabChange: (tab: CommunityCatalogTab) => void;
  onRetry?: () => void;
  onMore?: () => void;
  onComment?: (id: string) => void;
  onCompose?: (tab: CommunityCatalogTab) => void;
  onSignIn?: (reason: "LOGIN_REQUIRED" | "ONBOARDING_REQUIRED") => void;
  renderComment?: (id: string) => ReactNode;
  renderRecommendation?: () => ReactNode;
};

function scopeKey({ locale, target, tab }: Scope) {
  const catalogId = target.kind === "map" ? [target.mapId, target.modeId] : [target.brawlerId];
  return JSON.stringify([locale, target.kind, ...catalogId, tab]);
}

function requiresSignIn(error: string): error is "LOGIN_REQUIRED" | "ONBOARDING_REQUIRED" {
  return error === "LOGIN_REQUIRED" || error === "ONBOARDING_REQUIRED";
}

export default function CommunityCatalogDiscussion({
  locale, target, tab, result, activeComment, onTabChange, onRetry, onMore, onComment, onCompose, onSignIn,
  renderComment, renderRecommendation,
}: CommunityCatalogDiscussionProps) {
  const id = useId();
  const tabs: readonly CommunityCatalogTab[] = target.kind === "map" ? mapTabs : brawlerTabs;
  const selected = tabs.includes(tab) ? tab : tabs[0];
  const key = scopeKey({ locale, target, tab: selected });
  const [focused, setFocused] = useState<CommunityCatalogTab | null>(null);
  const focusTab = focused && tabs.includes(focused) ? focused : selected;
  const copy = getCommunityCatalogMessages(locale);
  const listing = getCommunityListingMessages(locale);
  const board = getCommunityMessages(locale);
  const engagement = getCommunityEngagementMessages(locale);
  const current = result && scopeKey(result) === key ? result : null;
  const comment = activeComment && scopeKey(activeComment) === key ? activeComment : null;
  const removedId = comment?.error === "NOT_FOUND" ? comment.activePostId : undefined;
  const ready = current?.state === "ready" ? current : null;
  // Pagination can repeat an ID. The latest summary in the page data determines its visibility.
  const posts = ready ? [...new Map(ready.posts.map(post => [post.id, post])).values()]
    .filter(post => post.status === "published" && post.id !== removedId && isCommunityId(post.id)) : [];
  const useRecommendation = selected === "recommendation" && Boolean(renderRecommendation);
  const sectionLabel = target.kind === "map" ? copy.mapCommunity : copy.brawlerCommunity;
  const number = new Intl.NumberFormat(numberLocales[locale]);

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, option: CommunityCatalogTab) {
    const index = tabs.indexOf(option);
    let next: number;
    switch (event.key) {
      case "ArrowRight": next = (index + 1) % tabs.length; break;
      case "ArrowLeft": next = (index + tabs.length - 1) % tabs.length; break;
      case "Home": next = 0; break;
      case "End": next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    document.getElementById(id + "-tab-" + tabs[next])?.focus();
  }

  function problem(error: string, retry?: () => void) {
    const auth = requiresSignIn(error);
    const message = error === "INVALID_BODY" ? copy.invalidTarget
      : error === "NOT_FOUND" ? engagement.noLongerPublic
      : error === "LOGIN_REQUIRED" ? board.login
      : error === "ONBOARDING_REQUIRED" ? board.onboarding
      : communityGuestError(locale, error);
    if (auth && onSignIn) return (
      <div className={styles.feedback} role="alert">
        <button type="button" onClick={() => onSignIn(error)}>{message}</button>
      </div>
    );
    return (
      <div className={styles.feedback}>
        <p role="alert" className={styles.error}>{message}</p>
        {!auth && retry && error !== "INVALID_BODY" && error !== "NOT_FOUND" && (
          <button type="button" onClick={retry}>{listing.retry}</button>
        )}
      </div>
    );
  }

  function postItem(post: CommunityCatalogPost) {
    const inline = target.kind === "map" && Boolean(onComment && renderComment);
    const open = inline && comment?.activePostId === post.id;
    const editor = id + "-editor-" + post.id;
    const trigger = editor + "-trigger";
    return (
      <li className={styles.post} key={post.id}>
        <div className={styles.summary}>
          <div className={styles.text}>
            <AppLink className={styles.link} prefetch={false} href={localizedHref(locale, "/community/" + post.id)}>
              {post.title}
            </AppLink>
            <div className={styles.meta}>
              <span>{listing[post.category ?? "free"]}</span>
              <span>{board.author} <bdi>{post.alias}</bdi></span>
              {post.authorType === "guest" && <span className={styles.badge}>{guestLabels[locale]}</span>}
              <span>{board.comments} {number.format(post.commentCount)}</span>
              {post.patchState === "previous" && <span className={styles.patch}>{copy.previous}</span>}
            </div>
          </div>
          {inline && (
            <button type="button" id={trigger} aria-expanded={open} aria-controls={editor}
              onClick={() => onComment?.(post.id)}>{open ? listing.close : copy.writeComment}</button>
          )}
        </div>
        {inline && (
          <div id={editor} className={styles.editor} hidden={!open}
            onKeyDown={event => {
              if (event.key !== "Escape" || event.defaultPrevented) return;
              event.preventDefault();
              document.getElementById(trigger)?.focus();
              onComment?.(post.id);
            }}>
            {open && comment?.error && problem(comment.error)}
            {open && (!comment?.error || !requiresSignIn(comment.error)) && renderComment?.(post.id)}
          </div>
        )}
      </li>
    );
  }

  return (
    <section className={styles.section} aria-labelledby={id + "-heading"}>
      <h2 id={id + "-heading"}>{sectionLabel}</h2>
      <div className={styles.tabs} role="tablist" aria-labelledby={id + "-heading"}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null); }}>
        {tabs.map(option => (
          <button key={option} type="button" role="tab" aria-selected={option === selected}
            id={id + "-tab-" + option} aria-controls={id + "-panel-" + option}
            tabIndex={option === focusTab ? 0 : -1}
            onFocus={() => setFocused(option)} onKeyDown={event => moveFocus(event, option)}
            onClick={() => { if (option !== selected) onTabChange(option); }}>{copy[option]}</button>
        ))}
      </div>
      {tabs.map(option => (
        <div key={option === selected ? key : option} id={id + "-panel-" + option}
          className={styles.panel} role="tabpanel" aria-labelledby={id + "-tab-" + option}
          hidden={option !== selected} tabIndex={0}>
          {option === selected && (useRecommendation ? renderRecommendation?.() : (
            <>
              {(!current || current.state === "loading") && <p role="status">{board.loading}</p>}
              {current?.state === "error" && problem(current.error, onRetry)}
              {removedId && current?.state !== "error" && problem("NOT_FOUND")}
              {ready && (posts.length ? (
                <ul className={styles.posts} role="list">{posts.map(postItem)}</ul>
              ) : (
                <div className={styles.feedback}>
                  <p role="status">{copy.empty}</p>
                  {!ready.hasMore && onCompose && (
                    <button type="button" onClick={() => onCompose(selected)}>{copy.writeFirst}</button>
                  )}
                </div>
              ))}
              {ready?.hasMore && onMore && (
                <div className={styles.feedback}>
                  <button type="button" onClick={onMore} disabled={ready.loadingMore}>{board.more}</button>
                  {ready.loadingMore && <p role="status">{board.loading}</p>}
                </div>
              )}
            </>
          ))}
        </div>
      ))}
    </section>
  );
}
