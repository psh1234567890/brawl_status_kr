"use client";

import { useRef, useState } from "react";
import { getParticipationMessages } from "../../i18n/communityParticipationMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import { numberLocales, type Locale } from "../../i18n/config";
import type { RatingScope } from "../../utils/communityParticipation";
import CommunityMemberProblem, { type CommunityMemberRecovery } from "./CommunityMemberProblem";
import styles from "./CommunityParticipation.module.css";

export type ParticipationViewer = "loading" | "guest" | "member" | "readonly";
export type ParticipationSnapshot<T> = { scopeVersion: number } & (
  | { state: "loading" }
  | { state: "error"; error: string }
  | { state: "ready"; data: T }
);
export type ParticipationReply<T> = T | { error: string };
export type ParticipationChoice = { id: number; name: string };

export function ratingScopeKey(scope: RatingScope) {
  return [scope.season, scope.patch, scope.modeId].join(":");
}

export function ParticipationScope({ locale, scope, modeName }: { locale: Locale; scope: RatingScope; modeName?: string }) {
  const copy = getParticipationMessages(locale);
  const number = new Intl.NumberFormat(numberLocales[locale]);
  return <div className={styles.meta}>
    <span>{copy.season} {number.format(scope.season)}</span>
    <span>{copy.patch} {number.format(scope.patch)}</span>
    <span>{copy.mode} {scope.modeId === 0 ? copy.allModes : modeName || number.format(scope.modeId)}</span>
  </div>;
}

export function ParticipationProblem({ locale, error, onRetry, onSignIn }: CommunityMemberRecovery & {
  locale: Locale; error: string;
}) {
  const copy = getParticipationMessages(locale);
  const message = error === "POLL_CLOSED" ? copy.closed
    : error === "ALREADY_VOTED" ? copy.alreadyVoted : error === "SCOPE_CHANGED" ? copy.scopeChanged : null;
  return message ? (
    <div className={styles.group}>
      <p className={styles.error} role="alert">{message}</p>
      {onRetry && <button type="button" onClick={onRetry}>{copy.reload}</button>}
    </div>
  ) : <CommunityMemberProblem locale={locale} error={error} onRetry={onRetry} onSignIn={onSignIn} />;
}

export function ParticipationLoading({ locale }: { locale: Locale }) {
  return <ParticipationStatus locale={locale} busy />;
}

export function ParticipationStatus({ locale, busy, message }: { locale: Locale; busy: boolean; message?: string }) {
  return <p role="status" className={busy ? styles.muted : undefined}>
    {busy ? getCommunityMessages(locale).loading : message}
  </p>;
}

export function useParticipationAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);

  async function run<T extends object>(perform: () => Promise<ParticipationReply<T>>, accept: (result: T) => void) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await perform();
      if ("error" in result) setError(result.error);
      else accept(result);
    } catch {
      setError("COMMUNITY_UNAVAILABLE");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return { busy, error, run };
}
