"use client";

import { useId, useState } from "react";
import { getCommunityGuestMessages } from "../../i18n/communityGuestMessages";
import { getParticipationMessages } from "../../i18n/communityParticipationMessages";
import { getComponentMessages } from "../../i18n/componentMessages";
import { numberLocales, type Locale } from "../../i18n/config";
import type { CommunityRating, RatingScope, RatingsResult, Tier } from "../../utils/communityParticipation";
import type { CommunityMemberRecovery } from "./CommunityMemberProblem";
import { ParticipationLoading, ParticipationProblem, ParticipationStatus, ParticipationScope, ratingScopeKey, useParticipationAction,
  type ParticipationChoice, type ParticipationReply, type ParticipationSnapshot, type ParticipationViewer } from "./CommunityParticipationState";
import styles from "./CommunityParticipation.module.css";

type RatingTarget = Pick<CommunityRating, "brawlerId" | "gearId">;
export type ParticipationBattleStats = {
  brawlerId: number;
  modeId: number;
  period: string;
  samples: number;
  winRate: number | null;
  tier?: Tier | null;
};

export type CommunityRatingsProps = CommunityMemberRecovery & {
  locale: Locale;
  scopeVersion: number;
  viewer: ParticipationViewer;
  scope: RatingScope;
  modeName?: string;
  target: RatingTarget;
  brawlers: readonly ParticipationChoice[];
  gears: readonly ParticipationChoice[];
  result?: ParticipationSnapshot<RatingsResult>;
  battleStats?: ParticipationBattleStats;
  scopeChoices?: readonly { scope: RatingScope; name: string }[];
  onScopeChange?: (scope: RatingScope) => void;
  onTargetChange?: (target: RatingTarget) => void;
  onRate?: (input: { scope: RatingScope; rating: CommunityRating }) => Promise<ParticipationReply<{ saved: true }>>;
};

