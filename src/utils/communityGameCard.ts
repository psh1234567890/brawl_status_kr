import { CommunityError } from "./community";
import type { BattleOutcome } from "../types/brawl";

export type GameCard =
  | { kind: "profile"; trophies?: number; victories?: number }
  | { kind: "battle"; mapId?: number; modeId?: string; brawlerId?: number; result?: BattleOutcome; trophyChange?: number }
  | { kind: "map"; mapId?: number; modeId?: string }
  | { kind: "brawler"; brawlerId: number }
  | { kind: "team"; brawlerIds: number[] }
  | { kind: "build"; brawlerId?: number; gadgetId?: number; starPowerId?: number; gearIds?: number[] };

export type GameLabels = {
  map?: string; mode?: string; brawler?: string; team?: string[];
  gadget?: string; starPower?: string; gears?: string[];
};
export type SavedGameCard = GameCard & { capturedAt: string };
const fields = {
  profile: ["trophies","victories"],
  battle: ["mapId","modeId","brawlerId","result","trophyChange"],
  map: ["mapId","modeId"],
  brawler: ["brawlerId"],
  team: ["brawlerIds"],
  build: ["brawlerId","gadgetId","starPowerId","gearIds"],
} as const;
export type GameCardField = typeof fields[keyof typeof fields][number];
function invalid(): never { throw new CommunityError(400, "INVALID_BODY"); }
function int(value: unknown, min = 1, max = 2147483647) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) invalid();
  return value;
}
function validate(key: string, value: unknown) {
  switch (key) {
    case "trophies": case "victories": return int(value, 0);
    case "trophyChange": return int(value, -100000, 100000);
    case "modeId":
      if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value)) invalid();
      int(Number(value)); return value;
    case "result":
      if (value !== "victory" && value !== "defeat" && value !== "draw") invalid();
      return value;
    case "gearIds": case "brawlerIds":
      if (!Array.isArray(value) || (key === "gearIds" ? !value.length || value.length > 2 : value.length !== 3)
        || new Set(value).size !== value.length) invalid();
      return Array.from(value, id => key === "gearIds" ? int(id,62000000,62000018) : int(id));
    default: return int(value);
  }
}

// Never spread player, match, or presentation objects into the network payload.
// The client projects only selected keys. The server rejects any additional key.
export function parseGameCard(value: unknown): GameCard {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  const input = value as Record<string, unknown>;
  if (typeof input.kind !== "string" || !Object.hasOwn(fields,input.kind)) invalid();
  const kind = input.kind as GameCard["kind"];
  const allowed: readonly string[] = fields[kind];
  const keys = Object.keys(input).filter(k => k !== "kind");
  if (!keys.length || keys.some(k => !allowed.includes(k))) invalid();
  return { kind, ...Object.fromEntries(keys.map(key => [key, validate(key,input[key])])) } as GameCard;
}

export function selectedGameCard(source: GameCard, selected: readonly string[]) {
  if (new Set(selected).size !== selected.length || selected.some(key => key === "kind" || !Object.hasOwn(source,key))) invalid();
  return parseGameCard({ kind: source.kind, ...Object.fromEntries(selected.map(key => [key, Reflect.get(source,key)])) });
}
