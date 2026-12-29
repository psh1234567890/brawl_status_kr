"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { communityGuestError, getCommunityGuestMessages } from "../../i18n/communityGuestMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import { localizedHref, type Locale } from "../../i18n/config";
import { supportMessages } from "../../i18n/supportMessages";
import type { CommunityKind, CommunityStatus } from "../../utils/community";
import supportStyles from "../SupportPresentation.module.css";
import styles from "./CommunityGuest.module.css";

const reasons = ["spam", "abuse", "privacy", "other"] as const;
type ReportReason = (typeof reasons)[number];

export type CommunityReportPayload = { kind: CommunityKind; id: string; reason: ReportReason };
type ReportCallback = (payload: CommunityReportPayload) => Promise<{ status: "received" } | { error: string }>;

export type CommunityGuestActionsProps = {
  locale: Locale;
  entry: { id: string; kind: CommunityKind; authorType: "guest" | "member"; status: CommunityStatus };
  blocked?: boolean;
  hideBadge?: boolean;
  onBlockChange?: (state: { blocked: boolean }) => void;
  onReport?: ReportCallback;
  onEdit?: () => void;
  onWithdraw?: () => void;
  children?: ReactNode;
};

export default function CommunityGuestActions({
  locale, entry, blocked, hideBadge, onBlockChange, onReport, onEdit, onWithdraw, children,
}: CommunityGuestActionsProps) {
  const copy = getCommunityGuestMessages(locale);
  const board = getCommunityMessages(locale);
  const guest = entry.authorType === "guest";
  const published = entry.status === "published";

  const blockButton = useRef<HTMLButtonElement>(null);
  const restoreBlockFocus = useRef(false);

  useEffect(() => {
    if (restoreBlockFocus.current) {
      restoreBlockFocus.current = false;
      blockButton.current?.focus();
    }
  }, [blocked]);

  function changeBlock(next: boolean) {
    restoreBlockFocus.current = true;
    onBlockChange?.({ blocked: next });
  }

  if (guest && blocked) return (
    <div className={styles.entry}>
      <p role="status">{copy.blocked}</p>
      {onBlockChange && <div className={styles.actions}>
        <button ref={blockButton} type="button" onClick={() => changeBlock(false)}>{copy.unblock}</button>
      </div>}
    </div>
  );

  return (
    <div className={styles.entry}>
      {!hideBadge && (guest || !published) && <div className={styles.badges}>
        {guest && <span className={styles.badge}>{copy.guest}</span>}
        {!published && <span className={styles.badge}>{board[entry.status]}</span>}
      </div>}
      {children}
      {published && (onReport || (guest && (onEdit || onWithdraw || onBlockChange))) && (
        <div className={styles.actions}>
          {guest && onEdit && <button type="button" onClick={onEdit}>{copy.edit}</button>}
          {guest && onWithdraw && <button type="button" onClick={onWithdraw}>{board.withdraw}</button>}
          {onReport && <ReportDialog key={entry.kind + ":" + entry.id} locale={locale} id={entry.id}
            kind={entry.kind} onReport={onReport} />}
          {guest && onBlockChange && <button ref={blockButton} type="button" onClick={() => changeBlock(true)}>
            {copy.block}
          </button>}
        </div>
      )}
    </div>
  );
}

function ReportDialog({ locale, id, kind, onReport }: {
  locale: Locale; id: string; kind: CommunityKind; onReport: ReportCallback;
}) {
  const titleId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [received, setReceived] = useState(false);
  const confirmation = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (received) confirmation.current?.focus();
  }, [received]);
  const [error, setError] = useState<string | null>(null);
  const copy = getCommunityGuestMessages(locale);
  const board = getCommunityMessages(locale);

  function open() {
    form.current?.reset();
    setError(null);
    trigger.current?.focus();
    dialog.current?.showModal();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const value = new FormData(event.currentTarget).get("reason");
    const reason = reasons.find(reason => reason === value);
    if (!reason) return;
    inFlight.current = true;
    setError(null);
    setBusy(true);
    try {
      const result = await onReport({ kind, id, reason });
      if ("error" in result) {
        setError(result.error);
      } else {
        dialog.current?.close();
        setReceived(true);
      }
    } catch {
      setError("COMMUNITY_UNAVAILABLE");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <button ref={trigger} type="button" onClick={open} aria-haspopup="dialog" disabled={received}>{copy.report}</button>
      {received && <p role="status" ref={confirmation} tabIndex={-1}>{copy.received}</p>}
      <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId}
        onCancel={event => { if (inFlight.current) event.preventDefault(); }}>
        <form ref={form} method="dialog" onSubmit={submit}>
          <h2 id={titleId}>{copy.report}</h2>
          <label className={styles.field}>
            {copy.reason}
            <select name="reason" defaultValue="spam" disabled={busy}>
              {reasons.map(reason => <option key={reason} value={reason}>{copy[reason]}</option>)}
            </select>
          </label>
          {error && <>
            <p role="alert" className={styles.error}>{communityGuestError(locale, error, true)}</p>
            <a className={supportStyles.link} href={localizedHref(locale, "/contact") + "#report"}>
              {supportMessages[locale].reportHelp}
            </a>
          </>}
          <div className={styles.actions}>
            <button type="submit" className={styles.primary} disabled={busy}>{copy.report}</button>
            <button type="button" onClick={() => dialog.current?.close()} disabled={busy}>{copy.cancel}</button>
          </div>
          {busy && <p role="status">{board.loading}</p>}
        </form>
      </dialog>
    </>
  );
}
