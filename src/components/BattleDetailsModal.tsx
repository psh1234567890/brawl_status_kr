"use client";

import GameCardSlot from "./community/GameCardSlot";
import { battleCards } from "../utils/communityGameSources";
import { useEffect } from "react";
import type { Locale } from "../i18n/config";
import { getComponentMessages } from "../i18n/componentMessages";
import { formatSecondsDuration } from "../i18n/formatters";
import type { BattleLogItem, BattlePlayer } from "../types/brawl";
import {
  checkIsFriendly,
  checkIsRanked,
  getNormalizedBattleResult,
  getPrimaryBrawler,
} from "../utils/brawlHelpers";
import {
  translateBrawlerName,
  translateMapName,
  translateModeName,
} from "../utils/brawlTranslations";
import BrawlImage from "./BrawlImage";
import { BattleOutcome, TrophyDelta } from "./BattleResult";
import GameModeIcon from "./GameModeIcon";
import StatSymbol from "./StatSymbol";

interface BattleDetailsModalProps {
  battle: BattleLogItem;
  playerTag?: string;
  onClose: () => void;
  onSelectPlayer: (tag: string) => void;
  locale?: Locale;
}

export default function BattleDetailsModal({
  battle,
  playerTag,
  onClose,
  onSelectPlayer,
  locale = "ko",
}: BattleDetailsModalProps) {
  useCloseOnEscape(onClose);
  const outcome = getNormalizedBattleResult(battle);
  const copy = getComponentMessages(locale).battleDetails;
  const isRanked = checkIsRanked(battle);
  const isFriendly = checkIsFriendly(battle);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="battle-dialog-title"
        className="relative max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-2xl sm:max-w-4xl sm:rounded-xl sm:p-6"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={copy.close}
          className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-xl font-black text-slate-700 transition-colors hover:bg-slate-200"
        >
          ×
        </button>

        <header className="grid gap-4 pr-12 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <BattleTypeBadge friendly={isFriendly} ranked={isRanked} locale={locale} />
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-black text-slate-600">
                {battle.battle.duration ? formatSecondsDuration(locale, battle.battle.duration) : copy.noTime}
              </span>
            </div>
            <h2 id="battle-dialog-title" className="flex min-w-0 items-start gap-2 text-2xl font-black text-slate-950 sm:text-3xl">
              <GameModeIcon mode={battle.event.mode} size={32} />
              <span className="min-w-0 [overflow-wrap:anywhere]">{translateModeName(battle.event.mode, locale) || copy.friendly}</span>
            </h2>
            <p className="mt-1 text-sm font-bold text-slate-500 [overflow-wrap:anywhere]">
              {translateMapName(battle.event.map, locale) || copy.friendlyBattle}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-left sm:min-w-44 sm:text-right">
            <p className="text-3xl font-black">
              <BattleOutcome outcome={outcome} label={copy[outcome]} rank={battle.battle.rank} />
            </p>
            {battle.battle.trophyChange !== undefined && !isRanked && !isFriendly ? (
              <p className="mt-1 text-sm font-bold">
                <TrophyDelta value={battle.battle.trophyChange} locale={locale} label={copy.trophies} />
              </p>
            ) : isRanked ? (
              <p className="mt-1 text-xs font-black text-slate-500">{copy.rankedDeltaUnavailable}</p>
            ) : null}
          </div>
        </header>
        {playerTag && <GameCardSlot key={battle.battleTime} locale={locale} sources={battleCards(battle,playerTag).map(card => {
          const members = [...(battle.battle.teams ?? []).flat(), ...(battle.battle.players ?? [])];
          const name = (id:number) => {
            const brawler = members.map(getPrimaryBrawler).find(b => b?.id === id);
            return brawler?.name ? translateBrawlerName(brawler.name,locale) : String(id);
          };
          return {card, labels:card.kind === "team" ? { team:card.brawlerIds.map(name) }
            : card.kind === "battle" ? {
              mode:card.modeId && battle.event.mode ? translateModeName(battle.event.mode,locale) : undefined,
              map:card.mapId && battle.event.map ? translateMapName(battle.event.map,locale) : undefined,
              brawler:card.brawlerId ? name(card.brawlerId) : undefined,
            } : {} };
        })} />}

        <div className="mt-5">
          {battle.battle.teams?.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {battle.battle.teams.map((team, index) => (
                <TeamBlock
                  key={team.map((player) => player.tag).join("-")}
                  label={`${copy.team} ${index + 1}`}
                  players={team}
                  ranked={isRanked}
                  starPlayerTag={battle.battle.starPlayer?.tag}
                  onSelectPlayer={onSelectPlayer}
                  locale={locale}
                />
              ))}
            </div>
          ) : battle.battle.players?.length ? (
            <TeamBlock
              label={copy.participants}
              players={battle.battle.players}
              ranked={isRanked}
              starPlayerTag={battle.battle.starPlayer?.tag}
              onSelectPlayer={onSelectPlayer}
              locale={locale}
            />
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm font-bold text-slate-500">
              {copy.noParticipants}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function TeamBlock({
  label,
  players,
  ranked,
  starPlayerTag,
  onSelectPlayer,
  locale,
}: {
  label: string;
  players: BattlePlayer[];
  ranked: boolean;
  starPlayerTag?: string;
  onSelectPlayer: (tag: string) => void;
  locale: Locale;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <h3 className="mb-3 text-sm font-black text-slate-600">{label}</h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {players.map((player) => (
          <PlayerCard
            key={player.tag}
            player={player}
            ranked={ranked}
            starPlayerTag={starPlayerTag}
            onSelectPlayer={onSelectPlayer}
            locale={locale}
          />
        ))}
      </div>
    </section>
  );
}

function PlayerCard({
  player,
  ranked,
  starPlayerTag,
  onSelectPlayer,
  locale,
}: {
  player: BattlePlayer;
  ranked: boolean;
  starPlayerTag?: string;
  onSelectPlayer: (tag: string) => void;
  locale: Locale;
}) {
  const brawler = getPrimaryBrawler(player) ?? { id: 0, name: "Unknown", trophies: 0 };
  const displayName = translateBrawlerName(brawler.name ?? "Unknown", locale);
  const copy = getComponentMessages(locale).battleDetails;

  return (
    <button
      type="button"
      onClick={() => onSelectPlayer(player.tag)}
      className="min-w-0 rounded-lg border border-slate-200 bg-white p-2 text-left transition-colors hover:border-blue-300 hover:bg-blue-50 focus:outline-none focus:ring-4 focus:ring-blue-100"
    >
      <div className="flex flex-col items-start gap-2">
        <BrawlImage
          src={`https://cdn.brawlify.com/brawlers/borders/${brawler.id ?? 0}.png`}
          alt={displayName || copy.unknown}
          width={52}
          height={52}
          fallbackText={displayName.slice(0, 1) || "?"}
          className="h-12 w-12 shrink-0 rounded-lg bg-slate-50 object-cover"
        />
        <div className="w-full min-w-0 [overflow-wrap:anywhere]">
          <p className="text-sm font-black text-slate-950">{player.name ?? player.tag}</p>
          <p className="text-xs font-bold text-slate-500">{displayName}</p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-black text-slate-500">
          {ranked ? copy.ranked : (
            <>
              <StatSymbol kind="trophy" size={13} />
              <span>{brawler.trophies ?? 0} {copy.trophies}</span>
            </>
          )}
        </span>
        {starPlayerTag === player.tag ? (
          <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-black text-amber-700">
            {copy.starPlayer}
          </span>
        ) : null}
      </div>
    </button>
  );
}

function BattleTypeBadge({
  friendly,
  ranked,
  locale,
}: {
  friendly: boolean;
  ranked: boolean;
  locale: Locale;
}) {
  const copy = getComponentMessages(locale).battleDetails;
  const label = friendly ? copy.friendly : ranked ? copy.ranked : copy.normal;
  const className = friendly
    ? "border-amber-200 bg-amber-50 text-amber-700"
    : ranked
      ? "border-red-200 bg-red-50 text-red-700"
      : "border-emerald-200 bg-emerald-50 text-emerald-700";

  return (
    <span className={`rounded-md border px-2 py-1 text-xs font-black ${className}`}>
      {label}
    </span>
  );
}

function useCloseOnEscape(onClose: () => void) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
}
