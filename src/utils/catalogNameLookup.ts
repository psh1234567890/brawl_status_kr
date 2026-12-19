import type { Locale } from "../i18n/config";
import { cleanName, lookupByName, lookupLooseName, formatEnglishDisplayName, formatLocalizedDisplayName } from "./translationLookup";

export type CatalogNames = {
  maps: Record<string, string>;
  modes: Record<string, string>[];
  englishModes: Record<string, string>;
};

/** An exact spelling in any dictionary wins over a loose match in an earlier one. */
function findMode(dictionaries: Record<string, string>[], name: string) {
  for (const dictionary of dictionaries) {
    const match = lookupByName(dictionary, name);
    if (match !== undefined) return match;
  }
  for (const dictionary of dictionaries) {
    const match = lookupLooseName(dictionary, name);
    if (match !== undefined) return match;
  }
  return undefined;
}

/** False when the mode would be shown as the identifier it arrived with. */
export function hasCatalogMode(name: string | null | undefined, names: Pick<CatalogNames, "modes">) {
  return findMode(names.modes, cleanName(name)) !== undefined;
}

/** False when the map would be shown under the English name it arrived with. */
export function hasCatalogMap(name: string | null | undefined, names: Pick<CatalogNames, "maps">) {
  return lookupLooseName(names.maps, name) !== undefined;
}

export function translateCatalogMap(name: string | null | undefined, names: CatalogNames) {
  const clean = cleanName(name);
  return lookupLooseName(names.maps, clean) ?? clean;
}

export function translateCatalogMode(
  name: string | null | undefined,
  locale: Locale,
  names: Pick<CatalogNames, "modes"> & Partial<Pick<CatalogNames, "englishModes">>,
) {
  const clean = cleanName(name);
  const translated = findMode(names.modes, clean) ?? clean;
  if (locale === "en") return formatEnglishDisplayName(translated);
  if (locale === "ko" || locale === "ja") return translated;
  const english = names.englishModes ? findMode([names.englishModes], clean) : undefined;
  return formatLocalizedDisplayName(translated, locale, english ?? clean);
}
