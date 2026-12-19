import { describe, expect, it } from "vitest";
import { mapDict } from "../constants/brawl";
import { generatedAdditionalMapDicts } from "../constants/generatedBrawlAdditionalTranslations";
import { locales, type Locale } from "../i18n/config";
import { translateMapName, translateModeDescription, translateModeName } from "./brawlTranslations";
import { findUnnamedCatalogNames, hasUnnamedCatalogNames } from "./catalogNameCoverage";
import { GAME_MODE_ICON_IDS } from "./gameModeIcons";
import { lookupLooseName } from "./translationLookup";

/** Spellings the public battle and rotation APIs use, next to the name the catalog pages use for the same mode. */
const apiAndCatalogSpellings = [
  ["gemGrab", "Gem Grab"],
  ["brawlBall", "Brawl Ball"],
  ["heist", "Heist"],
  ["bounty", "Bounty"],
  ["hotZone", "Hot Zone"],
  ["knockout", "Knockout"],
  ["wipeout", "Wipeout"],
  ["duels", "Duels"],
  ["soloShowdown", "Solo Showdown"],
  ["duoShowdown", "Duo Showdown"],
  ["trioShowdown", "Trio Showdown"],
  ["hotZone2v2", "Hot Zone 2v2"],
  ["brawlBall5V5", "Brawl Ball 5v5"],
  ["knockout5V5", "Knockout 5v5"],
  ["wipeout5V5", "Wipeout 5v5"],
  ["gemGrab5V5", "Gem Grab 5v5"],
  ["brawlArena", "Brawl Arena"],
  ["basketBrawl", "Basket Brawl"],
  ["volleyBrawl", "Volley Brawl"],
  ["paintBrawl", "Paint Brawl"],
  ["bossFight", "Boss Fight"],
  ["roboRumble", "Robo Rumble"],
  ["bigGame", "Big Game"],
  ["lastStand", "Last Stand"],
  ["loneStar", "Lone Star"],
  ["trophyEscape", "Trophy Escape"],
] as const;

