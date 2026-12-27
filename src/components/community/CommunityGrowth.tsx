"use client";

import { useId, type CSSProperties } from "react";
import { getCommunityGrowthMessages } from "../../i18n/communityGrowthMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import { getCommunityShareMessages } from "../../i18n/communityShareMessages";
import { getComponentMessages } from "../../i18n/componentMessages";
import { numberLocales, type Locale } from "../../i18n/config";
import { translateBrawlerName } from "../../utils/brawlTranslations";
import { translateModeName } from "../../utils/catalogNames";
import type { CommunityProgress, GrowthBucket, GrowthGroup, GrowthPeriod, GrowthReport, GrowthStats } from "../../utils/communityGrowth";
import CommunityMemberProblem from "./CommunityMemberProblem";
import styles from "./CommunityGrowth.module.css";

type Copy = ReturnType<typeof getCommunityGrowthMessages>;
const periods = ["day", "week", "month"] as const satisfies readonly GrowthPeriod[];

export type CommunityGrowthProps = {
  locale: Locale;
  period: GrowthPeriod;
  scopeVersion: number;
  result: { scopeVersion: number } & (
    | { state: "loading" }
    | { state: "error"; error: string }
    | { state: "ready"; data: GrowthReport }
  );
  onPeriodChange: (period: GrowthPeriod) => void;
  onRetry: () => void;
};

export default function CommunityGrowth({ locale, period, scopeVersion, result, onPeriodChange, onRetry }: CommunityGrowthProps) {
  const heading = useId();
  const copy = getCommunityGrowthMessages(locale);
  const current = result.scopeVersion === scopeVersion ? result : null;
  const data = current?.state === "ready" && current.data.period === period ? current.data : null;
  const error = current?.state === "error" ? current.error : null;
  const loading = !data && !error;

  return (
    <section className={styles.panel} aria-labelledby={heading}>
      <header className={styles.header}>
        <h2 id={heading}>{copy.heading}</h2>
        <label className={styles.period}>
          <span>{copy.period}</span>
          <select value={period} onChange={event => {
            const choice = periods.find(value => value === event.currentTarget.value);
            if (choice && choice !== period) onPeriodChange(choice);
          }}>
            {periods.map(value => <option key={value} value={value}>{copy[value]}</option>)}
          </select>
        </label>
      </header>
      <div role="status" className={styles.status}>{loading ? getCommunityMessages(locale).loading : ""}</div>
      {error && <CommunityMemberProblem locale={locale} error={error} onRetry={onRetry} />}
      {data && <>
        <ActivityPanel copy={copy} locale={locale} activity={data.progress} />
        <BattlePanel copy={copy} locale={locale} report={data} />
      </>}
    </section>
  );
}

function ActivityPanel({ copy, locale, activity }: { copy: Copy; locale: Locale; activity: CommunityProgress }) {
  const heading = useId();
  const number = new Intl.NumberFormat(numberLocales[locale]);
  return (
    <section className={styles.card} aria-labelledby={heading}>
      <h3 id={heading}>{copy.activity}</h3>
      <div className={styles.level}>
        <strong>{copy.level} {number.format(activity.level)}</strong>
        <span>{copy[activity.title]}</span>
      </div>
      <dl className={styles.metrics}>
        <div><dt>{copy.activeDays}</dt><dd>{number.format(activity.activeDays)}</dd></div>
        <div><dt>{copy.points}</dt><dd>{number.format(activity.points)}</dd></div>
      </dl>
      <label className={styles.progress}>
        <span>{copy.nextLevel.replace("{points}", number.format(activity.nextLevel))}</span>
        <progress max={activity.nextLevel} value={activity.points} />
      </label>
      <p className={styles.note}>{copy.activityRule}</p>
      <div className={styles.columns}>
        <div className={styles.stack}>
          <h4>{copy.achievements}</h4>
          {activity.achievements.length ? (
            <ul className={styles.chips} role="list">
              {activity.achievements.map(achievement => (
                <li key={achievement}>{copy[achievement === "guide" ? "guideAchievement" : achievement]}</li>
              ))}
            </ul>
          ) : <p className={styles.note}>{copy.noAchievements}</p>}
        </div>
        {activity.badges.length > 0 && <div className={styles.stack}>
          <h4>{copy.badges}</h4>
          <ul className={styles.chips} role="list">{activity.badges.map(badge => <li key={badge}>{copy[badge]}</li>)}</ul>
        </div>}
      </div>
    </section>
  );
}

