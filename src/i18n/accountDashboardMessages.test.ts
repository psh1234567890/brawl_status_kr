import { describe, expect, it } from "vitest";
import { accountDashboardMessages } from "./accountDashboardMessages";
import { locales } from "./config";

describe("account dashboard messages", () => {
  it("places the rank number inside each language's own wording", () => {
    for (const locale of locales) {
      expect(accountDashboardMessages[locale].rank.match(/\{rank\}/g), locale).toHaveLength(1);
    }
    expect(accountDashboardMessages.ko.rank.replace("{rank}", "3")).toBe("3위");
    expect(accountDashboardMessages.en.rank.replace("{rank}", "3")).toBe("Rank 3");
    expect(accountDashboardMessages.ja.rank.replace("{rank}", "3")).toBe("3位");
  });

  it("does not fall back to English for status text in other languages", () => {
    const english = accountDashboardMessages.en;
    const keys = Object.keys(english).sort();
    for (const locale of locales) {
      const copy = accountDashboardMessages[locale];
      expect(Object.keys(copy).sort(), locale).toEqual(keys);
      if (locale === "en") continue;
      for (const key of ["loading", "unavailable", "unranked", "noBests", "noRecent", "noActivity"] as const) {
        expect(copy[key].trim(), `${locale}.${key}`).not.toBe("");
        expect(copy[key], `${locale}.${key}`).not.toBe(english[key]);
      }
    }
  });
});
