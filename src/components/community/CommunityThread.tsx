"use client";

import { useId, type ReactNode } from "react";
import { getCommunityEngagementMessages } from "../../i18n/communityEngagementMessages";
import { getCommunityGuestMessages } from "../../i18n/communityGuestMessages";
import { guestLabels } from "../../i18n/communityListingMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import { numberLocales, type Locale } from "../../i18n/config";
import type { CommunityEntry } from "../../utils/community";
import styles from "./CommunityEngagement.module.css";

export type CommunityThreadProps = {
  locale: Locale;
  postId: string;
  entries: readonly CommunityEntry[];
  blockedIds?: readonly string[];
  activeReplyTo?: string | null;
  onReply?: (parentId: string) => void;
  renderReply?: (parentId: string) => ReactNode;
  renderComment?: (entry: CommunityEntry) => ReactNode;
  renderBlocked?: (commentId: string) => ReactNode;
};

export default function CommunityThread({
  locale, postId, entries, blockedIds, activeReplyTo, onReply, renderReply, renderComment, renderBlocked,
}: CommunityThreadProps) {
  const region = useId();
  const copy = getCommunityEngagementMessages(locale);
  const guest = getCommunityGuestMessages(locale);
  const board = getCommunityMessages(locale);
  const publicEntries = entries.filter(entry => entry.postId === postId && entry.status === "published");
  const blocked = new Set(blockedIds);
  const roots = new Set(publicEntries.filter(entry => !entry.replyTo).map(entry => entry.id));
  const replies = new Map<string, CommunityEntry[]>();
  const primary: CommunityEntry[] = [];

  for (const entry of publicEntries) {
    if (!entry.replyTo || !roots.has(entry.replyTo)) {
      primary.push(entry);
    } else {
      const siblings = replies.get(entry.replyTo);
      if (siblings) siblings.push(entry);
      else replies.set(entry.replyTo, [entry]);
    }
  }

  const dateFormat = new Intl.DateTimeFormat(numberLocales[locale], { dateStyle: "medium", timeStyle: "short" });

  function comment(entry: CommunityEntry) {
    if (blocked.has(entry.id)) return (
      <div className={styles.comment}>
        <p className={styles.notice}>{guest.blocked}</p>
        {renderBlocked?.(entry.id)}
      </div>
    );
    const allowsReply = !entry.replyTo && Boolean(onReply && renderReply);
    const open = allowsReply && activeReplyTo === entry.id;
    const replyRegion = region + "-reply-" + entry.id;
    return (
      <article className={styles.comment}>
        <div className={styles.meta}>
          <bdi>{entry.alias}</bdi>
          {entry.authorType === "guest" && <span className={styles.badge}>{guestLabels[locale]}</span>}
          <time dateTime={entry.createdAt}>{dateFormat.format(new Date(entry.createdAt))}</time>
        </div>
        {renderComment ? renderComment(entry) : <div className={styles.commentBody}>{entry.body}</div>}
        {allowsReply && (
          <>
            <button className={styles.reply} type="button" aria-expanded={open} aria-controls={replyRegion}
              onClick={() => onReply?.(entry.id)}>{guest.reply}</button>
            <div id={replyRegion} className={styles.replyRegion}>{open && renderReply?.(entry.id)}</div>
          </>
        )}
      </article>
    );
  }

  if (!primary.length) return null;
  return (
    <ul className={styles.thread} aria-label={board.comments} role="list">
      {primary.map(entry => {
        const children = replies.get(entry.id);
        return (
          <li key={entry.id}>
            {entry.replyTo ? (
              <div className={styles.unattached}>
                <p className={styles.notice}>{copy.originalUnavailable}</p>
                {comment(entry)}
              </div>
            ) : comment(entry)}
            {children && (
              <ul className={styles.replies} role="list">
                {children.map(child => <li key={child.id}>{comment(child)}</li>)}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
