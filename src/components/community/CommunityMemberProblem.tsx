import { communityGuestError } from "../../i18n/communityGuestMessages";
import { getCommunityListingMessages } from "../../i18n/communityListingMessages";
import { getCommunityMemberMessages } from "../../i18n/communityMemberMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import type { Locale } from "../../i18n/config";
import styles from "./CommunityMember.module.css";

export type CommunityMemberAuthError = "LOGIN_REQUIRED" | "ONBOARDING_REQUIRED";
export type CommunityMemberActionResult = { status: "saved" } | { error: string };
export type CommunityMemberRecovery = {
  onSignIn?: (reason: CommunityMemberAuthError) => void;
  onRetry?: () => void;
};

export default function CommunityMemberProblem({ locale, error, onSignIn, onRetry }: CommunityMemberRecovery & {
  locale: Locale; error: string;
}) {
  const board = getCommunityMessages(locale);
  const copy = getCommunityMemberMessages(locale);
  if (error === "LOGIN_REQUIRED" || error === "ONBOARDING_REQUIRED") {
    const accountLabel = error === "LOGIN_REQUIRED" ? board.login : board.onboarding;
    return onSignIn ? (
      <div className={styles.controls} role="alert">
        <button type="button" onClick={() => onSignIn(error)}>{accountLabel}</button>
      </div>
    ) : <p role="alert" className={styles.error}>{accountLabel}</p>;
  }

  const message = error === "INVALID_BODY" ? copy.invalid
    : error === "FORBIDDEN" ? copy.forbidden
    : error === "REVISION_CONFLICT" ? copy.conflict
    : error === "TOO_LARGE" || error === "BODY_TOO_LARGE" ? copy.tooLarge
    : error === "NOT_FOUND" ? copy.missing
    : communityGuestError(locale, error);
  const retryable = error === "REVISION_CONFLICT" || error === "RATE_LIMITED" || error === "COMMUNITY_UNAVAILABLE";
  return (
    <div className={styles.controls}>
      <p role="alert" className={styles.error}>{message}</p>
      {onRetry && retryable && <button type="button" onClick={onRetry}>{getCommunityListingMessages(locale).retry}</button>}
    </div>
  );
}
