"use client";

import { useEffect, useId, useRef, useState } from "react";
import { getCommunityGuestMessages } from "../../i18n/communityGuestMessages";
import { getParticipationMessages } from "../../i18n/communityParticipationMessages";
import { getCommunityShareMessages } from "../../i18n/communityShareMessages";
import type { Locale } from "../../i18n/config";
import { tierNames, type MyTierList, type RatingScope, type Tier, type TierList, type TierRows } from "../../utils/communityParticipation";
import type { CommunityMemberRecovery } from "./CommunityMemberProblem";
import { ParticipationLoading, ParticipationProblem, ParticipationStatus, ParticipationScope, ratingScopeKey, useParticipationAction,
  type ParticipationChoice, type ParticipationReply, type ParticipationSnapshot, type ParticipationViewer } from "./CommunityParticipationState";
import styles from "./CommunityParticipation.module.css";

type TierSave = TierList & { revision: number; shared: boolean };
type PublicTierProps = CommunityMemberRecovery & { locale: Locale; modeName?: string; data?: TierList; error?: string;
  brawlers: readonly ParticipationChoice[] };

export function CommunityPublicTierList({ locale, data, error, modeName, brawlers, onRetry, onSignIn }: PublicTierProps) {
  const id = useId();
  const copy = getParticipationMessages(locale);
  return (
    <section className={styles.panel} aria-labelledby={id}>
      <h2 id={id}>{copy.publicTier}</h2>
      {error ? <ParticipationProblem locale={locale} error={error} onRetry={onRetry} onSignIn={onSignIn} />
        : data ? <>
          <ParticipationScope locale={locale} scope={data.scope} modeName={modeName} />
          <TierMatrix locale={locale} rows={data.rows} brawlers={brawlers} />
        </> : <ParticipationLoading locale={locale} />}
    </section>
  );
}

export type CommunityTierListProps = CommunityMemberRecovery & {
  locale: Locale;
  scopeVersion: number;
  viewer: ParticipationViewer;
  scope: RatingScope;
  current: boolean;
  modeName?: string;
  brawlers: readonly ParticipationChoice[];
  result?: ParticipationSnapshot<MyTierList>;
  shareLink?: { shareId: string; href: string };
  onSave?: (input: TierSave) => Promise<ParticipationReply<MyTierList>>;
  onCopyLink?: (href: string) => Promise<ParticipationReply<{ copied: true }>>;
};

export default function CommunityTierList(props: CommunityTierListProps) {
  const { locale, viewer, scope, scopeVersion, modeName, result, onRetry, onSignIn } = props;
  const id = useId();
  const copy = getParticipationMessages(locale);
  const scopeKey = ratingScopeKey(scope);
  const current = result?.scopeVersion === scopeVersion ? result : null;
  const ready = current?.state === "ready" && ratingScopeKey(current.data.scope) === scopeKey;
  return (
    <section className={styles.panel} aria-labelledby={id}>
      <h2 id={id}>{copy.personal}</h2>
      {viewer === "member" && <ParticipationScope locale={locale} scope={scope} modeName={modeName} />}
      {viewer === "loading" ? <ParticipationLoading locale={locale} />
        : viewer === "guest" ? <ParticipationProblem locale={locale} error="LOGIN_REQUIRED" onSignIn={onSignIn} />
        : viewer === "member" && (current?.state === "error"
          ? <ParticipationProblem locale={locale} error={current.error} onRetry={onRetry} onSignIn={onSignIn} />
          : ready ? <TierEditor key={JSON.stringify([locale, scopeVersion, scopeKey])} {...props} baseline={current.data} />
            : <ParticipationLoading locale={locale} />)}
    </section>
  );
}

type TierEditControls = {
  move: (id: number, from: Tier, to: Tier) => void;
  reorder: (tier: Tier, index: number, offset: -1 | 1) => void;
  remove: (tier: Tier, id: number) => void;
  idPrefix: string;
};

