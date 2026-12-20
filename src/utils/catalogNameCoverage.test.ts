import { describe, expect, it } from "vitest";
import { mapDict } from "../constants/brawl";
import { generatedAdditionalMapDicts } from "../constants/generatedBrawlAdditionalTranslations";
import { locales, type Locale } from "../i18n/config";
import { translateBrawlerName, translateMapName, translateModeDescription, translateModeName } from "./brawlTranslations";
import { gameNames70 } from "../constants/generatedGameNames70";
import { findUnnamedCatalogNames, hasUnnamedCatalogNames } from "./catalogNameCoverage";
import { GAME_MODE_ICON_IDS } from "./gameModeIcons";
import { lookupLooseName } from "./translationLookup";

/** Spellings the public battle and rotation APIs use, next to the name the catalog pages use for the same mode. */
const apiAndCatalogSpellings = [
  ["searchAndDestroy", "Counterlight"],
  ["largeShowdownDuo", "Mega Duo Showdown"],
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
  it("covers the new rotation without confusing similarly named maps with the mode", () => {
    expect(findUnnamedCatalogNames([], Object.keys(gameNames70.ko.maps)).maps).toEqual({});
    expect(translateModeName("searchAndDestroy")).toBe("카운터 라이트");
    expect(translateMapName("Search & Destroy")).toBe("수색과 파괴");
    expect(translateMapName("Search and Destroy")).toBe("수색 및 파괴");
    expect(translateMapName("Pincer Movement")).toBe("협공");
    expect(translateMapName("Emotional Detachment")).toBe("정서적 거리 두기");
    expect(translateMapName("GG 2.0")).toBe("GG 2.0");
    expect(["THUNDER FROGS", "Rey", "RUBY"].map(name => translateBrawlerName(name))).toEqual(["선더 프로그", "레이", "루비"]);
  });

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

  it("names every map in the game files, retired ones included, in all locales", () => {
    const known = new Set(Object.values(generatedAdditionalMapDicts).flatMap(names => Object.keys(names)));
    expect(known.size).toBeGreaterThan(900);
    expect(findUnnamedCatalogNames([], known).maps).toEqual({});
  });

  it("lacks only the ten maps that the game files no longer list", () => {
    // These ten have a hand-written Korean name and no entry in the game files, so the other
    // eight translated locales show the English name. A map added here needs a name in every locale.
    const onlyInKorean = [
      "Deathcap Cave", "Sillhouette", "Slalom", "Iron Corridors", "Splitter",
      "Milky Way", "Overgrown Oasis", "Purple Paradise", "Night Museum", "Pain in the Grass",
    ];
    const unnamed = findUnnamedCatalogNames([], Object.keys(mapDict)).maps;
    expect(Object.keys(unnamed).sort()).toEqual([...onlyInKorean].sort());
    for (const lacking of Object.values(unnamed)) {
      expect(lacking).toEqual(locales.filter(locale => locale !== "ko" && locale !== "en"));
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
