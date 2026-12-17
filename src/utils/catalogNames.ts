import { mapDict, modeDict } from "../constants/brawl";
import { generatedModeDisplayDict } from "../constants/generatedBrawlTranslations";
import { generatedEnglishModeDisplayDict, generatedJapaneseMapDict, generatedJapaneseModeDisplayDict } from "../constants/generatedBrawlJapaneseTranslations";
import { generatedAdditionalMapDicts, generatedAdditionalModeDicts } from "../constants/generatedBrawlAdditionalTranslations";
import type { Locale } from "../i18n/config";
import { translateCatalogMap, translateCatalogMode, type CatalogNames } from "./catalogNameLookup";

const modeNameFallbackDict: Record<string, string> = {
  "5V5 BRAWL BALL": "5대5 브롤 볼",
  "5V5 GEM GRAB": "5대5 젬 그랩",
  "5V5 KNOCKOUT": "5대5 녹아웃",
  "5V5 WIPEOUT": "5대5 와이프아웃",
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
  WIPEOUT: "와이프아웃",
};

export function getCatalogNames(locale: Locale): CatalogNames {
  const englishModes = generatedEnglishModeDisplayDict;
  if (locale === "en") return { maps: {}, modes: [englishModes], englishModes };
  if (locale === "ja") return { maps: generatedJapaneseMapDict, modes: [generatedJapaneseModeDisplayDict], englishModes };
  return {
    maps: generatedAdditionalMapDicts[locale] ?? mapDict,
    englishModes,
    modes: generatedAdditionalModeDicts[locale]
      ? [generatedAdditionalModeDicts[locale]]
      : [modeDict, generatedModeDisplayDict, modeNameFallbackDict],
  };
}

const catalogByLocale = new Map<Locale, CatalogNames>();

function namesFor(locale: Locale) {
  const cached = catalogByLocale.get(locale);
  if (cached) return cached;
  const names = getCatalogNames(locale);
  catalogByLocale.set(locale, names);
  return names;
}

export function translateMapName(name: string | null | undefined, locale: Locale = "ko") {
  return translateCatalogMap(name, namesFor(locale));
}

export function translateModeName(name: string | null | undefined, locale: Locale = "ko") {
  return translateCatalogMode(name, locale, namesFor(locale));
}
