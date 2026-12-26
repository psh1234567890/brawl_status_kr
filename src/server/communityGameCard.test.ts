import { afterEach, expect, test, vi } from "vitest";
import { parseGameCard, selectedGameCard, type GameCard } from "../utils/communityGameCard";
import { battleCards, profileCard } from "../utils/communityGameSources";
import { packGameCard, prepareGameCard, savedGameCard } from "./communityGameCard";

vi.mock("server-only", () => ({}));
vi.mock("./detailCatalog", () => ({
  mapCatalog: { read: async () => ({ byId:new Map([["101",{ gameMode:{ id:7 } }]]) }) },
  modeCatalog: { read: async () => ({ byId:new Map([["7",{}]]) }) },
  brawlerCatalog: { read: async () => ({ byId:new Map([
    ["201",{ gadgets:[{id:11}], starPowers:[{id:22}] }],["202",{ gadgets:[{id:12}] }],["203",{}],
  ]) }) },
}));
afterEach(() => vi.unstubAllEnvs());

const samples: GameCard[] = [
  { kind:"profile", trophies:0, victories:0 },
  { kind:"battle", mapId:101, modeId:"7", brawlerId:201, result:"victory", trophyChange:0 },
  { kind:"map", mapId:101, modeId:"7" },
  { kind:"brawler", brawlerId:201 },
  { kind:"team", brawlerIds:[201,202,203] },
  { kind:"build", brawlerId:201, gadgetId:11, starPowerId:22, gearIds:[62000000,62000001] },
];
test.each(samples)("round trips every nonempty selection of $kind with only the server timestamp", async source => {
  vi.stubEnv("COMMUNITY_SHARING_ENABLED","1");
  const time = new Date("2026-01-01T00:00:00Z");
  const keys = Object.keys(source).filter(k => k !== "kind");
  for (let mask=1; mask < 2 ** keys.length; mask++) {
    const selected = keys.filter((_,i) => mask & (1<<i));
    const card = selectedGameCard(source,selected);
    const packed = await prepareGameCard(card);
    expect(packed!.length).toBeLessThanOrEqual(6);
    expect(savedGameCard(packed!,time)).toEqual({ ...card, capturedAt:time.toISOString() });
    expect(Object.keys(card).sort()).toEqual(["kind", ...selected].sort());
  }
});

test("rejects unapproved source keys and disguised identifiers", async () => {
  vi.stubEnv("COMMUNITY_SHARING_ENABLED","0");
  expect(await prepareGameCard(undefined)).toBeUndefined();
  await expect(prepareGameCard(samples[0])).rejects.toMatchObject({ status:403 });
  vi.stubEnv("COMMUNITY_SHARING_ENABLED","1");
  for (const bad of [null, [], {}, {kind:"__proto__"}, {kind:"profile"}, {kind:"profile",trophies:"0"},
    {kind:"profile",trophies:1.5}, {kind:"profile",victories:-1}, {kind:"battle",modeId:"0007"},
    {kind:"battle",result:"win"}, {kind:"battle",mapId:101,modeId:"8"}, {kind:"map",mapId:999},
    {kind:"brawler",brawlerId:999}, {kind:"team",brawlerIds:[201,202,202]}, {kind:"team",brawlerIds:[201,202]},
    {kind:"build",gearIds:[62000019]}, {kind:"build",gearIds:[62000001,62000001]},
    {kind:"build",brawlerId:202,gadgetId:11}, {kind:"build",gadgetId:12,starPowerId:22},
    ...["name","tag","players","battleId","capturedAt","userId","label","url","latest","token"].map(k => ({...samples[0],[k]:"private"}))]) {
    await expect(prepareGameCard(bad)).rejects.toMatchObject({ code:"INVALID_BODY" });
  }
  expect(() => selectedGameCard(samples[0],["trophies","trophies"])).toThrow();
  expect(() => parseGameCard({kind:"battle",mapId:NaN})).toThrow();
  for (const bad of [[2,null,null,null,9,0], [6,null,null,null,null,62000001], [4,201,201], [7,0]]) {
    expect(savedGameCard(bad,new Date())).toBeUndefined();
  }
});

test("extracts only the selected combatant and their three brawler IDs, never names or tags", () => {
  const players = [201,202,203].map((id,index) => ({tag:"#PP"+index,name:"private",brawler:{ id, name:"private" }}));
  const source = {battleTime:"private",event:{id:101,map:"private"},battle:{teams:[players],result:"defeat",trophyChange:-8}};
  const cards = battleCards(source,"pp1");
  expect(cards).toEqual([{kind:"battle",mapId:101,brawlerId:202,result:"defeat",trophyChange:-8},
    {kind:"team",brawlerIds:[201,202,203]}]);
  expect(JSON.stringify(cards)).not.toMatch(/private|#PP/);
  expect(battleCards({...source,battle:{},event:{}},"pp1")).toEqual([]);
  expect(battleCards({...source,event:{mode:"gemGrab"}},"pp1")[0]).toMatchObject({ modeId:"48000000" });
  expect(packGameCard(cards[0])).toEqual([2,101,null,202,1,-8]);
  const player = {tag:"#PP1", name:"private", trophies:1, "3vs3Victories":3};
  expect(profileCard(player)).toEqual({ kind:"profile", trophies:1, victories:3 });
});
