import type { Locale } from "../i18n/config";
import { cleanName, lookupByName, lookupMapName, formatEnglishDisplayName, formatLocalizedDisplayName } from "./translationLookup";

export type CatalogNames = {
  maps: Record<string, string>;
  modes: Record<string, string>[];
  englishModes: Record<string, string>;
};

export function translateCatalogMap(name: string | null | undefined, names: CatalogNames) {
  const clean = cleanName(name);
  return lookupMapName(names.maps, clean) ?? clean;
}

export function translateCatalogMode(name: string | null | undefined, locale: Locale, names: Pick<CatalogNames, "modes">) {
  const clean = cleanName(name);
  let translated = clean;
  for (const dictionary of names.modes) {
    const match = lookupByName(dictionary, clean);
    if (match !== undefined) {
      translated = match;
      break;
    }
  }
  if (locale === "en") return formatEnglishDisplayName(translated);
  if (locale === "ko" || locale === "ja") return translated;
  return formatLocalizedDisplayName(translated, locale);
}
