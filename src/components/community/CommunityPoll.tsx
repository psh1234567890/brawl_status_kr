"use client";

import Image from "next/image";
import { useId, useState } from "react";
import { getParticipationMessages } from "../../i18n/communityParticipationMessages";
import { getCommunityListingMessages } from "../../i18n/communityListingMessages";
import { numberLocales, type Locale } from "../../i18n/config";
import { isCommunityId } from "../../utils/community";
import type { PollResult } from "../../utils/communityParticipation";
import type { CommunityMemberRecovery } from "./CommunityMemberProblem";
import { ParticipationLoading, ParticipationProblem, ParticipationStatus, useParticipationAction,
  type ParticipationReply, type ParticipationSnapshot, type ParticipationViewer } from "./CommunityParticipationState";
import styles from "./CommunityParticipation.module.css";

export type CommunityPollProps = CommunityMemberRecovery & {
  locale: Locale;
  postId: string;
  scopeVersion: number;
  viewer: ParticipationViewer;
  result?: ParticipationSnapshot<PollResult> & { postId: string };
  onVote?: (selected: number[]) => Promise<ParticipationReply<{ selected: number[] }>>;
};

export default function CommunityPoll(props: CommunityPollProps) {
  const id = useId();
  const { locale, postId, viewer, scopeVersion, result, onRetry, onSignIn } = props;
  const current = result?.scopeVersion === scopeVersion && result.postId === postId ? result : null;
  return (
    <section className={styles.panel} aria-labelledby={id}>
      <h2 id={id}>{getParticipationMessages(locale).poll}</h2>
      {(!current || current.state === "loading") && <ParticipationLoading locale={locale} />}
      {current?.state === "error" && <ParticipationProblem locale={locale} error={current.error} onRetry={onRetry} onSignIn={onSignIn} />}
      {current?.state === "ready" && (
        <PollBody key={JSON.stringify([locale, postId, scopeVersion, viewer, current.data.endsAt])} {...props} poll={current.data} />
      )}
    </section>
  );
}

function PollBody({ locale, viewer, onVote, onRetry, onSignIn, poll }: CommunityPollProps & { poll: PollResult }) {
  const copy = getParticipationMessages(locale);
  const [draft, setDraft] = useState<number[]>([]);
  const [receipt, setReceipt] = useState<number[] | null>(null);
  const { busy, error, run } = useParticipationAction();
  const group = useId();
  const number = new Intl.NumberFormat(numberLocales[locale]);
  const percent = new Intl.NumberFormat(numberLocales[locale], { style: "percent", maximumFractionDigits: 1 });
  const multiple = poll.maxChoices > 1;
  const selected = viewer === "member" ? receipt ?? poll.selected : [];
  const end = new Intl.DateTimeFormat(numberLocales[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  const locked = poll.closed || error === "POLL_CLOSED" || error === "ALREADY_VOTED" || error === "SCOPE_CHANGED"
    || error === "ACCOUNT_MISMATCH" || error === "LOGIN_REQUIRED" || error === "ONBOARDING_REQUIRED";
  const canVote = viewer === "member" && !locked && !selected.length && Boolean(onVote);

  function choose(index: number) {
    setDraft(current => current.includes(index) ? current.filter(item => item !== index)
      : multiple ? current.length < poll.maxChoices ? [...current, index] : current : [index]);
  }

  if (error === "NOT_FOUND") return <ParticipationProblem locale={locale} error={error} />;
  const rows = <ul className={styles.list} role="list">
    {poll.options.map((option, index) => {
      const count = poll.counts[index] ?? 0;
      const share = poll.participants > 0 ? count / poll.participants : 0;
      const image = option.imageId && isCommunityId(option.imageId) && <PollImage key={option.imageId} id={option.imageId} locale={locale} />;
      return (
        <li className={styles.option} key={index}>
          {canVote ? (
            <label className={styles.optionChoice}>
              <span className={styles.check}>
                <input type={multiple ? "checkbox" : "radio"} name={multiple ? undefined : group}
                  checked={draft.includes(index)} disabled={multiple && draft.length >= poll.maxChoices && !draft.includes(index)}
                  onChange={() => choose(index)} />
                <strong>{option.label}</strong>
              </span>
              {image}
            </label>
          ) : <>{image}<strong>{option.label}</strong></>}
          <div className={styles.meta}>
            <span>{number.format(count)} · {percent.format(share)}</span>
            {selected.includes(index) && <span className={styles.badge}>{copy.voted}</span>}
          </div>
          <meter className={styles.meter} min={0} max={1} value={share} aria-hidden="true" />
        </li>
      );
    })}
  </ul>;

  return <>
    <div className={styles.meta}>
      <span>{copy.deadline} <time dateTime={poll.endsAt}>{end.format(new Date(poll.endsAt))}</time></span>
      <span>{copy.participants} {number.format(poll.participants)}</span>
      {poll.closed && <strong>{copy.closed}</strong>}
    </div>
    {multiple && <p className={styles.muted}>{copy.multiple}</p>}
    {canVote ? <fieldset className={styles.fields} disabled={busy}>
      <legend className={styles.legend}>{copy.limit} {number.format(poll.maxChoices)}</legend>
      {rows}
      <div className={styles.group}>
        <button type="button" className={styles.primary} disabled={!draft.length || busy}
          onClick={() => { if (onVote && draft.length) void run(() => onVote([...draft].sort((a, b) => a - b)), result => setReceipt(result.selected)); }}>
          {copy.vote}
        </button>
      </div>
    </fieldset> : rows}
    {error && <ParticipationProblem locale={locale} error={error} onRetry={onRetry} onSignIn={onSignIn} />}
    <ParticipationStatus locale={locale} busy={busy} message={receipt ? copy.voted : ""} />
  </>;
}

function PollImage({ id, locale }: { id: string; locale: Locale }) {
  const [failed, setFailed] = useState(false);
  return failed ? <span className={styles.imageFailed}>{getCommunityListingMessages(locale).imageUnavailable}</span>
    : <Image src={"/api/community/images/" + id} alt="" width={160} height={100} unoptimized
      loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}
