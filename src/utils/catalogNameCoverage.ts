import { locales, type Locale } from "../i18n/config";
import { hasCatalogMap, hasCatalogMode } from "./catalogNameLookup";
import { getCatalogNames } from "./catalogNames";

export type UnnamedCatalogNames = {
  /** Mode identifier to the locales that would show it as it arrived. */
  modes: Record<string, Locale[]>;
  /** English map name to the locales that would show it in English. */
  maps: Record<string, Locale[]>;
};

/**
 * Lists the modes and maps that at least one locale has no name for.
 * English is the source language of map names, so it never lacks one.
 */
export function findUnnamedCatalogNames(modes: Iterable<string>, maps: Iterable<string>): UnnamedCatalogNames {
  const unnamed: UnnamedCatalogNames = { modes: {}, maps: {} };
  const modeList = [...new Set(modes)].filter(Boolean);
  const mapList = [...new Set(maps)].filter(Boolean);
  for (const locale of locales) {
    const names = getCatalogNames(locale);
    for (const mode of modeList) {
      if (!hasCatalogMode(mode, names)) (unnamed.modes[mode] ??= []).push(locale);
    }
    if (locale === "en") continue;
    for (const map of mapList) {
      if (!hasCatalogMap(map, names)) (unnamed.maps[map] ??= []).push(locale);
    }
  }
  return unnamed;
}

export function hasUnnamedCatalogNames(unnamed: UnnamedCatalogNames) {
  return Object.keys(unnamed.modes).length > 0 || Object.keys(unnamed.maps).length > 0;
}
