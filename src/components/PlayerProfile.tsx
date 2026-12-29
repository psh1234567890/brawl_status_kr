import { rankDict } from "../constants/ranks";
import { numberLocales, type Locale } from "../i18n/config";
import { getComponentMessages } from "../i18n/componentMessages";
import { formatDays, formatDuration } from "../i18n/formatters";
import { statStatusMessages } from "../i18n/statStatusMessages";
import { statValue, type StatState } from "../utils/statStatus";
import type { PlayerData } from "../types/brawl";
import { getPlayerIconUrl } from "../utils/brawlAssets";
import BrawlImage from "./BrawlImage";
import RankedLeagueIcon from "./RankedLeagueIcon";
import GameModeIcon from "./GameModeIcon";
import StatSymbol from "./StatSymbol";
import type { ReactNode } from "react";

interface PlayerProfileProps {
  playerData: PlayerData;
  nameColor: string;
  streakCount: number;
  playTime: { hours: number; minutes: number };
  recentMatches?: number;
  recentWinRate?: number;
  /** Tells a win rate that is loading or failed to load apart from one with no battles behind it. */
  recentState?: StatState;
  actions?: ReactNode;
  actionsLabel?: string;
  locale?: Locale;
}

export default function PlayerProfile({
  playerData,
  nameColor,
  streakCount,
  playTime,
  recentMatches = 0,
  recentWinRate = 0,
  recentState = recentMatches > 0 ? "value" : "none",
  actions,
  actionsLabel,
  locale = "ko",
}: PlayerProfileProps) {
  const copy = getComponentMessages(locale).profile;
  const hubCopy = {
    ko: { recent: "최근 전투 승률", missing: "최근 전투 없음", stats: "프로필 통계", tag: "플레이어 태그", recentCount: "전투 표본" },
    en: { recent: "Recent win rate", missing: "No recent battles", stats: "Profile stats", tag: "Player tag", recentCount: "Battles sampled" },
    ja: { recent: "最近の勝率", missing: "最近のバトルなし", stats: "プロフィール統計", tag: "プレイヤータグ", recentCount: "集計バトル" },
    "pt-br": { recent: "Taxa de vitórias recente", missing: "Sem batalhas recentes", stats: "Estatísticas do perfil", tag: "Tag do jogador", recentCount: "Batalhas analisadas" },
    es: { recent: "Tasa de victorias reciente", missing: "Sin batallas recientes", stats: "Estadísticas del perfil", tag: "Etiqueta del jugador", recentCount: "Batallas analizadas" },
    tr: { recent: "Son galibiyet oranı", missing: "Son savaş yok", stats: "Profil istatistikleri", tag: "Oyuncu etiketi", recentCount: "İncelenen savaşlar" },
    de: { recent: "Siegquote der letzten Kämpfe", missing: "Keine aktuellen Kämpfe", stats: "Profilstatistiken", tag: "Spielertag", recentCount: "Ausgewertete Kämpfe" },
    fr: { recent: "Taux de victoire récent", missing: "Aucun combat récent", stats: "Statistiques du profil", tag: "Tag du joueur", recentCount: "Combats analysés" },
    it: { recent: "Tasso di vittorie recente", missing: "Nessuna battaglia recente", stats: "Statistiche del profilo", tag: "Tag giocatore", recentCount: "Battaglie analizzate" },
    ru: { recent: "Доля побед в последних боях", missing: "Нет недавних боёв", stats: "Показатели профиля", tag: "Тег игрока", recentCount: "Учтено боёв" },
  }[locale];
  return (
    <section className="w-full overflow-hidden border-b border-slate-200 bg-white" aria-label={copy.profileIcon}>
      <div className="py-2 sm:py-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {playerData.icon ? (
            <BrawlImage
              src={getPlayerIconUrl(playerData.icon.id)}
              alt={copy.profileIcon}
              width={64}
              height={64}
              className="h-12 w-12 shrink-0 -rotate-3 rounded-xl border-4 border-[#ffdf6b] bg-[#ffdf6b] object-cover sm:h-20 sm:w-20"
              fallbackText="P"
            />
          ) : (
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-lg font-black text-slate-400 sm:h-20 sm:w-20">
              P
            </span>
          )}
          <div className="min-w-0">
            <h1 className="text-xl font-black leading-snug tracking-normal text-slate-950 [overflow-wrap:anywhere] sm:text-3xl" style={{ color: `color-mix(in srgb, ${nameColor} 35%, #232238)` }}>
              {playerData.name}
            </h1>
            <p className="mt-0.5 break-all text-xs font-bold text-slate-500" title={hubCopy.tag}>
              {playerData.tag}
            </p>
            <p className="mt-1 flex min-w-0 items-start gap-1 text-sm font-bold text-slate-500">
              {playerData.club ? <StatSymbol kind="shield" size={14} className="mt-0.5 shrink-0" /> : null}
              <span className="min-w-0 [overflow-wrap:anywhere]">{playerData.club ? `${copy.club} ${playerData.club.name}` : copy.noClub}</span>
            </p>
          </div>
        </div>

        <div className="hidden flex-wrap gap-2 sm:justify-end lg:flex">
          <Badge label={copy.highest} value={playerData.highestTrophies.toLocaleString(numberLocales[locale])} icon="trophy" />
          {streakCount > 0 ? <Badge label={copy.streak} value={formatDays(locale, streakCount)} tone="orange" icon="win" /> : null}
        </div>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl bg-[#f5f4fa] p-2 sm:mt-5 sm:grid-cols-3 sm:gap-3 sm:p-4">
        <HeroStat numeric label={copy.currentTrophies} value={playerData.trophies.toLocaleString(numberLocales[locale])}
          icon={<StatSymbol kind="trophy" size={26} />} />
        <HeroStat numeric label={hubCopy.recent} value={statValue(recentState, `${recentWinRate}%`)}
          detail={recentState === "value" ? `${recentMatches.toLocaleString(numberLocales[locale])} ${hubCopy.recentCount}`
            : recentState === "none" ? hubCopy.missing : statStatusMessages[locale][recentState]}
          icon={<StatSymbol kind="win" size={22} className="text-blue-600" />} />
        <div className="col-span-2 sm:col-span-1">
          <HeroStat label={copy.currentRanked}
            value={playerData.rankedRankName ? formatRank(playerData.rankedRankName, playerData.rankedElo, locale) : copy.noRecord}
            icon={<RankedLeagueIcon rankName={playerData.rankedRankName} />} />
        </div>
      </div>
      {actions ? <div className="mt-4 flex flex-wrap gap-2 border-t border-blue-100 pt-4" role="group" aria-label={actionsLabel ?? copy.profileIcon}>{actions}</div> : null}
      </div>

      <div className="pb-3 sm:pb-6">
        <h2 className="text-sm font-bold text-slate-600">{hubCopy.stats}</h2>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        <Stat label={copy.highest} value={playerData.highestTrophies.toLocaleString(numberLocales[locale])} icon={<StatSymbol kind="trophy" />} wide={streakCount <= 0} />
        {streakCount > 0 ? <Stat label={copy.streak} value={formatDays(locale, streakCount)} icon={<StatSymbol kind="win" />} /> : null}
        <Stat
          label={copy.playEstimate}
          value={formatDuration(locale, playTime.hours, playTime.minutes)}
          title={copy.playEstimateTitle}
          icon={<StatSymbol kind="timer" className="text-blue-600" />}
          wide
        />
        <Stat label={copy.expLevel} value={playerData.expLevel} icon={<StatSymbol kind="level" className="text-blue-600" />} />
        <Stat label={copy.victories3v3} value={playerData["3vs3Victories"].toLocaleString(numberLocales[locale])} icon={<StatSymbol kind="players" className="text-blue-600" />} />
        <Stat label={copy.solo} value={playerData.soloVictories.toLocaleString(numberLocales[locale])} icon={<GameModeIcon modeId={48000006} size={32} />} />
        <Stat label={copy.duo} value={playerData.duoVictories.toLocaleString(numberLocales[locale])} icon={<GameModeIcon modeId={48000009} size={32} />} />
        <Stat
          label={copy.allTimeRanked}
          value={formatRank(playerData.highestAllTimeRankedRankName, playerData.highestAllTimeRankedElo, locale)}
          icon={<RankedLeagueIcon rankName={playerData.highestAllTimeRankedRankName} className="h-8 w-8 sm:h-10 sm:w-10" />}
          wide
        />
        <Stat
          label={copy.currentRanked}
          value={formatRank(playerData.rankedRankName, playerData.rankedElo, locale)}
          icon={<RankedLeagueIcon rankName={playerData.rankedRankName} className="h-8 w-8 sm:h-10 sm:w-10" />}
          wide
        />
        <Stat label={copy.roboRumble} value={playerData.bestRoboRumbleTime ?? "-"} icon={<GameModeIcon modeId={48000008} size={32} />} />
        <Stat label={copy.bigBrawler} value={playerData.bestTimeAsBigBrawler ?? "-"} icon={<GameModeIcon modeId={48000007} size={32} />} />
        <Stat
          label={copy.championship}
          value={playerData.isQualifiedFromChampionshipChallenge ? copy.qualified : copy.notQualified}
          icon={<StatSymbol kind="shield" className="text-blue-600" />}
          wide
        />
      </div>
      </div>
    </section>
  );
}

