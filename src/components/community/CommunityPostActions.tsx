"use client";

import { useEffect, useRef, useState } from "react";
import { getCommunityEngagementMessages } from "../../i18n/communityEngagementMessages";
import { communityGuestError } from "../../i18n/communityGuestMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import { numberLocales, type Locale } from "../../i18n/config";
import type { CommunityStatus } from "../../utils/community";
import styles from "./CommunityEngagement.module.css";

export type CommunityPostViewer =
  | { state: "loading" | "guest" | "error" }
  | { state: "member"; isOwner: boolean; recommended: boolean; bookmarked: boolean };

type ActionError = { error: string };
type Recommendation = { recommended: boolean; recommendationCount: number };
type Bookmark = { bookmarked: boolean };

export type CommunityPostActionsProps = {
  locale: Locale;
  publicPost: { id: string; status: CommunityStatus; recommendationCount: number };
  viewer: CommunityPostViewer;
  // Increment on session changes, including member-to-member switches. No account identifier is needed.
  viewerVersion: number;
  busy: boolean;
  onRecommend?: (next: boolean) => Promise<Recommendation | ActionError>;
  onBookmark?: (next: boolean) => Promise<Bookmark | ActionError>;
  onSignIn?: () => void;
  onUnavailable?: (postId: string) => void;
};

export default function CommunityPostActions(props: CommunityPostActionsProps) {
  if (props.publicPost.status !== "published") return null;
  const key = props.publicPost.id + ":" + props.viewer.state + ":" + props.viewerVersion;
  return <PostActions key={key} {...props} />;
}

function PostActions({
  locale, publicPost, viewer, busy, onRecommend, onBookmark, onSignIn, onUnavailable,
}: CommunityPostActionsProps) {
  const copy = getCommunityEngagementMessages(locale);
  const board = getCommunityMessages(locale);
  const member = viewer.state === "member" ? viewer : null;
  const initialRecommended = member?.recommended ?? false;
  const initialBookmarked = member?.bookmarked ?? false;
  const count = publicPost.recommendationCount;
  const [recommendation, setRecommendation] = useState<{
    sourceRecommended: boolean; sourceCount: number;
    recommended?: boolean; recommendationCount?: number;
  }>({ sourceRecommended: initialRecommended, sourceCount: count });
  const [bookmark, setBookmark] = useState<{ source: boolean; result: Bookmark | null }>({ source: initialBookmarked, result: null });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const notified = useRef(false);
  const unavailable = error === "NOT_FOUND";
  const signInRequired = error === "LOGIN_REQUIRED" || error === "ONBOARDING_REQUIRED";

  // The public count and viewer flag can refresh independently.
  if (recommendation.sourceRecommended !== initialRecommended || recommendation.sourceCount !== count) {
    setRecommendation({
      sourceRecommended: initialRecommended,
      sourceCount: count,
      recommended: recommendation.sourceRecommended === initialRecommended ? recommendation.recommended : undefined,
      recommendationCount: recommendation.sourceCount === count ? recommendation.recommendationCount : undefined,
    });
  }
  if (bookmark.source !== initialBookmarked) setBookmark({ source: initialBookmarked, result: null });
  const recommended = recommendation.recommended ?? initialRecommended;
  const bookmarked = bookmark.result?.bookmarked ?? initialBookmarked;
  const recommendationCount = recommendation.recommendationCount ?? count;
  useEffect(() => {
    if (unavailable && onUnavailable && !notified.current) {
      notified.current = true;
      onUnavailable(publicPost.id);
    }
  }, [unavailable, onUnavailable, publicPost.id]);

  async function mutate(action: "recommend" | "bookmark") {
    if (busy || inFlight.current || !member || signInRequired) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      if (action === "recommend" && !member.isOwner && onRecommend) {
        const result = await onRecommend(!recommended);
        if ("error" in result) setError(result.error);
        else setRecommendation(current => ({
          ...current,
          recommended: current.sourceRecommended === initialRecommended ? result.recommended : current.recommended,
          recommendationCount: current.sourceCount === count ? result.recommendationCount : current.recommendationCount,
        }));
      }
      if (action === "bookmark" && onBookmark) {
        const result = await onBookmark(!bookmarked);
        if ("error" in result) setError(result.error);
        else setBookmark(current => current.source === initialBookmarked ? { source: initialBookmarked, result } : current);
      }
    } catch {
      setError("COMMUNITY_UNAVAILABLE");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  if (unavailable) return <p role="alert" className={styles.error}>{copy.noLongerPublic}</p>;

  const showAccess = Boolean(onRecommend || onBookmark);
  const disabled = busy || pending;
  const signInLabel = error === "ONBOARDING_REQUIRED" ? board.onboarding : board.login;
  const errorLabel = error === "SELF_RECOMMENDATION" ? copy.ownPost
    : signInRequired ? signInLabel
    : error ? communityGuestError(locale, error) : null;

  return (
    <div className={styles.actions}>
      <p aria-live="polite">{copy.recommendations} {recommendationCount.toLocaleString(numberLocales[locale])}</p>
      {member && showAccess && (
        <div className={styles.controls}>
          {onRecommend && !member.isOwner && (
            <button type="button" aria-pressed={recommended} disabled={disabled || signInRequired}
              onClick={() => void mutate("recommend")}>{copy.recommend}</button>
          )}
          {onBookmark && (
            <button type="button" aria-pressed={bookmarked} disabled={disabled || signInRequired}
              onClick={() => void mutate("bookmark")}>{copy.bookmark}</button>
          )}
          {onRecommend && member.isOwner && <p className={styles.notice}>{copy.ownPost}</p>}
        </div>
      )}
      {showAccess && viewer.state === "loading" && <p role="status">{board.loading}</p>}
      {showAccess && viewer.state === "error" && <p role="alert" className={styles.error}>{board.unavailable}</p>}
      {showAccess && onSignIn && (viewer.state === "guest" || signInRequired) && (
        <div className={styles.controls}>
          <button type="button" disabled={disabled} onClick={onSignIn}>{signInLabel}</button>
        </div>
      )}
      {pending && <p role="status">{board.loading}</p>}
      {errorLabel && <p role="alert" className={styles.error}>{errorLabel}</p>}
    </div>
  );
}
