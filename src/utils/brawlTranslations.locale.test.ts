import { describe, expect, it } from "vitest";
import {
  translateAbilityName,
  translateBrawlerDescription,
  translateBrawlerName,
  translateGearName,
  translateMapName,
  translateModeDescription,
  translateModeName,
  translateSkinName,
} from "./brawlTranslations";

describe("localized Brawl game names", () => {
  it("keeps canonical English names for English", () => {
    expect(translateBrawlerName("SHELLY", "en")).toBe("Shelly");
    expect(translateMapName("Backyard Bowl", "en")).toBe("Backyard Bowl");
    expect(translateModeName("brawlBall", "en")).toBe("Brawl Ball");
  });

  it("uses official Japanese localization data when available", () => {
    expect(translateBrawlerName("SHELLY", "ja")).toBe("シェリー");
    expect(translateMapName("Backyard Bowl", "ja")).toBe("鉄壁の護り");
    expect(translateModeName("brawlBall", "ja")).toBe("ブロストライカー");
    expect(translateBrawlerName("Cosmo", "ja")).toBe("コスモ");
  });

  it("uses official additional localization data", () => {
    expect(translateMapName("Backyard Bowl", "pt-br")).toBe("Bocha");
    expect(translateModeName("brawlBall", "es")).toBe("Balón Brawl");
    expect(translateModeName("brawlBall", "tr")).toBe("Savaş Topu");
    expect(translateMapName("Backyard Bowl", "de")).toBe("Hinterhofstadion");
    expect(translateMapName("Backyard Bowl", "fr")).toBe("Ligue junior");
    expect(translateMapName("Backyard Bowl", "it")).toBe("Campetto");
    expect(translateBrawlerName("SHELLY", "ru")).toBe("Шелли");
    expect(translateBrawlerName("Vince", "ko")).toBe("빈스");
    expect(translateBrawlerName("Wendy", "ko")).toBe("웬디");
    expect(translateBrawlerName("Nori", "ko")).toBe("노리");
  });

  it("matches Brawlify map capitalization and punctuation to official map names", () => {
    expect(translateMapName("Ring Of Fire", "ko")).toBe("불의 고리");
    expect(translateMapName("Ring Of Fire", "ja")).toBe("炎のリング");
    expect(translateMapName("Ring Of Fire", "pt-br")).toBe("Anel de fogo");
    expect(translateMapName("Ring Of Fire", "es")).toBe("Pista ardiente");
    expect(translateMapName("Ring Of Fire", "tr")).toBe("Ateşten Halka");
    expect(translateMapName("Ring Of Fire", "de")).toBe("Feuerring");
    expect(translateMapName("Ring Of Fire", "fr")).toBe("Cercle de feu");
    expect(translateMapName("Ring Of Fire", "it")).toBe("Ring di fuoco");
    expect(translateMapName("Ring Of Fire", "ru")).toBe("Огненное кольцо");
    expect(translateMapName("Dont Turn Around", "ko")).toBe("돌아보지 마");
    expect(translateMapName("Belles Rock", "ko")).toBe("벨스 락");
    expect(translateMapName("Belle's Rock", "ko")).toBe("벨스 락");
  });

  it("shows every API spelling of 2v2 Hot Zone in Korean", () => {
    for (const mode of ["hotZone2v2", "HotZone2v2", "Hot Zone 2v2", "HOT ZONE 2V2"]) {
      expect(translateModeName(mode, "ko"), mode).toBe("2대2 핫 존");
      expect(translateModeDescription(mode, "fallback", "ko"), mode).toBe("모든 거점을 점령하세요!");
    }
  });

  it("keeps 2v2 Hot Zone localized by its display name in other languages", () => {
    expect(translateModeName("Hot Zone 2v2", "ja")).toBe("2対2ホットゾーン");
    expect(translateModeName("Hot Zone 2v2", "de")).toBe("Duo-Hotzone");
    expect(translateModeDescription("Hot Zone 2v2", "fallback", "de")).toBe("Nimm alle Hotzones ein!");
  });

  it("uses the corrected Angelo skin names by ID and by fallback name", () => {
    expect(translateSkinName(29001458, "InsectManBrawlentineChroma1", "ko")).toBe("브롤렌타인 아도니스 안젤로");
    expect(translateSkinName(29001459, "InsectManBrawlentineChroma2", "ko")).toBe("브롤렌타인 매력만점 안젤로");
    expect(translateSkinName(undefined, "InsectManBrawlentineChroma1", "ko")).toBe("브롤렌타인 아도니스 안젤로");
    expect(translateSkinName(undefined, "InsectManBrawlentineChroma2", "ko")).toBe("브롤렌타인 매력만점 안젤로");
    expect(translateSkinName(29001458, "InsectManBrawlentineChroma1", "ja")).toBe("バレンタインアドニス アンジェロ");
  });

  it("returns unknown names unchanged and missing names as empty text", () => {
    for (const locale of ["ko", "en", "ja", "de"] as const) {
      expect(translateMapName("Player Made Map 42", locale)).toBe("Player Made Map 42");
      expect(translateModeName("futureMode9", locale)).toBe("futureMode9");
      expect(translateMapName(null, locale)).toBe("");
      expect(translateModeName(undefined, locale)).toBe("");
    }
  });

  it("uses official descriptions, abilities, and skins for catalog pages", () => {
    const fallback = "fallback description";
    expect(translateBrawlerDescription("SHELLY", fallback, "es")).not.toBe(fallback);
    expect(translateAbilityName(23000076, "SHELL SHOCK", "ja")).toBe("シェルショック");
    expect(translateSkinName(29000002, "Rockstar Colt", "en")).toBe("Rockstar Colt");
    expect(translateSkinName(29000002, "Rockstar Colt", "ru")).toBe("Рок-Звезда Кольт");
  });

  it("uses official gear names in every supported locale", () => {
    expect(translateGearName(62000000, "SPEED", "ko")).toBe("속도");
    expect(translateGearName(62000000, "SPEED", "en")).toBe("Speed");
    expect(translateGearName(62000000, "SPEED", "ja")).toBe("スピード");
    expect(translateGearName(62000000, "SPEED", "pt-br")).toBe("Velocidade");
    expect(translateGearName(62000000, "SPEED", "es")).toBe("Velocidad");
    expect(translateGearName(62000000, "SPEED", "tr")).toBe("Hız");
    expect(translateGearName(62000000, "SPEED", "de")).toBe("Tempo");
    expect(translateGearName(62000000, "SPEED", "fr")).toBe("Vitesse");
    expect(translateGearName(62000000, "SPEED", "it")).toBe("Velocità");
    expect(translateGearName(62000000, "SPEED", "ru")).toBe("Скорость");
    expect(translateGearName(62000017, "GADGET COOLDOWN", "es")).toBe("Tiempo de carga del gadget");
  });
});
