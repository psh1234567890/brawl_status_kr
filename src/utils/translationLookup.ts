import { numberLocales, type Locale } from "../i18n/config";

export function cleanName(name: string | null | undefined) {
  return name?.trim() ?? "";
}

export function lookupByName(record: Record<string, string>, name: string | null | undefined) {
  const clean = cleanName(name);
  if (!clean) {
    return undefined;
  }

  return record[clean] ?? record[clean.toUpperCase()];
}

const looseLookups = new WeakMap<Record<string, string>, Map<string, string | null>>();

/** `hotZone2v2`, `HotZone2v2` and `Hot Zone 2v2` share one key. */
function looseKey(name: string) {
  return name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * Finds a name by its exact spelling, then by a spelling that differs only in case, spacing or punctuation.
 * The public API, the game files and the catalog spell the same mode or map differently.
 * Spellings whose translations disagree are not matched.
 */
export function lookupLooseName(record: Record<string, string>, name: string | null | undefined) {
  const exact = lookupByName(record, name);
  if (exact) return exact;

  let lookup = looseLookups.get(record);
  if (!lookup) {
    lookup = new Map();
    for (const [key, value] of Object.entries(record)) {
      const loose = looseKey(key);
      if (!loose) continue;
      const previous = lookup.get(loose);
      lookup.set(loose, previous === undefined || previous === value ? value : null);
    }
    looseLookups.set(record, lookup);
  }
  return lookup.get(looseKey(cleanName(name))) ?? undefined;
}

export function formatEnglishDisplayName(value: string) {
  if (!value || value !== value.toUpperCase()) return value;
  if (value === "8-BIT") return value;
  return value
    .toLowerCase()
    .replace(/(^|[\s-])([a-z])/g, (_, prefix: string, letter: string) =>
      `${prefix}${letter.toUpperCase()}`,
    )
    .replace(/\b5v5\b/gi, "5v5")
    .replace(/\b3v3\b/gi, "3v3");
}

export function formatLocalizedDisplayName(value: string, locale: Locale) {
  const localeName = numberLocales[locale];
  // Team sizes such as "5x5" and "2c2" are lower case inside otherwise upper-case game names.
  const letters = value.replace(/\d\p{Ll}\d/gu, "");
  if (!value || letters !== letters.toLocaleUpperCase(localeName)) return value;
  if (value === "8-BIT") return value;
  return value
    .toLocaleLowerCase(localeName)
    .replace(/(^|[\s-])(\p{L})/gu, (_, prefix: string, letter: string) =>
      `${prefix}${letter.toLocaleUpperCase(localeName)}`,
    )
    .replace(/\b5v5\b/giu, "5v5")
    .replace(/\b3v3\b/giu, "3v3");
}
