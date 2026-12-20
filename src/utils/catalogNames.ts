import { mapDict, modeDict } from "../constants/brawl";
import { gameNames70 } from "../constants/generatedGameNames70";
import { generatedModeDisplayDict } from "../constants/generatedBrawlTranslations";
import { generatedEnglishModeDisplayDict, generatedJapaneseMapDict, generatedJapaneseModeDisplayDict } from "../constants/generatedBrawlJapaneseTranslations";
import { generatedAdditionalMapDicts, generatedAdditionalModeDicts } from "../constants/generatedBrawlAdditionalTranslations";
import type { Locale } from "../i18n/config";
import { getComponentMessages } from "../i18n/componentMessages";
import { translateCatalogMap, translateCatalogMode, type CatalogNames } from "./catalogNameLookup";

const modeNameFallbackDict: Record<string, string> = {
  "5V5 BRAWL BALL": "5대5 브롤 볼",
  "5V5 GEM GRAB": "5대5 젬 그랩",
  "5V5 KNOCKOUT": "5대5 녹아웃",
  "5V5 WIPEOUT": "5대5 클린 아웃",
  BOUNTY: "바운티",
  "BRAWL BALL": "브롤 볼",
  DUELS: "듀얼",
  "DUO SHOWDOWN": "듀오 쇼다운",
  FRIENDLY: "친선",
  "FRIENDLY BATTLE": "친선 경기",
  "GEM GRAB": "젬 그랩",
  HEIST: "하이스트",
  "HOT ZONE": "핫 존",
  KNOCKOUT: "녹아웃",
  "SOLO SHOWDOWN": "솔로 쇼다운",
  "TRIO SHOWDOWN": "트리오 쇼다운",
  WIPEOUT: "클린 아웃",
};

// Prefer the normal feed as soon as it catches up with the game's new names.
const englishModes = { ...gameNames70.en.modes, ...generatedEnglishModeDisplayDict };
function buildCatalogNames(locale: Locale): CatalogNames {
  const copy = getComponentMessages(locale);
  // The game files name neither of these: a battle without an event mode is counted as `friendly`,
  // and the public API reports `unknown` for a mode it cannot identify.
  const unlisted = { friendly: copy.battleLog.friendly, unknown: copy.battleDetails.unknown };
  if (locale === "en") return { maps: {}, modes: [englishModes, unlisted], englishModes };
  const supplement = gameNames70[locale];
  const maps = locale === "ja" ? generatedJapaneseMapDict : generatedAdditionalMapDicts[locale] ?? mapDict;
  const modes = locale === "ja" ? generatedJapaneseModeDisplayDict : generatedAdditionalModeDicts[locale];
  return {
    maps: { ...supplement.maps, ...maps },
    englishModes,
    modes: modes
      ? [modes, supplement.modes, unlisted]
      : [modeDict, generatedModeDisplayDict, supplement.modes, modeNameFallbackDict, unlisted],
  };
}

const catalogByLocale = new Map<Locale, CatalogNames>();

export function getCatalogNames(locale: Locale): CatalogNames {
  const cached = catalogByLocale.get(locale);
  if (cached) return cached;
  const names = buildCatalogNames(locale);
  catalogByLocale.set(locale, names);
  return names;
}

export function translateMapName(name: string | null | undefined, locale: Locale = "ko") {
  return translateCatalogMap(name, getCatalogNames(locale));
}

export function translateModeName(name: string | null | undefined, locale: Locale = "ko") {
  return translateCatalogMode(name, locale, getCatalogNames(locale));
}
