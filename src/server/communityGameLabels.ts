import "server-only";
import type { Locale } from "../i18n/config";
import type { GameCard, GameLabels } from "../utils/communityGameCard";
import { translateAbilityName, translateBrawlerName, translateGearName, translateMapName, translateModeName } from "../utils/brawlTranslations";
import { brawlerCatalog, mapCatalog, modeCatalog } from "./detailCatalog";

// Only resolve catalog names for fields that were actually published.
// A retired entry or an unavailable catalog falls back to the stored numeric ID.
export async function gameLabels(card: GameCard, locale: Locale): Promise<GameLabels> {
  const labels: GameLabels = {};
  const mapId = "mapId" in card && card.mapId;
  const modeId = "modeId" in card && card.modeId;
  const brawlerId = "brawlerId" in card && card.brawlerId;
  const [maps, modes, brawlers] = await Promise.all([
    mapId ? mapCatalog.read().catch(() => null) : null,
    modeId && !mapId ? modeCatalog.read().catch(() => null) : null,
    brawlerId || card.kind === "team" || card.kind === "build" ? brawlerCatalog.read().catch(() => null) : null,
  ]);
  const map = maps?.byId.get(String(mapId));
  if (map) labels.map = translateMapName(map.name, locale);
  if (modeId) {
    const mode = String(map?.gameMode?.id) === modeId ? map?.gameMode : modes?.byId.get(modeId);
    if (mode) labels.mode = translateModeName(mode.name,locale);
  }
  const name = (id: number) => {
    const item = brawlers?.byId.get(String(id));
    return item ? translateBrawlerName(item.name,locale) : String(id);
  };
  if (brawlerId) labels.brawler = name(brawlerId);
  if (card.kind === "team") labels.team = card.brawlerIds.map(name);
  if (card.kind === "build") {
    if (card.gearIds) labels.gears = card.gearIds.map(id => translateGearName(id,String(id),locale));
    for (const item of brawlers?.byId.values() ?? []) {
      if (card.gadgetId) {
        const ability = item.gadgets?.find(a => a.id === card.gadgetId);
        if (ability) labels.gadget = translateAbilityName(ability.id,ability.name,locale);
      }
      if (card.starPowerId) {
        const ability = item.starPowers?.find(a => a.id === card.starPowerId);
        if (ability) labels.starPower = translateAbilityName(ability.id,ability.name,locale);
      }
    }
  }
  return labels;
}