export default function CommunityRatings(props: CommunityRatingsProps) {
  const id = useId();
  const { locale, scope, modeName, target, brawlers, gears, scopeChoices, scopeVersion, result,
    viewer, onScopeChange, onTargetChange, onRetry, onSignIn } = props;
  const copy = getParticipationMessages(locale);
  const { battleLog } = getComponentMessages(locale);
  const scopeId = ratingScopeKey(scope);
  const current = result?.scopeVersion === scopeVersion ? result : null;
  const ratings = current?.state === "ready" && current.data.source === "community"
    && ratingScopeKey(current.data.scope) === scopeId ? current.data : null;

  return (
    <section className={styles.panel} aria-labelledby={id}>
      <h2 id={id}>{copy.rating}</h2>
      <ParticipationScope locale={locale} scope={scope} modeName={modeName} />
      {onScopeChange && scopeChoices && <label className={styles.field}><span>{copy.season} · {copy.patch} · {copy.mode}</span>
        <select value={scopeId} onChange={event => {
          const choice = scopeChoices.find(item => ratingScopeKey(item.scope) === event.target.value);
          if (choice) onScopeChange(choice.scope);
        }}>
          {scopeChoices.map(item => <option key={ratingScopeKey(item.scope)} value={ratingScopeKey(item.scope)}>{item.name}</option>)}
        </select>
      </label>}
      {onTargetChange && <div className={styles.samples}>
        <label className={styles.field}><span>{battleLog.brawler}</span>
          <select value={target.brawlerId} onChange={event => onTargetChange({ brawlerId: Number(event.target.value), gearId: 0 })}>
            {brawlers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className={styles.field}><span>{copy.gear}</span>
          <select value={target.gearId} onChange={event => onTargetChange({ ...target, gearId: Number(event.target.value) })}>
            <option value={0}>{copy.base}</option>
            {gears.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      </div>}
      {current?.state === "error"
        ? <ParticipationProblem locale={locale} error={current.error} onRetry={onRetry} onSignIn={onSignIn} />
        : ratings ? <RatingBody key={JSON.stringify([locale, scopeVersion, viewer, scopeId, target.brawlerId, target.gearId])} {...props} ratings={ratings} />
          : <ParticipationLoading locale={locale} />}
    </section>
  );
}

const balanceChoices = [{ value: -1, label: "weak" }, { value: 0, label: "fair" }, { value: 1, label: "strong" }] as const;

function RatingBody({ locale, scope, target, ratings, viewer, battleStats, onRate, onRetry, onSignIn }: CommunityRatingsProps & {
  ratings: RatingsResult;
}) {
  const copy = getParticipationMessages(locale);
  const guest = getCommunityGuestMessages(locale);
  const { battleLog, history } = getComponentMessages(locale);
  const number = new Intl.NumberFormat(numberLocales[locale]);
  const average = new Intl.NumberFormat(numberLocales[locale], { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat(numberLocales[locale], { style: "percent", maximumFractionDigits: 1 });
  const summary = ratings.items.find(item => item.brawlerId === target.brawlerId && item.gearId === target.gearId);
  const mine = viewer === "member"
    ? ratings.mine.find(item => item.brawlerId === target.brawlerId && item.gearId === target.gearId) : undefined;
  const stat = battleStats?.brawlerId === target.brawlerId && battleStats.modeId === scope.modeId ? battleStats : null;
  const enough = !!summary && summary.participants >= ratings.minimum && summary.average !== null;
  const id = useId();
  const [stars, setStars] = useState(mine?.stars ?? 0);
  const [balance, setBalance] = useState<CommunityRating["balance"]>(mine?.balance);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useParticipationAction();
  const locked = error === "SCOPE_CHANGED" || error === "REVISION_CONFLICT" || error === "ACCOUNT_MISMATCH"
    || error === "LOGIN_REQUIRED" || error === "ONBOARDING_REQUIRED";
  const canRate = ratings.current && viewer === "member" && Boolean(onRate);
  const valid = stars >= 1 && (target.gearId !== 0 || balance !== undefined);

  function save() {
    if (!onRate || !valid || locked) return;
    setSaved(false);
    const rating = { ...target, stars, ...(target.gearId === 0 ? { balance } : {}) };
    void run(() => onRate({ scope, rating }), () => setSaved(true));
  }

  if (error === "NOT_FOUND") return <ParticipationProblem locale={locale} error={error} />;

  return <>
    {!ratings.current && <p className={styles.muted}>{copy.previous}</p>}
    <div className={styles.samples}>
      <section aria-label={copy.stats}>
        <h3>{copy.stats}</h3>
        {stat ? <>
          <p>{stat.period}</p>
          <p>{copy.sample} {number.format(stat.samples)}</p>
          {stat.winRate !== null && <p>{battleLog.winRate} {percent.format(stat.winRate / 100)}</p>}
          {stat.tier && <p>{copy.tier} {stat.tier}</p>}
        </> : <p className={styles.muted}>{history.noData}</p>}
      </section>
      <section aria-label={copy.rating}>
        <h3>{copy.rating}</h3>
        <p>{copy.participants} {number.format(summary?.participants ?? 0)}</p>
        {!enough ? <p className={styles.muted}>{copy.insufficient} · {number.format(ratings.minimum)}</p>
          : <>
            <p>{copy.average} {average.format(summary.average!)}</p>
            {summary.tier && <p>{copy.tier} {summary.tier}</p>}
            {summary.balance && <div className={styles.meta}>
              {balanceChoices.map(({ label }) => <span key={label}>{copy[label]} {number.format(summary.balance![label])}</span>)}
            </div>}
          </>}
      </section>
    </div>
    {(canRate || mine) && <fieldset className={styles.fields} disabled={!canRate || busy || locked}>
      <fieldset className={styles.fields}>
        <legend className={styles.legend}>{copy.stars}</legend>
        <div className={styles.group}>
          {[1, 2, 3, 4, 5].map(value => <label className={styles.check} key={value}>
            <input type="radio" name={id + "-stars"} checked={stars === value}
              onChange={() => { setStars(value); setSaved(false); }} />
            {number.format(value)} <span aria-hidden="true">★</span>
          </label>)}
        </div>
      </fieldset>
      {target.gearId === 0 && <fieldset className={styles.fields}>
        <legend className={styles.legend}>{copy.balance}</legend>
        <div className={styles.group}>
          {balanceChoices.map(({ value, label }) => <label className={styles.check} key={value}>
            <input type="radio" name={id + "-balance"} checked={balance === value}
              onChange={() => { setBalance(value); setSaved(false); }} />
            {copy[label]}
          </label>)}
        </div>
      </fieldset>}
      {canRate && <div className={styles.group}>
        <button type="button" className={styles.primary} disabled={!valid || busy || locked} onClick={save}>{guest.save}</button>
      </div>}
    </fieldset>}
    {error && <ParticipationProblem locale={locale} error={error} onRetry={onRetry} onSignIn={onSignIn} />}
    <ParticipationStatus locale={locale} busy={busy} message={saved ? copy.saved : ""} />
  </>;
}
