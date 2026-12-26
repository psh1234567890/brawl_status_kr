"use client";

import { useEffect, useId, useRef, useState } from "react";
import { getCommunityShareMessages } from "../../i18n/communityShareMessages";
import { communityGuestError } from "../../i18n/communityGuestMessages";
import { getCommunityListingMessages } from "../../i18n/communityListingMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import type { Locale } from "../../i18n/config";
import { projectCommunityShareCard, type CommunityShareCardData, type CommunityShareField,
  type CommunityShareLabels, type CommunityShareSelection } from "./communityShareCardModel";
import styles from "./CommunityShareCard.module.css";

type ReadyCard = {
  state: "ready" | "saving";
  card: CommunityShareCardData;
  labels: CommunityShareLabels;
  availableFields: readonly CommunityShareField[];
  selectedFields: readonly CommunityShareField[];
  // The parent must confirm the public link for this exact snapshot and field set.
  confirmedPublicFields?: readonly CommunityShareField[];
  error?: string;
};

export type CommunityShareResult = { locale: Locale; scopeVersion: number } & (
  | { state: "loading" }
  | { state: "error"; error: string }
  | ReadyCard
);
export type CommunityShareActionResult = { status: "saved" } | { error: string };
type ShareAction = (selection: CommunityShareSelection) => Promise<CommunityShareActionResult>;
type AuthError = "LOGIN_REQUIRED" | "ONBOARDING_REQUIRED";

export type CommunityShareCardProps = {
  locale: Locale;
  // Increment when the account or selected source changes. No account identity is needed.
  scopeVersion: number;
  result?: CommunityShareResult | null;
  onFieldsChange?: (fields: CommunityShareField[]) => void;
  onAttach?: ShareAction;
  onRemove?: () => Promise<CommunityShareActionResult>;
  onCopyLink?: ShareAction;
  onSaveImage?: ShareAction;
  onSharePost?: ShareAction;
  onOpenLatest?: () => void;
  onRetry?: () => void;
  onSignIn?: (reason: AuthError) => void;
  onUnavailable?: () => void;
};

type Feedback = { error: string } | { message: string };

export default function CommunityShareCard(props: CommunityShareCardProps) {
  const { locale, scopeVersion, result, onSignIn, onRetry } = props;
  const current = result?.locale === locale && result.scopeVersion === scopeVersion ? result : null;
  const title = useId();
  const copy = getCommunityShareMessages(locale);
  const board = getCommunityMessages(locale);

  return (
    <section className={styles.section} aria-labelledby={title}>
      <h2 id={title}>{copy.preview}</h2>
      {(!current || current.state === "loading") && <p role="status">{board.loading}</p>}
      {current?.state === "error" && <ShareProblem locale={locale} error={current.error} onSignIn={onSignIn} onRetry={onRetry} />}
      {(current?.state === "ready" || current?.state === "saving") && (
        <ShareDraft key={JSON.stringify([locale, scopeVersion, current.card.kind, current.card.capturedAt])}
          {...props} draft={current} />
      )}
    </section>
  );
}

