import { describe, expect, it } from "vitest";
import { mapDict } from "../constants/brawl";
import {
  generatedAdditionalAbilityByIdDicts,
  generatedAdditionalBrawlerDicts,
  generatedAdditionalMapDicts,
  generatedAdditionalSkinByIdDicts,
} from "../constants/generatedBrawlAdditionalTranslations";
import { locales, type Locale } from "../i18n/config";
import {
  translateAbilityName,
  translateBrawlerDescription,
  translateBrawlerName,
  translateMapName,
  translateModeDescription,
  translateModeName,
  translateSkinName,
} from "./brawlTranslations";
import { cleanGameText, formatLocalizedDisplayName } from "./translationLookup";

const englishBrawlers = Object.keys(generatedAdditionalBrawlerDicts.tr).filter(name => name === name.toUpperCase());
const skinIds = Object.keys(generatedAdditionalSkinByIdDicts.en);

describe("Turkish names", () => {
  it("keeps the dotted i of a brawler's own name", () => {
    const expected: Record<string, string> = {
      SPIKE: "Spike", NITA: "Nita", RICO: "Rico", "EL PRIMO": "El Primo", DYNAMIKE: "Dynamike",
      BIBI: "Bibi", MORTIS: "Mortis", PIPER: "Piper", KIT: "Kit", "8-BIT": "8-BIT",
      "LARRY & LAWRIE": "Larry ile Lawrie",
    };
    for (const [name, shown] of Object.entries(expected)) {
      expect(translateBrawlerName(name, "tr"), name).toBe(shown);
    }
  });

  it("shows no brawler name with a dotless ı that its English name writes as I", () => {
    const wrong = englishBrawlers.filter(name => {
      const shown = translateBrawlerName(name, "tr");
      return generatedAdditionalBrawlerDicts.tr[name] === name && shown.includes("ı");
    });
    expect(wrong).toEqual([]);
  });

  it("still lowers a Turkish word's I to ı", () => {
    expect(translateModeName("hotZone", "tr")).toBe("Sıcak Bölge");
    expect(translateModeName("bossFight", "tr")).toBe("Boss Savaşı");
    expect(translateAbilityName(23000255, "X", "tr")).not.toMatch(/[A-Z]{2}/);
    // Turkish words around a kept name: "KIRMIZI BURUNLU NITA".
    const redNose = skinIds.find(id => generatedAdditionalSkinByIdDicts.en[id] === "RED NOSE NITA");
    expect(redNose).toBeDefined();
    expect(translateSkinName(redNose, "X", "tr")).toBe("Kırmızı Burunlu Nita");
  });

  it("uses English rules only for words the English name of the same item has", () => {
    expect(formatLocalizedDisplayName("ALTIN RICO", "tr", "LOADED RICO")).toBe("Altın Rico");
    expect(formatLocalizedDisplayName("OTOMA-TICK DOLDURMA", "tr", "AUTOMA-TICK RELOAD")).toBe("Otoma-Tick Doldurma");
    expect(formatLocalizedDisplayName("KLASİK 8-BIT", "tr", "8-BIT CLASSIC")).toBe("Klasik 8-Bit");
    expect(formatLocalizedDisplayName("SICAK BÖLGE", "tr", "HOT ZONE")).toBe("Sıcak Bölge");
    expect(formatLocalizedDisplayName("BELLENSTEIN'IN CANAVARI", "tr", "BELLENSTEIN'S MONSTER")).toBe("Bellenstein'ın Canavarı");
    expect(formatLocalizedDisplayName("SICAK BÖLGE 2'YE 2", "tr", "HOT ZONE 2V2")).toBe("Sıcak Bölge 2'ye 2");
    expect(formatLocalizedDisplayName("ALTIN RICO", "tr")).toBe("Altın Rıco");
    expect(formatLocalizedDisplayName("ROCKSTAR COLT", "de", "ROCKSTAR COLT")).toBe("Rockstar Colt");
  });

  it("does not leave a kept name's I dotless in most skin names", () => {
    // What is left are words the Turkish name shares with no word of the English one.
    const wrong = skinIds.filter(id => {
      const english = generatedAdditionalSkinByIdDicts.en[id].split(/[^A-Z0-9]+/);
      const shown = translateSkinName(id, "X", "tr").split(/[^\p{L}\p{N}]+/u);
      return shown.some(word => word.includes("ı") && english.includes(word.replace(/ı/g, "i").toUpperCase()));
    });
    expect(wrong).toEqual([]);
  });
});