function TierMatrix({ locale, rows, brawlers, controls, busy }: {
  locale: Locale;
  rows: TierRows;
  brawlers: readonly ParticipationChoice[];
  controls?: TierEditControls;
  busy?: boolean;
}) {
  const copy = getParticipationMessages(locale);
  const names = new Map(brawlers.map(item => [item.id, item.name]));
  return <ul className={styles.list} role="list">
    {tierNames.map(tier => (
      <li className={styles.row} key={tier}>
        <strong className={styles.rank} aria-label={copy.tier + " " + tier}>{tier}</strong>
        {rows[tier].length > 0 ? <ol className={styles.list + " " + styles.entries} role="list" aria-label={copy.tier + " " + tier}>
          {rows[tier].map((id, index) => {
            const name = names.get(id) ?? String(id);
            return (
              <li className={styles.entry} key={id}>
                <span>{name}</span>
                {controls && <div className={styles.group}>
                  <select id={controls.idPrefix + id} aria-label={copy.move + " · " + name} value={tier} disabled={busy}
                    onChange={event => controls.move(id, tier, event.target.value as Tier)}>
                    {tierNames.map(option => <option value={option} key={option}>{copy.tier} {option}</option>)}
                  </select>
                  <button type="button" disabled={busy || index === 0} aria-label={copy.up + " · " + name}
                    onClick={() => controls.reorder(tier, index, -1)}>{copy.up}</button>
                  <button type="button" disabled={busy || index === rows[tier].length - 1} aria-label={copy.down + " · " + name}
                    onClick={() => controls.reorder(tier, index, 1)}>{copy.down}</button>
                  <button type="button" disabled={busy} aria-label={copy.remove + " · " + name}
                    onClick={() => controls.remove(tier, id)}>{copy.remove}</button>
                </div>}
              </li>
            );
          })}
        </ol> : <div className={styles.entries}><span className={styles.muted}>—</span></div>}
      </li>
    ))}
  </ul>;
}

function editable(data: MyTierList) {
  return { data, rows: data.rows, shared: Boolean(data.shareId), dirty: false };
}

