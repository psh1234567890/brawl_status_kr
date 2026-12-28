import { expect, test } from "@playwright/test";

test("rapid repeat searches share pending battles only, then request a fresh snapshot", async ({page}) => {
  await page.context().addCookies([{name:"brawl-locale",value:"ko",url:"http://localhost:3020"}]);
  await page.setViewportSize({width: 360, height: 800});
  let profiles = 0, battles = 0, summaries = 0, rotations = 0;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const tags: string[] = [];
  const now = Date.now();
  const rotation = {active:[{slotId:2,mapId:15000010,mode:"brawlBall",map:"Triple Dribble",
    startTime:new Date(now-60000).toISOString(),endTime:new Date(now+600000).toISOString()}],
    upcoming:[], fetchedAt:new Date(now).toISOString()};
  await page.route("**/api/events", async route => {
    rotations++;
    await route.fulfill({json:rotation});
  });
  await page.route(/\/api\/player\?tag=/, async route => {
    const tag = new URL(route.request().url()).searchParams.get("tag")!;
    tags.push(tag);
    const n = ++profiles;
    await new Promise(resolve => setTimeout(resolve, 100));
    await route.fulfill({json:{tag:"#"+tag, name:"Test Player "+n, trophies:12345, highestTrophies:13000,
      expLevel:50,"3vs3Victories":100,soloVictories:20,duoVictories:30,brawlers:[]}});
  });
  const received: number[] = [];
  await page.route(/\/api\/player\/matches\?tag=/, async route => {
    expect(route.request().method()).toBe("POST");
    const id = ++battles;
    await gate;
    await route.fulfill({json:{items:[],storageStatus:"saved",snapshot:id}}).catch(()=>{});
  });
  page.on("response", async response => {
    if (new URL(response.url()).pathname === "/api/player/matches") received.push((await response.json()).snapshot);
  });
  await page.route(/\/api\/player\/summary\?tag=/, async route => {
    summaries++;
    await route.fulfill({json:{stats:{totalGames:0,brawlers:[]},
      history:{totalTrackedGames:0,trackedDays:0,totalTrophyDelta:0,daily:[],topModes:[],topMaps:[]}}});
  });
  await page.goto("/");
  await expect.poll(()=>rotations).toBe(1);
  const field = page.getByRole("textbox",{name:"플레이어 태그"});
  const submit = async (index: number) => {
    await field.fill(index === 2 ? "#pylq" : "PYLQ");
    await page.getByRole("button",{name:"검색",exact:true}).click();
    await expect(page.getByRole("heading",{level:1,name:"Test Player "+index})).toBeVisible();
  };
  try {
    await submit(1);
    await expect.poll(()=>battles).toBe(1);
    await submit(2);
    expect(summaries).toBe(0);
  } finally { release(); }
  await expect.poll(()=>summaries).toBe(1);
  await submit(3);
  await expect.poll(()=>summaries).toBe(2);
  await expect.poll(()=>received.length).toBe(2);
  expect(tags).toEqual(["PYLQ","PYLQ","PYLQ"]);
  console.log({profiles,battles,summaries,rotations,received,rotationBytes:Buffer.byteLength(JSON.stringify(rotation))});
  expect({profiles,battles,summaries,rotations}).toEqual({profiles:3,battles:2,summaries:2,rotations:1});
  expect(received).toEqual([1,2]);
});
