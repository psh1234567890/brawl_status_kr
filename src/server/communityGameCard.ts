import "server-only";
import { CommunityError } from "../utils/community";
import { parseGameCard, type GameCard, type SavedGameCard } from "../utils/communityGameCard";
import { brawlerCatalog, mapCatalog, modeCatalog } from "./detailCatalog";

const outcomes = ["victory","defeat","draw"] as const;
type Packed = (number | null)[];
function invalid(): never { throw new CommunityError(400, "INVALID_BODY"); }

// Stable format. Discriminators and positions must not be reassigned. NULL
// represents an omitted value, including when the actual value could be zero.
export function packGameCard(card: GameCard): Packed {
  switch (card.kind) {
    case "profile": return [1,card.trophies ?? null,card.victories ?? null];
    case "battle": return [2,card.mapId ?? null,card.modeId ? Number(card.modeId) : null,card.brawlerId ?? null,
      card.result ? outcomes.indexOf(card.result) : null,card.trophyChange ?? null];
    case "map": return [3,card.mapId ?? null,card.modeId ? Number(card.modeId) : null];
    case "brawler": return [4,card.brawlerId];
    case "team": return [5,...card.brawlerIds];
    case "build": return [6,card.brawlerId ?? null,card.gadgetId ?? null,card.starPowerId ?? null,
      card.gearIds?.[0] ?? null,card.gearIds?.[1] ?? null];
  }
}

export function savedGameCard(data: Packed, createdAt: Date): SavedGameCard | undefined {
  const [code,a,b,c,d,e] = data;
  const modeId = b == null ? null : String(b);
  let raw: Record<string, unknown>;
  switch (code) {
    case 1: raw = { kind:"profile", trophies:a, victories:b }; break;
    case 2: raw = { kind:"battle", mapId:a, modeId, brawlerId:c, result:d == null ? null : outcomes[d], trophyChange:e }; break;
    case 3: raw = { kind:"map", mapId:a, modeId }; break;
    case 4: raw = { kind:"brawler", brawlerId:a }; break;
    case 5: raw = { kind:"team", brawlerIds:[a,b,c] }; break;
    case 6: raw = { kind:"build", brawlerId:a, gadgetId:b, starPowerId:c, gearIds:d == null ? null : e == null ? [d] : [d,e] }; break;
    default: return;
  }
  try {
    const card = parseGameCard(Object.fromEntries(Object.entries(raw).filter(([,value]) => value !== null)));
    const canonical = packGameCard(card);
    if (data.length !== canonical.length || data.some((v,i) => v !== canonical[i])) return;
    return { ...card, capturedAt: createdAt.toISOString() };
  } catch { return; } // A malformed legacy attachment must not break the post.
}

export async function prepareGameCard(value: unknown) {
  if (value === undefined) return;
  if (process.env.COMMUNITY_SHARING_ENABLED !== "1") throw new CommunityError(403, "FORBIDDEN");
  const card = parseGameCard(value);
  if (card.kind === "battle" || card.kind === "map") {
    if (card.mapId) {
      const map = (await mapCatalog.read()).byId.get(String(card.mapId));
      if (!map || (card.modeId && String(map.gameMode?.id) !== card.modeId)) invalid();
    } else if (card.modeId && !(await modeCatalog.read()).byId.has(card.modeId)) invalid();
  }
  const ids = card.kind === "team" ? card.brawlerIds : "brawlerId" in card && card.brawlerId ? [card.brawlerId] : [];
  if (ids.length || (card.kind === "build" && (card.gadgetId || card.starPowerId))) {
    const { byId } = await brawlerCatalog.read();
    if (ids.some(id => !byId.has(String(id)))) invalid();
    if (card.kind === "build") {
      const candidates = card.brawlerId ? [byId.get(String(card.brawlerId))!] : Array.from(byId.values());
      if (!candidates.some(brawler =>
        (!card.gadgetId || brawler.gadgets?.some(a => a.id === card.gadgetId)) &&
        (!card.starPowerId || brawler.starPowers?.some(a => a.id === card.starPowerId)))) invalid();
    }
  }
  return packGameCard(card);
}