describe("names that are upper case except for a joining word", () => {
  it("title-cases the upper-case words and keeps the joining word", () => {
    expect(formatLocalizedDisplayName("LARRY ile LAWRIE", "tr", "LARRY & LAWRIE")).toBe("Larry ile Lawrie");
    expect(formatLocalizedDisplayName("CHEFÃO DO VÁCUO x 5 JOGADORES", "pt-br")).toBe("Chefão Do Vácuo x 5 Jogadores");
  });

  it("leaves one abbreviation inside a normally written name", () => {
    expect(formatLocalizedDisplayName("QG en couleur", "fr")).toBe("QG en couleur");
    expect(formatLocalizedDisplayName("Rock Yıldızı DJ", "tr")).toBe("Rock Yıldızı DJ");
  });
});

describe("line breaks and quotation marks from the game files", () => {
  it("turns the game's markers into ordinary text", () => {
    expect(cleanGameText("RED KING\\nFRANK")).toBe("RED KING FRANK");
    expect(cleanGameText("della linea \\qMegaKollider\\q e")).toBe("della linea \"MegaKollider\" e");
    expect(cleanGameText("Plain name")).toBe("Plain name");
  });

  it("shows a two-line skin name on one line in every locale", () => {
    const controllers = skinIds.find(id => generatedAdditionalSkinByIdDicts.en[id] === "LARRY & LAWRIE\\nCONTROLLERS");
    expect(controllers).toBeDefined();
    expect(translateSkinName(controllers, "X", "en")).toBe("Larry & Lawrie Controllers");
    expect(translateSkinName(controllers, "X", "ko")).toBe("래리 & 로리 컨트롤러");
    expect(translateSkinName(controllers, "X", "tr")).toBe("Larry ile Lawrie Kumandaları");
    expect(translateSkinName(controllers, "X", "fr")).toBe("Larry & Lawrie Joysticks");
  });

  it.each(locales)("shows no marker in any skin, ability, brawler or mode text in %s", (locale: Locale) => {
    const shown = [
      ...skinIds.map(id => translateSkinName(id, generatedAdditionalSkinByIdDicts.en[id], locale)),
      ...Object.keys(generatedAdditionalAbilityByIdDicts.en).map(id => translateAbilityName(id, "X", locale)),
      ...englishBrawlers.map(name => translateBrawlerName(name, locale)),
      ...englishBrawlers.map(name => translateBrawlerDescription(name, "A\\nB", locale)),
      ...["presentPlunder", "bossFight", "gemGrab", "megaBoss"].map(mode => translateModeDescription(mode, "A\\nB", locale)),
    ];
    expect(shown.filter(text => /\\[nq]/.test(text))).toEqual([]);
  });
});

describe("Boss Fight and Mega Boss", () => {
  it.each(locales.filter(locale => locale !== "en"))("describes Boss Fight the same way under both spellings in %s", (locale: Locale) => {
    const boss = translateModeDescription("bossFight", "fallback", locale);
    expect(boss).not.toBe("fallback");
    expect(translateModeDescription("Boss Fight", "fallback", locale)).toBe(boss);
    expect(translateModeDescription("BOSS FIGHT", "fallback", locale)).toBe(boss);
    // Mega Boss shares the English name "Boss Fight" in the game files and keeps its own description.
    expect(translateModeDescription("megaBoss", "fallback", locale)).not.toBe(boss);
  });

  it("uses the Boss Fight description in Korean", () => {
    expect(translateModeDescription("Boss Fight", "fallback", "ko")).toBe("보스를 처치하세요!");
    expect(translateModeDescription("megaBoss", "fallback", "ko")).toBe("메가 보스를 처치하세요!");
  });
});

describe("retired maps", () => {
  it("names a retired map in every locale", () => {
    // Retired from the game but still present in stored battles.
    for (const locale of locales.filter(locale => locale !== "en")) {
      expect(translateMapName("Zone Splitting", locale), locale).not.toBe("Zone Splitting");
    }
    const sizes = Object.values(generatedAdditionalMapDicts).map(names => Object.keys(names).length);
    expect(Math.min(...sizes)).toBeGreaterThan(900);
    expect(Object.keys(mapDict).length).toBeGreaterThan(900);
  });
});
