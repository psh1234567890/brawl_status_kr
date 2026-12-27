"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { getCommunityMemberMessages } from "../../i18n/communityMemberMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import { localizedHref, numberLocales, type Locale } from "../../i18n/config";
import { isCommunityId, type CommunityStatus } from "../../utils/community";
import AppLink from "../AppLink";
import type { CommunityListingPost } from "./CommunityListing";
import CommunityMemberProblem, { type CommunityMemberActionResult, type CommunityMemberRecovery } from "./CommunityMemberProblem";
import styles from "./CommunityMember.module.css";

const tabs = ["posts", "comments", "bookmarks", "blocked", "notifications"] as const;
export type CommunityMemberTab = (typeof tabs)[number];
type PostSummary = Pick<CommunityListingPost, "id" | "title" | "createdAt" | "status">;
type PostReference = {
  postId: string;
  // An absent status does not confirm that the original post is public.
  postStatus?: CommunityStatus;
};
export type CommunityMemberComment = PostReference & {
  id: string; body: string; createdAt: string; status: CommunityStatus;
};
export type CommunityMemberNotification = PostReference & {
  id: string; kind: "reply" | "notice"; createdAt: string; read: boolean;
};
export type CommunityNotificationPreferences = { reply: boolean; notice: boolean };
type BlockedProfile = { publicId: string; nickname: string };

type ReadyActivity = { state: "ready"; hasMore: boolean; loadingMore?: boolean } & (
  | { tab: "posts" | "bookmarks"; items: readonly PostSummary[] }
  | { tab: "comments"; items: readonly CommunityMemberComment[] }
  | { tab: "blocked"; items: readonly BlockedProfile[] }
  | { tab: "notifications"; items: readonly CommunityMemberNotification[];
      unreadCount: number; preferences: CommunityNotificationPreferences }
);

export type CommunityMemberActivityResult = { locale: Locale; scopeVersion: number } & (
  | { tab: CommunityMemberTab; state: "loading" }
  | { tab: CommunityMemberTab; state: "error"; error: string }
  | ReadyActivity
);

export type CommunityMemberActivityProps = CommunityMemberRecovery & {
  locale: Locale;
  scopeVersion: number;
  tab: CommunityMemberTab;
  result?: CommunityMemberActivityResult | null;
  onTabChange: (tab: CommunityMemberTab) => void;
  onMore?: () => void;
  onUnblock?: (publicId: string) => Promise<CommunityMemberActionResult>;
  onRead?: (notificationId: string) => Promise<CommunityMemberActionResult>;
  onPreferenceChange?: (preferences: CommunityNotificationPreferences) => Promise<CommunityMemberActionResult>;
};

export default function CommunityMemberActivity(props: CommunityMemberActivityProps) {
  const { locale, tab, scopeVersion, result, onTabChange, onRetry, onSignIn } = props;
  const id = useId();
  const [focused, setFocused] = useState<CommunityMemberTab | null>(null);
  const copy = getCommunityMemberMessages(locale);
  const board = getCommunityMessages(locale);
  const labels = { posts: copy.posts, comments: copy.comments, bookmarks: copy.bookmarks,
    blocked: copy.blocked, notifications: copy.notifications };
  const current = result?.locale === locale && result.scopeVersion === scopeVersion && result.tab === tab ? result : null;

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, option: CommunityMemberTab) {
    const index = tabs.indexOf(option);
    let target: number;
    switch (event.key) {
      case "ArrowLeft": target = (index + tabs.length - 1) % tabs.length; break;
      case "ArrowRight": target = (index + 1) % tabs.length; break;
      case "Home": target = 0; break;
      case "End": target = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    document.getElementById(id + "-tab-" + tabs[target])?.focus();
  }

  return (
    <section className={styles.section} aria-labelledby={id + "-heading"}>
      <h2 id={id + "-heading"}>{copy.activity}</h2>
      <div className={styles.controls} role="tablist" aria-labelledby={id + "-heading"}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null); }}>
        {tabs.map(option => (
          <button key={option} type="button" role="tab" id={id + "-tab-" + option} aria-controls={id + "-panel-" + option}
            aria-selected={option === tab} tabIndex={(focused ?? tab) === option ? 0 : -1}
            onFocus={() => setFocused(option)} onKeyDown={event => moveFocus(event, option)}
            onClick={() => { if (option !== tab) onTabChange(option); }}>{labels[option]}</button>
        ))}
      </div>
      {tabs.map(option => (
        <div key={option} role="tabpanel" id={id + "-panel-" + option} aria-labelledby={id + "-tab-" + option}
          className={styles.panel} hidden={option !== tab} tabIndex={0}>
          {option === tab && (
            <>
              {(!current || current.state === "loading") && <p role="status">{board.loading}</p>}
              {current?.state === "error" && <CommunityMemberProblem locale={locale} error={current.error} onRetry={onRetry} onSignIn={onSignIn} />}
              {current?.state === "ready" && <ActivityItems key={locale + ":" + scopeVersion + ":" + tab} {...props} current={current} />}
            </>
          )}
        </div>
      ))}
    </section>
  );
}