function growthFormats(locale: Locale) {
  const language = numberLocales[locale];
  return {
    number: new Intl.NumberFormat(language),
    signed: new Intl.NumberFormat(language, { signDisplay: "exceptZero", maximumFractionDigits: 1 }),
    percent: new Intl.NumberFormat(language, { style: "percent", maximumFractionDigits: 1 }),
    date: new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" }),
    month: new Intl.DateTimeFormat(language, { month: "short", year: "numeric", timeZone: "UTC" }),
  };
}
type Formats = ReturnType<typeof growthFormats>;

function civilDate(value: string) {
  return new Date(value + "T00:00:00Z");
}

function rangeLabel(bucket: GrowthBucket, format: Intl.DateTimeFormat) {
  const endInclusive = new Date(civilDate(bucket.end).getTime() - 86_400_000);
  return format.formatRange(civilDate(bucket.start), endInclusive);
}

function BattlePanel({ copy, locale, report }: { copy: Copy; locale: Locale; report: GrowthReport }) {
  const heading = useId();
  const battle = report.battles;
  const formats = growthFormats(locale);
  const hasBattles = !!battle && (battle.previous.games > 0 || battle.recent.games > 0);
  return (
    <section className={styles.stack} aria-labelledby={heading}>
      <h3 id={heading}>{copy.records}</h3>
      {!battle ? <p className={styles.note}>{copy.noTag}</p> : <>
        <p className={styles.note}>{copy.source}</p>
        {!hasBattles && <p className={styles.empty}>{copy.empty}</p>}
        <TrophyChart copy={copy} formats={formats} period={report.period} battle={battle} />
        {hasBattles && <>
          <Comparison copy={copy} locale={locale} formats={formats} battle={battle} />
          <p className={styles.note}>{copy.minimum.replace("{count}", formats.number.format(report.minimum))}</p>
          <div className={styles.columns}>
            <Rankings copy={copy} locale={locale} formats={formats} title={copy.byBrawler} rows={battle.brawlers} translate={translateBrawlerName} />
            <Rankings copy={copy} locale={locale} formats={formats} title={copy.byMode} rows={battle.modes} translate={translateModeName} />
          </div>
        </>}
      </>}
    </section>
  );
}

type Battles = NonNullable<GrowthReport["battles"]>;
type BattleDetails = { copy: Copy; formats: Formats; battle: Battles };

