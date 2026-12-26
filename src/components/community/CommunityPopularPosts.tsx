"use client";

import { useId } from "react";
import { getCommunityEngagementMessages } from "../../i18n/communityEngagementMessages";
import { getCommunityListingMessages, guestLabels } from "../../i18n/communityListingMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import { localizedHref, numberLocales, type Locale } from "../../i18n/config";
import { isCommunityId, type CommunityEntry } from "../../utils/community";
import AppLink from "../AppLink";
import styles from "./CommunityEngagement.module.css";

const periods = ["day", "week", "month"] as const;
export type CommunityPopularPeriod = (typeof periods)[number];
export type CommunityPopularPost = Pick<CommunityEntry,
  "id" | "title" | "category" | "authorType" | "alias" | "pinned" | "status" | "commentCount" | "images" | "createdAt"
> & { recommendationCount: number };

export type CommunityPopularPostsProps = {
  locale: Locale;
  period: CommunityPopularPeriod;
  posts: readonly CommunityPopularPost[];
  state: "loading" | "ready" | "error";
  onPeriodChange: (period: CommunityPopularPeriod) => void;
  onRetry: () => void;
};

export default function CommunityPopularPosts({
  locale, period, posts, state, onPeriodChange, onRetry,
}: CommunityPopularPostsProps) {
  const heading = useId();
  const copy = getCommunityEngagementMessages(locale);
  const listing = getCommunityListingMessages(locale);
  const board = getCommunityMessages(locale);
  const visible = posts.filter(post => post.status === "published" && isCommunityId(post.id)).slice(0, 5);
  const number = new Intl.NumberFormat(numberLocales[locale]);

  return (
    <section className={styles.section} aria-labelledby={heading}>
      <div className={styles.heading}>
        <h2 id={heading}>{copy.title}</h2>
        <div className={styles.controls} role="group" aria-label={copy.period}>
          {periods.map(option => (
            <button key={option} type="button" aria-pressed={period === option}
              onClick={() => { if (period !== option) onPeriodChange(option); }}>
              {copy[option]}
            </button>
          ))}
        </div>
      </div>
      {state === "loading" && <p className={styles.notice} role="status">{board.loading}</p>}
      {state === "error" && (
        <div className={styles.controls}>
          <p className={styles.notice} role="alert">{board.unavailable}</p>
          <button type="button" onClick={onRetry}>{listing.retry}</button>
        </div>
      )}
      {state === "ready" && (visible.length > 0 ? (
        <ul className={styles.posts}>
          {visible.map(post => (
            <li className={styles.post} key={post.id}>
              <div className={styles.meta}>
                {post.pinned && <span className={styles.badge}>{listing.pinned}</span>}
                <span>{listing[post.category ?? "free"]}</span>
              </div>
              <AppLink className={styles.postLink} prefetch={false}
                href={localizedHref(locale, "/community/" + post.id)}>
                {post.title}
              </AppLink>
              <div className={styles.meta}>
                <span>{board.author} <bdi>{post.alias}</bdi></span>
                {post.authorType === "guest" && <span className={styles.badge}>{guestLabels[locale]}</span>}
                <span>{copy.recommendations} {number.format(post.recommendationCount)}</span>
                <span>{board.comments} {number.format(post.commentCount)}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className={styles.notice} role="status">{copy.empty}</p>)}
    </section>
  );
}
