import { Pool } from "pg";
import { test, expect } from "./fixtures/auth";

const url = process.env.DATABASE_URL;
if (url && (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname) ||
    !new URL(url).pathname.endsWith("_test"))) throw new Error("Disposable local database required");
test.skip(!url || process.env.COMMUNITY_GUEST_UI_TEST !== "1" || process.env.COMMUNITY_PARTICIPATION_ENABLED !== "1");

test("publish and vote on the real post page, then read back the server count", async ({page, syntheticAccount}) => {
  expect(syntheticAccount.userId).toBeTruthy();
  await page.setViewportSize({width: 360, height: 840});
  await page.goto("/en/community/new");
  await page.locator('[name="title"]').fill("Pick a lane");
  await page.locator('textarea[name="body"]').fill("Which lane would you play?");
  await page.getByRole("checkbox", { name: "Add a poll" }).check();
  await page.getByRole("textbox", { name: "Option 1" }).fill("Left lane");
  await page.getByRole("textbox", { name: "Option 2" }).fill("Right lane");
  await page.locator("input[type=datetime-local]").fill(new Date(Date.now() + 3600000).toISOString().slice(0,16));
  await page.getByRole("button", {name:"Publish post",exact:true}).click();
  const poll = page.getByRole("region", {name:"Poll",exact:true});
  await poll.getByRole("radio", {name:"Left lane"}).check();
  await poll.getByRole("button", {name:"Vote",exact:true}).click();
  await expect(poll.getByText("Participants 1")).toBeVisible();
  await page.reload();
  await expect(poll.getByText("1 · 100%")).toBeVisible();
  await expect(poll.getByRole("radio")).toHaveCount(0);
});

test("board lazily loads separate samples, saves, handles stale tiers and revokes a shared URL", async ({page, context, syntheticAccount, baseURL}) => {
  const id = syntheticAccount.userId;
  const db = new Pool({connectionString:url,max:1});
  // All-mode stats aggregate every matching row, including leftovers from a prior run.
  const fixtureMode = "gemGrab-" + id;
  let seeded = false;
  const requests: string[] = [];
  page.on("request", req => { if (/community\/(ratings|tiers|participation|growth)/.test(req.url())) requests.push(req.url()); });
  await page.setViewportSize({width: 360, height: 820});
  await page.addInitScript(() => {
    let text = "";
    Object.defineProperty(navigator, "clipboard", {value:{
      writeText: async (value: string) => { text = value; }, readText: async () => text,
    }});
  });
  try {
    const options = await (await context.request.get("/api/community/participation?locale=en")).json();
    const brawler = options.brawlers[0];
    await db.query(`CREATE SCHEMA IF NOT EXISTS analytics_private;
      CREATE TABLE IF NOT EXISTS analytics_private.meta_brawler_quality_snapshot
      (mode text, brawler_id integer, wins integer, plays integer, refreshed_at timestamptz)`);
    await db.query("INSERT INTO analytics_private.meta_brawler_quality_snapshot VALUES ($2,$1,15,25,now())",[brawler.id,fixtureMode]);
    seeded = true;
    await page.goto("/en/community");
    const button = page.getByRole("button",{name:"Community ratings",exact:true});
    await expect(button).toBeVisible();
    expect(requests).toEqual([]);
    await button.click();
    const rating = page.getByRole("region",{name:"Community ratings",exact:true}).first();
    await expect(rating.getByText("Sample size 25")).toBeVisible();
    await expect(rating.getByText("Tier S", {exact:true})).toBeVisible();
    await db.query("UPDATE analytics_private.meta_brawler_quality_snapshot SET refreshed_at=now() - interval '2 hours' WHERE brawler_id=$1 AND mode=$2",[brawler.id,fixtureMode]);
    const stale = await context.request.get("/api/community/ratings?modeId=0&statsLocale=en");
    expect(await stale.json()).toMatchObject({stats:[]});
    await rating.getByRole("radio",{name:"4",exact:true}).check();
    await rating.getByRole("radio",{name:"Balanced",exact:true}).check();
    await rating.getByRole("button",{name:"Save changes"}).click();
    await expect(rating.getByText("Participants 1")).toBeVisible();
    await expect(rating.getByRole("radio",{name:"4",exact:true})).toBeChecked();
    await rating.getByRole("combobox",{name:"Gear",exact:true}).selectOption("62000000");
    await expect(rating.getByText("Sample size 25")).toHaveCount(0);
    await page.getByRole("button",{name:"My tier list",exact:true}).click();
    const mine = page.getByRole("region",{name:"My tier list"});
    const share = mine.getByRole("checkbox",{name:"Enable link sharing"});
    const save = mine.getByRole("button",{name:"Save changes"});
    await mine.getByRole("combobox",{name:"Choose a brawler"}).selectOption(String(brawler.id));
    await mine.getByRole("button",{name:"Add",exact:true}).click();
    await share.check();
    await save.click();
    const copy = mine.getByRole("button",{name:"Copy link"});
    await copy.click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("/en/community#tiers=");
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(new URL(link).origin).toBe(new URL(baseURL!).origin);
    const other = await context.newPage();
    await other.goto(link);
    const published = other.getByRole("region",{name:"Shared tier list"});
    await expect(published.getByText(brawler.name, {exact:true})).toBeVisible();
    await db.query("UPDATE community_tiers SET revision=revision+1 WHERE user_id=$1",[id]);
    await share.uncheck();
    const conflict = page.waitForResponse(r => r.url().endsWith("/api/community/tiers") && r.status() === 409);
    await save.click();
    await conflict;
    await expect(share).toBeChecked();
    await share.uncheck();
    await save.click();
    await expect(mine.getByText("Saved.",{exact:true})).toBeVisible();
    await expect(copy).toHaveCount(0);
    const gone = other.waitForResponse(r => r.url().includes("/api/community/tiers?shareId=") && r.status() === 404);
    await other.reload();
    await gone;
    await expect(published.getByText(brawler.name,{exact:true})).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    try {
      if (seeded) await db.query("DELETE FROM analytics_private.meta_brawler_quality_snapshot WHERE mode=$1",[fixtureMode]);
    } finally { await db.end(); }
  }
});
