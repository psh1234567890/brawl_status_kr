import { describe, expect, it } from "vitest";
import { locales, type Locale } from "../config";
import { formatComparisonValue } from "./comparisonMessages";

const RELEASE_DAY = Date.UTC(2020, 0, 2) / 86_400_000;
// Intl may separate groups with different space characters depending on the ICU version.
const withPlainSpaces = (value: string) => value.replace(/\s/g, " ");

describe("comparison mini game values", () => {
  it("writes health with each language's number format and unit", () => {
    const expected: Record<Locale, string> = {
      ko: "체력 12,345", en: "12,345 HP", ja: "HP 12,345", "pt-br": "12.345 HP",
      es: "12.345 PS", tr: "12.345 can", de: "12.345 HP", fr: "12 345 PV",
      it: "12.345 PS", ru: "12 345 ОЗ",
    };
    for (const locale of locales) {
      expect(withPlainSpaces(formatComparisonValue(locale, "higher-lower", 12_345)), locale).toBe(expected[locale]);
    }
  });

  it("writes release dates in the reader's format without shifting the UTC day", () => {
    expect(formatComparisonValue("ko", "release-order", RELEASE_DAY)).toBe("2020. 1. 2.");
    expect(formatComparisonValue("en", "release-order", RELEASE_DAY)).toBe("Jan 2, 2020");
    expect(formatComparisonValue("de", "release-order", RELEASE_DAY)).toBe("02.01.2020");
    for (const locale of locales) {
      const value = formatComparisonValue(locale, "release-order", RELEASE_DAY);
      expect(value, locale).toContain("2020");
      expect(value, locale).not.toBe("2020-01-02");
    }
  });
});
