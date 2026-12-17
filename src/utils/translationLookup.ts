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

const normalizedMapLookups = new WeakMap<Record<string, string>, Map<string, string | null>>();

function normalizeMapKey(name: string) {
  return name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function lookupMapName(record: Record<string, string>, name: string) {
  const exact = lookupByName(record, name);
  if (exact) return exact;

  let lookup = normalizedMapLookups.get(record);
  if (!lookup) {
    lookup = new Map();
    for (const [key, value] of Object.entries(record)) {
      const normalized = normalizeMapKey(key);
      if (!normalized) continue;
      const previous = lookup.get(normalized);
      lookup.set(normalized, previous === undefined || previous === value ? value : null);
    }
    normalizedMapLookups.set(record, lookup);
  }
  return lookup.get(normalizeMapKey(name)) ?? undefined;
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
  if (!value || value !== value.toLocaleUpperCase(numberLocales[locale])) return value;
  if (value === "8-BIT") return value;
  const localeName = numberLocales[locale];
  return value
    .toLocaleLowerCase(localeName)
    .replace(/(^|[\s-])(\p{L})/gu, (_, prefix: string, letter: string) =>
      `${prefix}${letter.toLocaleUpperCase(localeName)}`,
    )
    .replace(/\b5v5\b/giu, "5v5")
    .replace(/\b3v3\b/giu, "3v3");
}
