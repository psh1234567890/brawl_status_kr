import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { EventRotationResponse, RotationEvent } from "../types/events";
import { reportUnnamedCatalogNames } from "./catalogNameReport";

function rotation(fetchedAt: string, events: Pick<RotationEvent, "mode" | "map">[]): EventRotationResponse {
  return { active: events as RotationEvent[], upcoming: [], fetchedAt };
}

describe("reportUnnamedCatalogNames", () => {
  afterEach(() => vi.restoreAllMocks());

  it("stays quiet when every mode and map of the rotation has a name", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    reportUnnamedCatalogNames(rotation("2026-10-17T08:00:00.000Z", [
      { mode: "hotZone2v2", map: "Belle's Rock" },
      { mode: "knockout5V5", map: "Backyard Bowl" },
    ]));
    expect(warn).not.toHaveBeenCalled();
  });

  it("logs new content once, with the locales that lack a name", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const events = [{ mode: "futureMode9", map: "Future Map 9" }, { mode: "gemGrab", map: "Backyard Bowl" }];
    reportUnnamedCatalogNames(rotation("2026-10-17T08:01:00.000Z", events));
    reportUnnamedCatalogNames(rotation("2026-10-17T08:01:00.000Z", events));
    reportUnnamedCatalogNames(rotation("2026-10-17T08:02:00.000Z", events));
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(warn.mock.calls[0][0] as string);
    expect(logged.event).toBe("catalog_names_missing");
    expect(Object.keys(logged.modes)).toEqual(["futureMode9"]);
    expect(logged.modes.futureMode9).toHaveLength(10);
    expect(Object.keys(logged.maps)).toEqual(["Future Map 9"]);
    expect(logged.maps["Future Map 9"]).not.toContain("en");
  });

  it("never throws on a malformed rotation", () => {
    expect(() => reportUnnamedCatalogNames({ fetchedAt: "x" } as EventRotationResponse)).not.toThrow();
  });
});