describe("mode and map names in all ten locales", () => {
  it("names every mode the public API and the catalog pages use", () => {
    const identifiers = [
      ...apiAndCatalogSpellings.flat(),
      ...Object.keys(GAME_MODE_ICON_IDS),
      "friendly",
      "unknown",
    ];
    expect(findUnnamedCatalogNames(identifiers, []).modes).toEqual({});
  });

  it.each(locales)("shows the same mode name on the search and catalog screens in %s", (locale) => {
    for (const [api, catalog] of apiAndCatalogSpellings) {
      expect(translateModeName(api, locale), api).toBe(translateModeName(catalog, locale));
      expect(translateModeName(api, locale), api).not.toBe(api);
      // The game files hold two Boss Fight variations with one name and different descriptions.
      if (api === "bossFight") continue;
      expect(translateModeDescription(api, "fallback", locale), api)
        .toBe(translateModeDescription(catalog, "fallback", locale));
    }
  });

  it("translates the API spellings that only the game's other spellings list", () => {
    const expected: Record<Locale, [hotZone: string, hotZone2v2: string, brawlBall5v5: string]> = {
      ko: ["핫 존", "2대2 핫 존", "5대5 브롤 볼"],
      en: ["Hot Zone", "Hot Zone 2v2", "Brawl Ball 5v5"],
      ja: ["ホットゾーン", "2対2ホットゾーン", "5対5ブロストライカー"],
      "pt-br": ["Zona Estratégica", "Zona Estratégica 2x2", "Fute-Brawl 5x5"],
      es: ["Zona Restringida", "Zona Restringida 2c2", "Balón Brawl 5c5"],
      tr: ["Sıcak Bölge", "Sıcak Bölge 2'ye 2", "Savaş Topu 5'e 5"],
      de: ["Hotzone", "Duo-Hotzone", "Brawlball 5v5"],
      fr: ["Zone Réservée", "Zone Réservée 2c2", "Brawlball 5c5"],
      it: ["Dominio", "Dominio 2v2", "Footbrawl 5v5"],
      ru: ["Горячая Зона", "Горячая Зона 2 На 2", "Броулбол 5 На 5"],
    };
    for (const locale of locales) {
      // The game files use non-breaking spaces in some names.
      expect([
        translateModeName("hotZone", locale),
        translateModeName("hotZone2v2", locale),
        translateModeName("brawlBall5V5", locale),
      ].map(name => name.replace(/\s/g, " ")), locale).toEqual(expected[locale]);
    }
    expect(translateModeDescription("hotZone2v2", "fallback", "de")).toBe("Nimm alle Hotzones ein!");
  });

  it("uses the game's own Korean name for Wipeout on every screen", () => {
    for (const spelling of ["wipeout", "Wipeout", "WIPEOUT"]) {
      expect(translateModeName(spelling, "ko"), spelling).toBe("클린 아웃");
    }
    expect(translateModeName("wipeout5V5", "ko")).toBe("5대5 클린 아웃");
    expect(translateModeName("5V5 WIPEOUT", "ko")).toBe("5대5 클린 아웃");
  });

  it("names battles without an event mode and modes the API cannot identify", () => {
    for (const locale of locales) {
      expect(translateModeName("friendly", locale), locale).not.toBe("friendly");
      expect(translateModeName("unknown", locale), locale).not.toBe("unknown");
    }
    expect(translateModeName("friendly", "ko")).toBe("친선");
    expect(translateModeName("unknown", "ko")).toBe("알 수 없음");
    expect(translateModeName("friendly", "de")).toBe("Freundschaft");
  });

  it("reports a mode or map that has no name, with the locales that lack it", () => {
    const unnamed = findUnnamedCatalogNames(["gemGrab", "futureMode9"], ["Backyard Bowl", "Player Made Map 42"]);
    expect(unnamed.modes).toEqual({ futureMode9: [...locales] });
    expect(unnamed.maps).toEqual({ "Player Made Map 42": locales.filter(locale => locale !== "en") });
    expect(hasUnnamedCatalogNames(unnamed)).toBe(true);
    expect(hasUnnamedCatalogNames(findUnnamedCatalogNames(["gemGrab"], ["Backyard Bowl"]))).toBe(false);
    for (const locale of locales) {
      expect(translateModeName("futureMode9", locale)).toBe("futureMode9");
      expect(translateMapName("Player Made Map 42", locale)).toBe("Player Made Map 42");
    }
  });

  it("names every map that is enabled in the game in all locales", () => {
    const enabled = new Set(Object.values(generatedAdditionalMapDicts).flatMap(names => Object.keys(names)));
    expect(enabled.size).toBeGreaterThan(300);
    expect(findUnnamedCatalogNames([], enabled).maps).toEqual({});
  });

  it("does not lose names for retired maps", () => {
    // Known gap: the generator for these eight locales skips maps that the game has disabled,
    // so a stored battle on a retired map is shown in English. Japanese lacks ten maps.
    // Lower a limit when a regeneration closes part of the gap.
    const limits: Record<Locale, number> = {
      ko: 0, en: 0, ja: 10, "pt-br": 611, es: 611, tr: 611, de: 611, fr: 611, it: 611, ru: 611,
    };
    const unnamed = Object.values(findUnnamedCatalogNames([], Object.keys(mapDict)).maps);
    for (const locale of locales) {
      const missing = unnamed.filter(lacking => lacking.includes(locale)).length;
      expect(missing, locale).toBeLessThanOrEqual(limits[locale]);
    }
  });
});

describe("lookupLooseName", () => {
  const names = { "Hot Zone": "A", HotZone2v2: "B", "Belle's Rock": "C", "Same Key": "D", samekey: "E" };

  it("matches spellings that differ only in case, spacing or punctuation", () => {
    expect(lookupLooseName(names, "hotZone")).toBe("A");
    expect(lookupLooseName(names, "hotZone2V2")).toBe("B");
    expect(lookupLooseName(names, "Hot Zone 2v2")).toBe("B");
    expect(lookupLooseName(names, " Belles Rock ")).toBe("C");
  });

  it("prefers the exact spelling and does not guess between spellings that disagree", () => {
    expect(lookupLooseName(names, "Same Key")).toBe("D");
    expect(lookupLooseName(names, "samekey")).toBe("E");
    expect(lookupLooseName(names, "SAME-KEY")).toBeUndefined();
    expect(lookupLooseName(names, "Hot Zone 3v3")).toBeUndefined();
    expect(lookupLooseName(names, "")).toBeUndefined();
    expect(lookupLooseName(names, null)).toBeUndefined();
  });
});
