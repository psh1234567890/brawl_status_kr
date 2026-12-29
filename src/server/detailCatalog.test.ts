import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ brawlers: vi.fn(), maps: vi.fn(), modes: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("./brawlify", () => ({
  getBrawlifyBrawlers: mocks.brawlers,
  getBrawlifyMaps: mocks.maps,
  getBrawlifyGameModes: mocks.modes,
}));
import sitemap from "../app/sitemap";
import { brawlerCatalog, mapCatalog, modeCatalog } from "./detailCatalog";

describe("public detail catalog", () => {
  it("generates only sitemap IDs while keeping other entries accessible and unindexed", async () => {
    mocks.brawlers.mockResolvedValue({ list: [
      { id: 20, name: "First" }, { id: 20, name: "Duplicate" }, { id: 30, name: "Next", released: false },
    ] });
    expect(await brawlerCatalog.params()).toEqual([{ id: "20" }]);
    const catalog = await brawlerCatalog.read();
    expect(catalog.byId.get("20")?.name).toBe("First");
    expect(catalog.byId.get("30")?.name).toBe("Next");
    expect(catalog.indexable.has("30")).toBe(false);
    expect(catalog.byId.has("020")).toBe(false);
    mocks.modes.mockResolvedValue({ list: [{ id: 1, disabled: true }, { id: 2 }] });
    expect(await modeCatalog.params()).toEqual([{ id: "2" }]);
  });

  it("uses recency then ID for the same 80 maps as the sitemap", async () => {
    const list = Array.from({ length: 82 }, (_, i) => ({ id: i + 1, lastActive: i === 0 ? 10 : 0 }));
    mocks.maps.mockResolvedValue({ list });
    const maps = await mapCatalog.read();
    expect(maps.indexable.size).toBe(80);
    expect(maps.selected.slice(0, 2).map(m => m.id)).toEqual([1, 82]);
    expect(maps.indexable.has("2")).toBe(false);
    expect(maps.byId.has("2")).toBe(true);
    expect(maps.byId.has("83")).toBe(false);
  });

  it("refuses to regenerate a partial sitemap and recovers all ten detail URLs", async () => {
    mocks.brawlers.mockResolvedValue({ list: [{ id: 20 }] });
    mocks.modes.mockResolvedValue({ list: [{ id: 30 }] });
    mocks.maps.mockRejectedValueOnce(new Error("catalog offline"));
    await expect(sitemap()).rejects.toThrow("catalog offline");
    mocks.maps.mockResolvedValueOnce({ list: [] });
    await expect(sitemap()).rejects.toThrow("Invalid public catalog");
    mocks.maps.mockResolvedValueOnce({ list: [{ id: 1 }, { id: 2, disabled: true }] });
    const urls = (await sitemap()).map(entry => entry.url);
    for (const path of ["/maps/1", "/brawlers/20", "/gamemodes/30"]) {
      expect(urls.filter(url => url.endsWith(path))).toHaveLength(10);
    }
    expect(urls.some(url => url.endsWith("/maps/2"))).toBe(false);
  });

  it("fails regeneration rather than turning an outage into a cached not-found", async () => {
    mocks.maps.mockRejectedValueOnce(new Error("temporarily unavailable"));
    await expect(mapCatalog.read()).rejects.toThrow("temporarily unavailable");
    for (const response of [{}, { list: [] }, { list: [{ id: null }] }]) {
      mocks.maps.mockResolvedValueOnce(response);
      await expect(mapCatalog.read()).rejects.toThrow("Invalid public catalog");
    }
    mocks.maps.mockResolvedValueOnce({ list: [{ id: 98 }] });
    expect((await mapCatalog.read()).byId.has("98")).toBe(true);
  });
});
