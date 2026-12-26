import type { BattleLogItem, PlayerData } from "../types/brawl";
import { getNormalizedBattleResult, getPrimaryBrawler, getPlayerBrawler } from "./brawlHelpers";
import { GAME_MODE_ICON_IDS } from "./gameModeIcons";
import { normalizePlayerTag } from "./playerTag";
import type { GameCard } from "./communityGameCard";

export function profileCard(player: Pick<PlayerData, "trophies" | "3vs3Victories">): GameCard {
  return { kind:"profile", trophies:player.trophies, victories:player["3vs3Victories"] };
}

// The tag is used only for selecting the player in memory. No participant array,
// event time, player identity or URL is returned, even for a friendly game.
export function battleCards(match: BattleLogItem, playerTag: string) {
  const cards: GameCard[] = [];
  const brawler = getPlayerBrawler(match, playerTag);
  const { battle, event } = match;
  const known = ["victory","defeat","draw"].includes(battle.result ?? "") ||
    (["soloShowdown","duoShowdown","trioShowdown"].includes(event.mode ?? "") && Number.isInteger(battle.rank)) ||
    (["megaShowdown","megaDuoShowdown"].includes(event.mode ?? "") && Number.isInteger(battle.trophyChange));
  const mode = event.mode?.trim().toLowerCase();
  const modeId = mode && Object.hasOwn(GAME_MODE_ICON_IDS,mode) ? GAME_MODE_ICON_IDS[mode] : undefined;
  const card: GameCard = {
    kind:"battle",
    ...(known ? { result:getNormalizedBattleResult(match) } : {}),
    ...(Number.isInteger(battle.trophyChange) ? { trophyChange:battle.trophyChange } : {}),
    ...(brawler?.id ? { brawlerId:brawler.id } : {}),
    ...(modeId ? { modeId:String(modeId) } : {}),
    ...(event.id && event.id > 0 ? { mapId:event.id } : {}),
  };
  if (Object.keys(card).length > 1) cards.push(card);
  const team = battle.teams?.find(row => row.some(p => normalizePlayerTag(p.tag) === normalizePlayerTag(playerTag)));
  const ids = team?.map(p => getPrimaryBrawler(p)?.id);
  if (ids?.length === 3 && ids.every((id): id is number => !!id) && new Set(ids).size === 3) {
    cards.push({ kind:"team", brawlerIds:ids });
  }
  return cards;
}
