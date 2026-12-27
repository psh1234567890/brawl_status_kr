import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ db:{} }));
vi.mock("./detailCatalog", () => ({ brawlerCatalog:{}, modeCatalog:{} }));
import { ballot, parsePoll, pollView } from "./communityPoll";
import { parseRating, parseTiers, readScope, summarize } from "./communityRatings";

const now = Date.parse("2026-12-27T12:00:00Z");
const options = [{label:"A"}, {label:"B"}, {label:"C"}];
const poll = { options, maxChoices:2, endsAt:new Date(now + 1000).toISOString() };
const rows = { S:[101,102], A:[], B:[], C:[], D:[103] };
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("community participation", () => {
  it("allows ordinary posts with the flag off and rejects poll inputs", () => {
    vi.stubEnv("COMMUNITY_PARTICIPATION_ENABLED", "0");
    expect(parsePoll(undefined, [])).toBeUndefined();
    expect(() => parsePoll(poll, [], now)).toThrow("FORBIDDEN");
  });
  it("validates time, choices, normalized labels and attached photos", () => {
    vi.stubEnv("COMMUNITY_PARTICIPATION_ENABLED", "1");
    expect(parsePoll(poll, [], now)).toEqual(poll);
    const images = ["11111111-1111-4111-8111-000000000001", "11111111-1111-4111-8111-000000000002"];
    const photos = images.map((imageId,i) => ({imageId,label:String(i)}));
    expect(parsePoll({...poll,options:photos}, images, now)?.options).toEqual(photos);
    for (const invalid of [
      { endsAt:new Date(now).toISOString() }, {endsAt:"2027-02-01T00:00:00.000Z"}, {endsAt:"invalid"},
      {options:[options[0],{label:" ａ "}]}, {options:[options[0],{label:"a@example.invalid"}]},
      {options:[options[0],{label:"a\u200b"}]}, {options:[{label:"x".repeat(61)},options[1]]},
      {maxChoices:0}, {maxChoices:4}, {options:[]}, {counts:[2]}, {options:photos},
      {options:[photos[0],options[1]]}, {options:[options[0],{label:" "}]},
    ]) expect(() => parsePoll({...poll,...invalid}, [], now)).toThrow();
    expect(() => parsePoll({...poll,options:[photos[0], {...photos[1],imageId:images[0]}]}, images, now)).toThrow();
  });
  it("round trips all 63 nonempty masks and closes exactly at the deadline", () => {
    vi.useFakeTimers();
    vi.setSystemTime(now+1000);
    const six = {...poll, options:[...options,...options], maxChoices:6};
    for (let mine=1; mine<=63; mine++) {
      const result = pollView({poll:six,tally:{participants:1,counts:[],mine}})!;
      expect(result.closed).toBe(true);
      expect(ballot(result.selected,six)).toBe(mine);
    }
    for (const bad of [[], [1,1], [0,1,2], [-1], [3], [0.5], ["0"], null]) {
      expect(() => ballot(bad,poll)).toThrow("INVALID_BODY");
    }
  });
  it("keeps below-threshold counts out of the score and uses unrounded boundaries", () => {
    const base = {participants:4,brawlerId:11,gearId:0,weak:1,fair:2,strong:1,total:20,ownStars:null,ownBalance:null};
    expect(summarize(base)).toMatchObject({average:null,tier:null,balance:null});
    expect(summarize({...base,participants:5,gearId:62000000})).toMatchObject({average:4,tier:"A",balance:null});
    expect([450,449,350,349,250,249,150,149].map(total => summarize({...base,total,participants:100}).tier))
      .toEqual(["S","A","A","B","B","C","C","D"]);
  });
  it("requires explicit target, score and complete scope", () => {
    const rating = {gearId:0,brawlerId:11,stars:3,balance:0};
    expect(parseRating(rating)).toEqual(rating);
    for (const extra of [{stars:6},{stars:0},{balance:2},{balance:null},{gearId:62000000},{author:"fake"}]) {
      expect(() => parseRating({...rating,...extra})).toThrow();
    }
    vi.stubEnv("COMMUNITY_PATCH_NUMBER","2");
    vi.stubEnv("COMMUNITY_SEASON_NUMBER","7");
    expect(readScope(new URLSearchParams("modeId=0"))).toEqual({season:7,patch:2,modeId:0});
    for (const query of ["", "modeId=3&patch=1","modeId=0&modeId=1","modeId=-1","modeId=1e2","modeId=1&userId=x"]) {
      expect(() => readScope(new URLSearchParams(query))).toThrow();
    }
  });
  it("preserves ordering and rejects duplicates, arbitrary fields and oversized lists", () => {
    expect(parseTiers(rows)).toEqual(rows);
    for (const data of [{A:[102]},{D:[103,103]},{C:["1"]},{S:undefined},{D:Array(257).fill(1)},{email:"x"}]) {
      expect(() => parseTiers({...rows,...data})).toThrow();
    }
  });
});