function ActivityItems({
  locale, current, onMore, onRead, onUnblock, onPreferenceChange, onRetry, onSignIn,
}: Omit<CommunityMemberActivityProps, "result"> & { current: ReadyActivity }) {
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const [markedRead, setMarkedRead] = useState<ReadonlySet<string>>(() => new Set());
  const [preferencesOverride, setPreferencesOverride] = useState<{
    source: string; value: CommunityNotificationPreferences;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const copy = getCommunityMemberMessages(locale);
  const board = getCommunityMessages(locale);
  const date = new Intl.DateTimeFormat(numberLocales[locale], { dateStyle: "medium", timeStyle: "short" });
  const busy = pending || current.loadingMore;
  const canMutate = !busy && error !== "LOGIN_REQUIRED" && error !== "ONBOARDING_REQUIRED";

  function remove(id: string) {
    setRemoved(items => new Set(items).add(id));
  }

  async function mutate(action: () => Promise<CommunityMemberActionResult>, update: () => void, itemId?: string) {
    if (!canMutate || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await action();
      if ("error" in result) {
        if (result.error === "NOT_FOUND" && itemId) remove(itemId);
        setError(result.error);
      } else {
        update();
      }
    } catch {
      setError("COMMUNITY_UNAVAILABLE");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  function time(createdAt: string) {
    const timestamp = new Date(createdAt);
    return Number.isFinite(timestamp.getTime()) && <time className={styles.meta} dateTime={createdAt}>{date.format(timestamp)}</time>;
  }

  function postLink(postId: string, label: string) {
    return <AppLink href={localizedHref(locale, "/community/" + postId)} prefetch={false}>{label}</AppLink>;
  }

  let rows: ReactNode[] = [];
  let preferencesPanel: ReactNode;

  if (current.tab === "posts" || current.tab === "bookmarks") {
    rows = current.items.filter(item => !removed.has(item.id) && (current.tab === "posts" || item.status === "published")).map(item => (
      <li key={item.id} className={styles.item}>
        {item.status === "published" && isCommunityId(item.id) ? postLink(item.id, item.title) : <strong>{item.title}</strong>}
        <div className={styles.meta}>
          <span className={styles.badge}>{board[item.status]}</span>
          {time(item.createdAt)}
        </div>
      </li>
    ));
  } else if (current.tab === "comments") {
    rows = current.items.filter(item => !removed.has(item.id)).map(item => (
      <li key={item.id} className={styles.item}>
        {item.status === "published" && (item.postStatus === undefined || item.postStatus === "published")
          ? <p className={styles.bio}>{item.body}</p> : <p>{copy.missing}</p>}
        <div className={styles.meta}>
          <span className={styles.badge}>{board[item.status]}</span>
          {time(item.createdAt)}
        </div>
        {item.status === "published" && item.postStatus === "published" && isCommunityId(item.postId)
          && postLink(item.postId, copy.openPost)}
      </li>
    ));
  } else if (current.tab === "blocked") {
    rows = current.items.filter(item => !removed.has(item.publicId)).map(item => (
      <li key={item.publicId} className={styles.item}>
        <strong><bdi>{item.nickname}</bdi></strong>
        {onUnblock && <div className={styles.controls}>
          <button type="button" disabled={!canMutate} aria-label={copy.unblock + " " + item.nickname}
            onClick={() => void mutate(() => onUnblock(item.publicId), () => remove(item.publicId), item.publicId)}>{copy.unblock}</button>
        </div>}
      </li>
    ));
  } else if (current.tab === "notifications") {
    const preferenceKey = String(current.preferences.reply) + ":" + current.preferences.notice;
    if (preferencesOverride && preferencesOverride.source !== preferenceKey) setPreferencesOverride(null);
    const preferences = preferencesOverride?.source === preferenceKey ? preferencesOverride.value : current.preferences;
    const readOrRemoved = current.items.filter(item => !item.read && (markedRead.has(item.id) || removed.has(item.id))).length;
    const unread = Math.max(0, current.unreadCount - readOrRemoved);
    preferencesPanel = <>
      <p className={styles.meta} aria-live="polite">{copy.unread} {unread.toLocaleString(numberLocales[locale])}</p>
      {onPreferenceChange && (
        <fieldset className={styles.visibility} disabled={!canMutate}>
          <legend>{copy.preferences}</legend>
          <div className={styles.options}>
            {(["reply", "notice"] as const).map(kind => (
              <label key={kind} className={styles.option}>
                <input type="checkbox" checked={preferences[kind]}
                  onChange={event => {
                    const next = { ...preferences, [kind]: event.target.checked };
                    void mutate(() => onPreferenceChange(next), () => setPreferencesOverride({ source: preferenceKey, value: next }));
                  }} />
                {copy[kind]}
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </>;
    rows = current.items.filter(item => !removed.has(item.id)
      && (item.postStatus === undefined || item.postStatus === "published")).map(item => {
      const read = item.read || markedRead.has(item.id);
      return (
        <li key={item.id} className={styles.item}>
          <div className={styles.meta}>
            <strong>{copy[item.kind]}</strong>
            {!read && <span className={styles.badge}>{copy.unread}</span>}
            {time(item.createdAt)}
          </div>
          {item.postStatus === "published" && isCommunityId(item.postId) && postLink(item.postId, copy.openPost)}
          {onRead && !read && <div className={styles.controls}>
            <button type="button" disabled={!canMutate}
              onClick={() => void mutate(() => onRead(item.id), () => setMarkedRead(items => new Set(items).add(item.id)), item.id)}>{copy.read}</button>
          </div>}
        </li>
      );
    });
  }

  return (
    <>
      {preferencesPanel}
      {rows.length ? <ul className={styles.list} role="list">{rows}</ul> : <p role="status">{copy.empty}</p>}
      {current.hasMore && onMore && <div className={styles.controls}>
        <button type="button" disabled={busy} onClick={onMore}>{board.more}</button>
      </div>}
      {busy && <p role="status">{board.loading}</p>}
      {error && <CommunityMemberProblem locale={locale} error={error} onRetry={onRetry} onSignIn={onSignIn} />}
    </>
  );
}