function TrophyChart({ copy, formats, battle, period }: BattleDetails & { period: GrowthPeriod }) {
  const heading = useId();
  const scale = Math.max(1, ...battle.buckets.map(bucket => Math.abs(bucket.trophyChange ?? 0)));
  const grouped = {
    previous: battle.buckets.filter(bucket => bucket.start < battle.recent.start),
    recent: battle.buckets.filter(bucket => bucket.start >= battle.recent.start),
  };
  return (
    <figure className={styles.card} aria-labelledby={heading}>
      <figcaption id={heading}>{copy.chart}</figcaption>
      <div className={styles.columns}>
        {(["previous", "recent"] as const).map(group => (
          <div className={styles.stack} key={group}>
            <h4>{copy[group]}</h4>
            <ul className={styles.buckets} role="list" aria-label={copy[group]}>
              {grouped[group].map(bucket => {
                const value = bucket.trophyChange;
                const label = period === "week" ? rangeLabel(bucket, formats.date)
                  : (period === "month" ? formats.month : formats.date).format(civilDate(bucket.start));
                const direction = value === null ? "missing" : value === 0 ? "zero" : value > 0 ? "positive" : "negative";
                const fill = { "--grow-width": (Math.abs(value ?? 0) / scale * 50) + "%" } as CSSProperties;
                return (
                  <li key={bucket.start} className={styles.bucket}>
                    <time dateTime={period === "month" ? bucket.start.slice(0, 7) : bucket.start}>{label}</time>
                    <span className={styles.track} data-direction={direction} aria-hidden="true" style={fill} />
                    <span className={value === null ? styles.note : styles.value}>
                      {value === null ? copy.missing : formats.signed.format(value)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </figure>
  );
}

function Comparison({ copy, locale, formats, battle }: BattleDetails & { locale: Locale }) {
  const heading = useId();
  const difference = battle.deltaPoints;
  return (
    <section className={styles.card} aria-labelledby={heading}>
      <h4 id={heading}>{copy.comparison}</h4>
      <p className={styles.level}>
        <span>{copy.difference}</span>
        <strong>{difference === null ? copy.missing : copy.pointsUnit.replace("{value}", formats.signed.format(difference))}</strong>
      </p>
      <div className={styles.columns}>
        {(["previous", "recent"] as const).map(group => (
          <div className={styles.record} key={group}>
            <strong>{copy[group]}</strong>
            <p className={styles.note}>{rangeLabel(battle[group], formats.date)}</p>
            <StatDetails stats={battle[group]} copy={copy} locale={locale} formats={formats} />
          </div>
        ))}
      </div>
    </section>
  );
}

function StatDetails({ copy, locale, formats, stats }: { copy: Copy; locale: Locale; formats: Formats; stats: GrowthStats }) {
  const battle = getComponentMessages(locale).battleLog;
  const share = getCommunityShareMessages(locale);
  return <>
    <dl className={styles.metrics}>
      <div><dt>{copy.games}</dt><dd>{formats.number.format(stats.games)}</dd></div>
      <div><dt>{battle.winRate}</dt><dd>{stats.winRate === null ? copy.missing : formats.percent.format(stats.winRate / 100)}</dd></div>
      <div><dt>{share.trophyChange}</dt><dd>{stats.trophyChange === null ? copy.missing : formats.signed.format(stats.trophyChange)}</dd></div>
    </dl>
    <p className={styles.note}>
      {battle.victory} {formats.number.format(stats.wins)} · {battle.defeat} {formats.number.format(stats.defeats)} · {battle.draw} {formats.number.format(stats.draws)}
      {stats.unknown > 0 && " · " + copy.unknown + " " + formats.number.format(stats.unknown)}
      {stats.missingTrophies > 0 && " · " + copy.missingTrophies + " " + formats.number.format(stats.missingTrophies)}
    </p>
  </>;
}

function Rankings({ copy, locale, formats, title, rows, translate }: {
  copy: Copy;
  locale: Locale;
  formats: Formats;
  title: string;
  rows: GrowthGroup[];
  translate: (name: string, locale: Locale) => string;
}) {
  const heading = useId();
  return (
    <section className={styles.card} aria-labelledby={heading}>
      <h4 id={heading}>{title}</h4>
      {rows.length ? (
        <ul className={styles.ranking} role="list">
          {rows.map(row => <li className={styles.record} key={row.name}>
            <div className={styles.groupHeading}>
              <strong>{translate(row.name, locale)}</strong>
              <span className={styles.rank}>{copy.rank} {row.rank === null ? copy.missing : formats.number.format(row.rank)}</span>
            </div>
            <StatDetails stats={row} copy={copy} locale={locale} formats={formats} />
          </li>)}
        </ul>
      ) : <p className={styles.note}>{copy.noGroups}</p>}
    </section>
  );
}
