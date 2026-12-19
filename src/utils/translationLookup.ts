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

/** The game files write a line break as the two characters `\n` and a quotation mark as `\q`. */
export function cleanGameText(value: string) {
  return value.replace(/\s*\\n\s*/g, " ").replace(/\\q/g, "\"").trim();
}

export function formatEnglishDisplayName(rawValue: string) {
  const value = cleanGameText(rawValue);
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

const wordKey = (word: string) => word.replace(/[^\p{L}\p{N}]/gu, "").toUpperCase();

/**
 * Turns the game's upper-case names into title case.
 * `englishName` is the same item's English name. A word found in it is a name the translation kept
 * (SPIKE, EL PRIMO), so it follows English rules: Turkish rules would turn its I into a dotless ı.
 */
export function formatLocalizedDisplayName(rawValue: string, locale: Locale, englishName?: string | null) {
  const value = cleanGameText(rawValue);
  const localeName = numberLocales[locale];
  if (!value || value === "8-BIT") return value;
  const keptWords = new Set(englishName ? cleanGameText(englishName).split(/[^\p{L}\p{N}]+/u).map(wordKey) : []);
  const rulesFor = (piece: string) => (keptWords.has(wordKey(piece)) ? "en-US" : localeName);
  // A kept name can carry a local ending after an apostrophe: BELLENSTEIN'IN is "Bellenstein'ın".
  const titleCase = (text: string) => text.replace(/[^\s-]+/g, word => {
    const pieces = word.split(/(['’])/);
    return pieces
      .map(piece => piece.toLocaleLowerCase(rulesFor(piece)))
      .join("")
      .replace(/^\p{L}/u, letter => letter.toLocaleUpperCase(rulesFor(pieces[0])));
  });
  // Team sizes such as "5x5" and "2c2" are lower case inside otherwise upper-case game names.
  const letters = value.replace(/\d\p{Ll}\d/gu, "");
  if (letters === letters.toLocaleUpperCase(localeName)) {
    return titleCase(value).replace(/\b5v5\b/giu, "5v5").replace(/\b3v3\b/giu, "3v3");
  }

  // A few names are upper case except for a joining word or a note: "LARRY ile LAWRIE", "MEGA BOSS İKİLİ (20 oyunculu)".
  // A single upper-case word in an otherwise normal name is an abbreviation and stays.
  const words = value.split(/\s+/).filter(word => /\p{L}/u.test(word));
  const isUpperWord = (word: string) =>
    word.replace(/[^\p{L}]/gu, "").length > 1 && word === word.toLocaleUpperCase(localeName);
  if (words.filter(isUpperWord).length * 2 <= words.length) return value;
  return value.replace(/\S+/g, word => (isUpperWord(word) ? titleCase(word) : word));
}
