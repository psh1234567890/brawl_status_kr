import { afterEach, expect, test, vi } from "vitest";

const query = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ db: { $client: { query } } }));
vi.mock("./detailCatalog", () => ({
  mapCatalog: { read: async () => ({ byId: new Map([["101", { gameMode: { id: 7 } }]]) }) },
  brawlerCatalog: { read: async () => ({ byId: new Map([["201", {}]]) }) },
}));
import { catalogInsert, catalogPosts, catalogQuery, parseCatalogLink } from "./communityCatalog";

const link = { mapId:101, modeId:"7", mapTopic:"team", brawlerIds:[201], brawlerTopic:"discussion" };
const scope = "locale=ko&tab=team&mapId=101&modeId=7";
afterEach(() => { vi.unstubAllEnvs(); query.mockReset(); });

test("ordinary posts have no catalog dependency and only the server selects the patch", async () => {
  vi.stubEnv("COMMUNITY_CATALOG_ENABLED", "0");
  expect(() => parseCatalogLink(link)).toThrow("INVALID_BODY");
  expect(await catalogInsert(parseCatalogLink(undefined), 8)).toEqual({ columns:"", placeholders:"", values:[] });
  vi.stubEnv("COMMUNITY_CATALOG_ENABLED", "1");
  vi.stubEnv("COMMUNITY_PATCH_NUMBER", "17");
  expect((await catalogInsert(parseCatalogLink(link),8)).values).toEqual([101,"7","team",[201],"discussion",17]);
  await expect(catalogInsert(parseCatalogLink({ ...link, modeId:"8" }),8)).rejects.toThrow("INVALID_BODY");
  await expect(catalogInsert(parseCatalogLink({ ...link, brawlerIds:[202] }),8)).rejects.toThrow("INVALID_BODY");
});

test("rejects mismatched tabs, duplicate targets, extra fields and invalid identifiers", () => {
  vi.stubEnv("COMMUNITY_CATALOG_ENABLED", "1");
  for (const item of [null, {}, { mapId:101 }, { ...link, patchNumber:1 }, { ...link, brawlerIds:[201,201] },
    { ...link, brawlerIds:[1,2,3,4,5,6,7] }, { ...link, mapTopic:"setup" }, { ...link, modeId:"07" },
    { ...link, mapId:0 }, { ...link, brawlerIds:[1.5] }, { ...link, brawlerIds:[2147483648] }]) {
    expect(() => parseCatalogLink(item)).toThrow("INVALID_BODY");
  }
  for (const extra of ["&locale=en","&mapId=102","&brawlerId=201","&before=0","&page=0"]) {
    expect(() => catalogQuery(new URLSearchParams(scope + extra))).toThrow();
  }
  expect(() => catalogQuery(new URLSearchParams("locale=en&tab=team&brawlerId=201"))).toThrow();
});

test("keeps the same map across rotations, isolates languages and returns only twelve summaries", async () => {
  vi.stubEnv("COMMUNITY_PATCH_NUMBER", "2");
  const rows = Array.from({ length:13 }, (_,i) => ({ id:String(i), created_at:new Date(), title:"Example",
    patch_number:[1,2,null,3][i%4], guest:true, guest_hash:"private", evidence_urls:["private"], body:"private" }));
  query.mockResolvedValue({ rows });
  const request = catalogQuery(new URLSearchParams(scope + "&page=2"));
  const result = await catalogPosts(request);
  expect(query.mock.calls[0][1]).toEqual(["ko","team",12,101,"7"]);
  expect(result.hasMore).toBe(true);
  expect(result.posts).toHaveLength(12);
  expect(result.posts.slice(0,4).map(post => post.patchState)).toEqual(["previous","current","unknown","unknown"]);
  expect(JSON.stringify(result)).not.toContain("private");
  vi.stubEnv("COMMUNITY_PATCH_NUMBER", "");
  expect((await catalogPosts(request)).posts.every(post => post.patchState === "unknown")).toBe(true);
});
