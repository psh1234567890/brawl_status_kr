import { getCommunityShareMessages } from "../../i18n/communityShareMessages";
import { getComponentMessages } from "../../i18n/componentMessages";
import { numberLocales, type Locale } from "../../i18n/config";
import type { BattleOutcome } from "../../types/brawl";

export type CommunityShareCardData = { capturedAt: string } & (
  | { kind: "profile"; trophies?: number; victories?: number }
  | { kind: "battle"; modeId?: string; mapId?: number; result?: BattleOutcome; brawlerId?: number; trophyChange?: number }
  | { kind: "map"; mapId?: number; modeId?: string }
  | { kind: "brawler"; brawlerId: number }
  | { kind: "team"; brawlerIds: readonly number[] }
  | { kind: "build"; brawlerId?: number; gadgetId?: number | null; starPowerId?: number | null; gearIds?: readonly number[] }
);

export type CommunityShareLabels = {
  mode?: string; map?: string; brawler?: string; team?: readonly string[];
  gadget?: string; starPower?: string; gears?: readonly string[];
};

export type CommunityShareField =
  | "trophies" | "victories" | "modeId" | "mapId" | "result" | "brawlerId" | "trophyChange"
  | "brawlerIds" | "gadgetId" | "starPowerId" | "gearIds";

type FieldValue = string | number | readonly number[];
type DisplayRow = { field: CommunityShareField; label: string; value: string };

export type CommunityShareSelection = {
  kind: CommunityShareCardData["kind"];
  capturedAt: string;
  locale: Locale;
  fields: Partial<Record<CommunityShareField, FieldValue>>;
  preview: { title: string; capturedAtLabel: string; capturedAtText: string; rows: readonly DisplayRow[]; alt: string };
};

function valuesFor(card: CommunityShareCardData): Partial<Record<CommunityShareField, FieldValue | null>> {
  switch (card.kind) {
    case "profile": return { trophies: card.trophies, victories: card.victories };
    case "battle": return { modeId: card.modeId, mapId: card.mapId, result: card.result,
      brawlerId: card.brawlerId, trophyChange: card.trophyChange };
    case "map": return { mapId: card.mapId, modeId: card.modeId };
    case "brawler": return { brawlerId: card.brawlerId };
    case "team": return { brawlerIds: card.brawlerIds };
    case "build": return { brawlerId: card.brawlerId, gadgetId: card.gadgetId, starPowerId: card.starPowerId, gearIds: card.gearIds };
  }
}

function isShareField(field: CommunityShareField, value: unknown): value is FieldValue {
  switch (field) {
    case "modeId": return typeof value === "string" && /^[a-z0-9_-]+$/i.test(value);
    case "result": return value === "victory" || value === "defeat" || value === "draw";
    case "brawlerIds":
    case "gearIds":
      return Array.isArray(value) && (field === "brawlerIds" ? value.length === 3 : value.length > 0)
        && value.every(id => Number.isSafeInteger(id));
    default: return typeof value === "number" && Number.isFinite(value);
  }
}

export function projectCommunityShareCard(
  locale: Locale, card: CommunityShareCardData, labels: CommunityShareLabels,
  availableFields: readonly CommunityShareField[], selectedFields: readonly CommunityShareField[],
) {
  const copy = getCommunityShareMessages(locale);
  const { battleLog: battle, brawlerDetails: build, profile } = getComponentMessages(locale);
  const fieldLabels: Record<CommunityShareField, string> = {
    trophies: battle.trophies, victories: profile.victories3v3, modeId: battle.mode, mapId: battle.map,
    result: battle.result, brawlerId: battle.brawler, trophyChange: copy.trophyChange,
    brawlerIds: copy.team, gadgetId: build.gadgets, starPowerId: build.starPowers, gearIds: build.gears,
  };
  const catalogLabels = {
    modeId: labels.mode, mapId: labels.map, brawlerId: labels.brawler,
    gadgetId: labels.gadget, starPowerId: labels.starPower,
  };
  const local = numberLocales[locale];
  const number = new Intl.NumberFormat(local);
  const signed = new Intl.NumberFormat(local, { signDisplay: "exceptZero" });
  const list = new Intl.ListFormat(local, { type: "conjunction" });
  const values = valuesFor(card);
  const available = new Set(availableFields);
  const selected = new Set(selectedFields);
  const choices: { field: CommunityShareField; label: string; selected: boolean }[] = [];
  const fields: CommunityShareSelection["fields"] = {};
  const rows: DisplayRow[] = [];

  for (const field of Object.keys(values) as CommunityShareField[]) {
    const value = values[field];
    if (!available.has(field) || !isShareField(field, value)) continue;
    choices.push({ field, label: fieldLabels[field], selected: selected.has(field) });
    if (!selected.has(field)) continue;

    let display: string;
    if (field === "brawlerIds" || field === "gearIds") {
      const names = field === "brawlerIds" ? labels.team : labels.gears;
      display = list.format((value as readonly number[]).map((id, index) => names?.[index] || String(id)));
    } else if (field === "result") {
      display = battle[value as BattleOutcome];
    } else if (field in catalogLabels) {
      display = catalogLabels[field as keyof typeof catalogLabels] || String(value);
    } else {
      display = (field === "trophyChange" ? signed : number).format(value as number);
    }
    fields[field] = Array.isArray(value) ? [...value] : value;
    rows.push({ field, label: fieldLabels[field], value: display });
  }

  const timestamp = new Date(card.capturedAt);
  const valid = Number.isFinite(timestamp.getTime());
  const capturedAtText = valid ? new Intl.DateTimeFormat(local, {
    dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
  }).format(timestamp) + " UTC" : "";
  const title = copy[card.kind];
  const alt = [title, copy.capturedAt + " " + capturedAtText, ...rows.map(row => row.label + " " + row.value)].join("\n");
  const selection: CommunityShareSelection = {
    kind: card.kind, locale, capturedAt: valid ? timestamp.toISOString() : "", fields,
    preview: { title, capturedAtLabel: copy.capturedAt, capturedAtText, rows, alt },
  };
  return { choices, selection, valid };
}