function TierEditor({ locale, scope, current, brawlers, baseline, shareLink, onSave, onCopyLink, onRetry, onSignIn }: CommunityTierListProps & {
  baseline: MyTierList;
}) {
  const copy = getParticipationMessages(locale);
  const guest = getCommunityGuestMessages(locale);
  const sharing = getCommunityShareMessages(locale);
  const idPrefix = useId() + "-move-";
  const picker = useRef<HTMLSelectElement>(null);
  const nextFocus = useRef<number | "picker" | null>(null);
  const [draft, setDraft] = useState(() => editable(baseline));
  const [addition, setAddition] = useState<number | null>(null);
  const [rank, setRank] = useState<Tier>("S");
  const [notice, setNotice] = useState("");
  const { busy, error, run } = useParticipationAction();
  const newer = baseline.revision > draft.data.revision;
  if (newer && !draft.dirty) setDraft(editable(baseline));
  const problem = newer && draft.dirty ? "REVISION_CONFLICT" : error;
  const blocked = problem === "REVISION_CONFLICT" || problem === "SCOPE_CHANGED" || problem === "ACCOUNT_MISMATCH"
    || problem === "LOGIN_REQUIRED" || problem === "ONBOARDING_REQUIRED";
  const canEdit = current && Boolean(onSave);
  const ids = new Set(tierNames.flatMap(tier => draft.rows[tier]));
  const available = brawlers.filter(item => !ids.has(item.id));
  const link = draft.shared && shareLink && draft.data.shareId === shareLink.shareId ? shareLink.href : undefined;

  useEffect(() => {
    const target = nextFocus.current;
    if (target === "picker") picker.current?.focus();
    else if (target !== null) document.getElementById(idPrefix + target)?.focus();
    nextFocus.current = null;
  }, [draft.rows, idPrefix]);

  function update(rows: TierRows) {
    setDraft(previous => ({ ...previous, rows, dirty: true }));
    setNotice("");
  }

  const controls = canEdit ? {
    idPrefix,
    move(id: number, from: Tier, to: Tier) {
      if (from === to || !tierNames.includes(to)) return;
      nextFocus.current = id;
      update({ ...draft.rows, [from]: draft.rows[from].filter(item => item !== id), [to]: [...draft.rows[to], id] });
    },
    reorder(tier: Tier, index: number, offset: -1 | 1) {
      const items = [...draft.rows[tier]];
      const target = index + offset;
      if (target < 0 || target >= items.length) return;
      [items[index], items[target]] = [items[target], items[index]];
      nextFocus.current = items[target];
      update({ ...draft.rows, [tier]: items });
    },
    remove(tier: Tier, id: number) {
      nextFocus.current = "picker";
      update({ ...draft.rows, [tier]: draft.rows[tier].filter(item => item !== id) });
    },
  } : undefined;

  function save(shared: boolean) {
    if (!onSave || blocked) return;
    setNotice("");
    void run(() => onSave({ scope, revision: draft.data.revision, rows: draft.rows, shared }), saved => {
      setDraft(editable(saved));
      setNotice(copy.saved);
    });
  }

  if (problem === "NOT_FOUND") return <ParticipationProblem locale={locale} error={problem} />;
  return <>
    {!current && <p className={styles.muted}>{copy.previous}</p>}
    {canEdit && <div className={styles.group}>
      <label className={styles.field}><span>{copy.selectBrawler}</span>
        <select ref={picker} value={addition ?? ""} disabled={busy || blocked || !available.length}
          onChange={event => setAddition(event.target.value ? Number(event.target.value) : null)}>
          <option value="">{copy.noImage}</option>
          {available.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label className={styles.field}><span>{copy.tier}</span>
        <select value={rank} disabled={busy || blocked} onChange={event => setRank(event.target.value as Tier)}>
          {tierNames.map(tier => <option key={tier} value={tier}>{tier}</option>)}
        </select>
      </label>
      <button type="button" disabled={busy || blocked || addition === null || ids.has(addition) || ids.size >= 256}
        onClick={() => {
          if (addition === null || ids.has(addition) || ids.size >= 256) return;
          update({ ...draft.rows, [rank]: [...draft.rows[rank], addition] });
          setAddition(null);
        }}>{copy.add}</button>
    </div>}
    {!ids.size && <p className={styles.muted}>{copy.empty}</p>}
    <TierMatrix locale={locale} rows={draft.rows} brawlers={brawlers} controls={controls} busy={busy || blocked} />
    {canEdit && <label className={styles.check}>
      <input type="checkbox" checked={draft.shared} disabled={busy || blocked}
        onChange={event => {
          const shared = event.target.checked;
          setDraft(previous => ({ ...previous, shared, dirty: true }));
          setNotice("");
        }} />
      {copy.share}
    </label>}
    {canEdit && <p className={styles.muted}>{copy.shareHint}</p>}
    <div className={styles.group}>
      {canEdit && <button type="button" className={styles.primary} disabled={busy || blocked || !draft.dirty}
        onClick={() => save(draft.shared)}>{guest.save}</button>}
      {!current && onSave && draft.data.shareId && <button type="button" disabled={busy || blocked}
        onClick={() => save(false)}>{copy.revoke}</button>}
      {link && onCopyLink && !blocked && <button type="button" disabled={busy} onClick={() => {
        setNotice("");
        void run(() => onCopyLink(link), () => setNotice(sharing.copied));
      }}>{sharing.copy}</button>}
    </div>
    {problem && <ParticipationProblem locale={locale} error={problem} onRetry={onRetry} onSignIn={onSignIn} />}
    <ParticipationStatus locale={locale} busy={busy} message={notice} />
  </>;
}