function ShareDraft({
  locale, draft, onFieldsChange, onAttach, onRemove, onCopyLink, onSaveImage, onSharePost,
  onOpenLatest, onRetry, onSignIn, onUnavailable,
}: Omit<CommunityShareCardProps, "result"> & { draft: ReadyCard }) {
  const { card, labels, availableFields, selectedFields, confirmedPublicFields } = draft;
  const previewTitle = useId();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const inFlight = useRef(false);
  const unavailableNotified = useRef(false);
  const copy = getCommunityShareMessages(locale);
  const board = getCommunityMessages(locale);
  const { choices, selection, valid } = projectCommunityShareCard(locale, card, labels, availableFields, selectedFields);
  const { preview } = selection;
  const fields = preview.rows.map(row => row.field);
  const saving = pending || draft.state === "saving";
  const error = feedback ? ("error" in feedback ? feedback.error : undefined) : draft.error;
  const missing = error === "NOT_FOUND";
  const allowed = fields.length > 0 && error !== "LOGIN_REQUIRED" && error !== "ONBOARDING_REQUIRED";
  const publicLink = allowed && confirmedPublicFields?.length === fields.length
    && fields.every(field => confirmedPublicFields.includes(field));

  useEffect(() => {
    if (missing && onUnavailable && !unavailableNotified.current) {
      unavailableNotified.current = true;
      onUnavailable();
    }
  }, [missing, onUnavailable]);

  async function run(action: () => Promise<CommunityShareActionResult>, success: string, failure = "COMMUNITY_UNAVAILABLE") {
    if (saving || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setFeedback(null);
    try {
      const result = await action();
      setFeedback("error" in result ? { error: result.error } : { message: success });
    } catch {
      setFeedback({ error: failure });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  function toggle(field: CommunityShareField) {
    if (saving || inFlight.current) return;
    const next = choices.filter(choice => choice.field === field ? !choice.selected : choice.selected).map(choice => choice.field);
    setFeedback(null);
    onFieldsChange?.(next);
  }

  if (missing || !valid) return <ShareProblem locale={locale} error={missing ? "NOT_FOUND" : "INVALID_BODY"} />;

  return (
    <>
      {onFieldsChange && choices.length > 0 && (
        <fieldset className={styles.options} disabled={saving}>
          <legend>{copy.fields}</legend>
          <div className={styles.choices}>
            {choices.map(choice => (
              <label key={choice.field} className={styles.choice}>
                <input type="checkbox" checked={choice.selected} onChange={() => toggle(choice.field)} />
                {choice.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <article className={styles.preview} aria-labelledby={previewTitle}>
        <h3 id={previewTitle}>{preview.title}</h3>
        <p className={styles.time}>{preview.capturedAtLabel} <time dateTime={selection.capturedAt}>{preview.capturedAtText}</time></p>
        {fields.length ? (
          <dl className={styles.values}>
            {preview.rows.map(row => (
              <div key={row.field}>
                <dt>{row.label}</dt>
                <dd><bdi>{row.value}</bdi></dd>
              </div>
            ))}
          </dl>
        ) : <p>{copy.empty}</p>}
      </article>
      <div className={styles.actions}>
        {onAttach && <button type="button" className={styles.primary} disabled={saving || !allowed}
          onClick={() => void run(() => onAttach(selection), copy.attached)}>{copy.attach}</button>}
        {onSharePost && <button type="button" disabled={saving || !allowed}
          onClick={() => void run(() => onSharePost(selection), copy.shareReady)}>{copy.share}</button>}
        {onSaveImage && <button type="button" disabled={saving || !allowed}
          onClick={() => void run(() => onSaveImage(selection), copy.imageSaved, "IMAGE_FAILED")}>{copy.image}</button>}
        {onCopyLink && publicLink && <button type="button" disabled={saving}
          onClick={() => void run(() => onCopyLink(selection), copy.copied, "COPY_FAILED")}>{copy.copy}</button>}
        {onRemove && <button type="button" disabled={saving}
          onClick={() => void run(onRemove, copy.removed)}>{copy.remove}</button>}
      </div>
      {onOpenLatest && <div className={styles.latest}>
        <button type="button" disabled={saving} onClick={onOpenLatest}>{copy.latest}</button>
      </div>}
      {saving && <p role="status">{board.loading}</p>}
      {error && <ShareProblem locale={locale} error={error} onSignIn={onSignIn} onRetry={saving ? undefined : onRetry} />}
      {feedback && "message" in feedback && <p role="status">{feedback.message}</p>}
    </>
  );
}

function ShareProblem({ locale, error, onSignIn, onRetry }: {
  locale: Locale; error: string; onSignIn?: CommunityShareCardProps["onSignIn"]; onRetry?: () => void;
}) {
  const copy = getCommunityShareMessages(locale);
  const board = getCommunityMessages(locale);
  const listing = getCommunityListingMessages(locale);
  if (error === "LOGIN_REQUIRED" || error === "ONBOARDING_REQUIRED") {
    const label = error === "LOGIN_REQUIRED" ? board.login : board.onboarding;
    return onSignIn ? <div className={styles.actions} role="alert">
      <button type="button" onClick={() => onSignIn(error)}>{label}</button>
    </div> : <p role="alert" className={styles.error}>{label}</p>;
  }
  const message = error === "INVALID_BODY" ? copy.invalid
    : error === "FORBIDDEN" ? copy.forbidden
    : error === "NOT_FOUND" ? copy.missing
    : error === "TOO_LARGE" || error === "BODY_TOO_LARGE" ? copy.tooLarge
    : error === "IMAGE_FAILED" ? copy.imageFailed
    : error === "COPY_FAILED" ? copy.copyFailed
    : communityGuestError(locale, error);
  const retry = onRetry && (error === "COMMUNITY_UNAVAILABLE" || error === "RATE_LIMITED");
  return <div className={styles.actions}>
    <p role="alert" className={styles.error}>{message}</p>
    {retry && <button type="button" onClick={onRetry}>{listing.retry}</button>}
  </div>;
}