function HeroStat({ label, value, detail, icon, numeric = false }: {
  label: string; value: string; detail?: string; icon: ReactNode; numeric?: boolean;
}) {
  return (
    <div className="min-w-0 px-1 py-1.5 sm:p-3">
      <p className="text-xs font-bold text-slate-500">{label}</p>
      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5 sm:mt-2 sm:gap-2">
        {icon}
        <strong className={`font-extrabold tabular-nums text-blue-700 sm:text-3xl ${numeric ? "min-w-0 [overflow-wrap:anywhere] text-xl sm:whitespace-nowrap" : "min-w-0 break-words text-lg"}`}>{value}</strong>
      </div>
      {detail ? <p className="mt-1 text-[11px] font-medium text-slate-500">{detail}</p> : null}
    </div>
  );
}

function formatRank(rank: string | undefined, elo: number | undefined, locale: Locale) {
  const displayRank = locale === "ko" && rank ? rankDict[rank] ?? rank : rank;
  return displayRank
    ? `${displayRank} (${elo ?? 0})`
    : getComponentMessages(locale).profile.noRecord;
}

function Badge({
  label,
  value,
  tone = "slate",
  icon,
}: {
  label: string;
  value: string;
  tone?: "slate" | "orange";
  icon?: "trophy" | "win";
}) {
  const toneClass =
    tone === "orange"
      ? "border-orange-200 bg-orange-50 text-orange-700"
      : "border-slate-200 bg-slate-50 text-slate-800";

  return (
    <span className={`inline-flex min-h-11 flex-col justify-center rounded-lg border px-3 ${toneClass}`}>
      <span className="text-[11px] font-black text-slate-500">{label}</span>
      <span className="flex items-center gap-1.5 text-sm font-black">
        {icon ? <StatSymbol kind={icon} size={18} /> : null}
        {value}
      </span>
    </span>
  );
}

function Stat({
  label,
  value,
  title,
  wide = false,
  icon,
}: {
  label: string;
  value: string | number;
  title?: string;
  wide?: boolean;
  icon?: ReactNode;
}) {
  return (
    <div
      className={`min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 sm:p-3 ${wide ? "col-span-2 flex items-center justify-between gap-3 sm:block" : ""}`}
      title={title}
    >
      <p className="text-xs font-bold leading-5 text-slate-500 sm:font-black">{label}</p>
      <div className={`flex min-w-0 flex-wrap items-center gap-2 ${wide ? "sm:mt-1" : "mt-1"}`}>
        {icon}
        <p className="min-w-0 break-words text-sm font-black tabular-nums text-slate-950 sm:text-base">{value}</p>
      </div>
    </div>
  );
}
