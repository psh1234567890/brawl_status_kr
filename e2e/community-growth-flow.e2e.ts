import { locales, localizedHref } from "../src/i18n/config";
import { Pool } from "pg";
import { test, expect } from "./fixtures/auth";
import { growthTab } from "../src/i18n/communityGrowthTab";
import { getCommunityGrowthMessages } from "../src/i18n/communityGrowthMessages";
import { getCommunityListingMessages } from "../src/i18n/communityListingMessages";

const url = process.env.DATABASE_URL;
if (url && (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname) ||
    !new URL(url).pathname.endsWith("_test"))) throw new Error("Disposable local database required");
test.skip(!url || process.env.COMMUNITY_GUEST_UI_TEST !== "1");
const enabled = process.env.COMMUNITY_GROWTH_ENABLED === "1";
const endpoint = "/api/community/growth?period=";
const copy = getCommunityGrowthMessages("ko");

test("growth stays off the public board and is never prefetched", async ({ page, syntheticAccount, context }) => {
  const requests: string[] = [];
  page.on("request", r => { if (r.url().includes(endpoint)) requests.push(r.url()); });
  const button = page.getByRole("button", {name: growthTab.ko, exact:true});
  const db = new Pool({connectionString:url,max:1});
  try {
    const account = page.waitForResponse(r => r.url().endsWith("/api/account"));
    await page.goto("/community");
    expect((await (await account).json()).account.id).toBe(syntheticAccount.userId);
    if (enabled) await expect(button).toBeVisible();
    else await expect(button).toHaveCount(0);
    await db.query("UPDATE auth_users SET onboarding_completed_at=NULL WHERE id=$1",[syntheticAccount.userId]);
    const incomplete = page.waitForResponse(r => r.url().endsWith("/api/account"));
    await page.reload();
    expect((await (await incomplete).json()).account.onboardingComplete).toBe(false);
    await expect(button).toHaveCount(0);
    await context.clearCookies();
    const guest = page.waitForResponse(r => r.url().endsWith("/api/account"));
    await page.reload();
    expect((await (await guest).json()).state).toBe("guest");
    await expect(button).toHaveCount(0);
    expect(requests).toEqual([]);
  } finally { await db.end(); }
});

test("private Korean growth tab uses real periods, retries and drops old reads on session change", async ({ page, context, syntheticAccount }) => {
  test.skip(!enabled);
  const {userId} = syntheticAccount;
  const db = new Pool({connectionString:url,max:1});
  const button = page.getByRole("button", {name:growthTab.ko, exact:true});
  const panel = page.getByRole("region",{name:copy.heading, exact:true});
  const select = panel.getByRole("combobox",{name:copy.period,exact:true});
  const chart = panel.getByRole("figure",{name:copy.chart});
  const reads: (string | undefined)[] = [];
  page.on("request", req => {
    if (req.url().includes(endpoint)) reads.push(req.headers()["x-expected-user-id"]);
  });
  const tag = "YYL9P28Q";
  await page.setViewportSize({width:360,height:820});
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS battle_logs(player_tag text, battle_time text, battle_timestamp timestamptz,
        mode text, brawler_name text, result text, trophy_change int, battle_detail_json jsonb)`);
    await db.query("UPDATE auth_users SET default_player_tag=$1 WHERE id=$2",[tag,userId]);
    await db.query(`INSERT INTO battle_logs(player_tag,battle_time,battle_timestamp,mode,brawler_name,result,trophy_change)
      SELECT $1, n::text, ((now() AT TIME ZONE 'Asia/Seoul')::date - 1)::timestamp AT TIME ZONE 'Asia/Seoul' + n * interval '1 minute',
        'gemGrab','SHELLY','victory',2 FROM generate_series(1,5) n`,[tag]);
    await page.goto("/community");
    await expect(button).toBeVisible();
    expect(reads).toEqual([]);
    await button.click();
    await expect(chart.getByRole("listitem")).toHaveCount(14);
    await expect(chart.getByText("+10",{exact:true})).toBeVisible();
    await expect(panel.getByText(copy.byBrawler,{exact:true})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // The first week request fails. The second goes to the production handler on localhost.
    await page.route("**" + endpoint + "week", route => route.fulfill({status:503,json:{error:"COMMUNITY_UNAVAILABLE"}}),{times:1});
    await select.selectOption("week");
    await expect(chart).toHaveCount(0);
    await panel.getByRole("button",{name:getCommunityListingMessages("ko").retry}).click();
    await expect(chart.getByRole("listitem")).toHaveCount(8);
    await select.focus();
    await select.press("End");
    await expect(select).toHaveValue("month");
    await expect(chart.getByRole("listitem")).toHaveCount(6);
    await expect(select).toBeFocused();

    // Keep a live response in flight while navigating back to a previously selected period.
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    let arrived!: () => void;
    const started = new Promise<void>(resolve => { arrived = resolve; });
    await page.route("**" + endpoint + "day", async route => {
      const response = await route.fetch();
      arrived();
      await held;
      await route.fulfill({response});
    }, {times:1});
    const aborted = page.waitForEvent("requestfailed", { predicate:r=>r.url().endsWith(endpoint + "day") });
    await select.selectOption("day");
    await started;
    await expect(chart).toHaveCount(0);
    await select.selectOption("week");
    release();
    await aborted;
    await expect(chart.getByRole("listitem")).toHaveCount(8);
    expect(reads).toEqual(Array(6).fill(userId));

    // A profile update changes the meaning of a report even without a user-ID change.
    await db.query("UPDATE auth_users SET default_player_tag=NULL WHERE id=$1",[userId]);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(panel.getByText(copy.noTag, {exact:true})).toBeVisible();
    await expect(chart).toHaveCount(0);
    await expect(select).toHaveValue("day");
    await button.click();
    await expect(panel).toHaveCount(0);

    // Change the active session while a private request is outstanding.
    let unlock!: () => void;
    const gate = new Promise<void>(resolve => { unlock = resolve; });
    await page.route("**" + endpoint + "day", async route => {
      await gate;
      await route.fulfill({status:503,json:{error:"COMMUNITY_UNAVAILABLE"}});
    },{times:1});
    const pending = page.waitForRequest(r=>r.url().endsWith(endpoint+"day"));
    await button.click();
    await pending;
    await context.clearCookies();
    const guest = page.waitForResponse(r=>r.url().endsWith("/api/account"));
    await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", {key:"brawl-status:account-session-change"})));
    expect((await (await guest).json()).state).toBe("guest");
    unlock();
    await expect(button).toHaveCount(0);
    await expect(panel).toHaveCount(0);
    await expect(page.getByText(copy.byBrawler, {exact:true})).toHaveCount(0);
  } finally {
    await db.query("DELETE FROM battle_logs WHERE player_tag=$1",[tag]);
    await db.end();
  }
});

test("the signed-in growth menu fits all ten locales at 360px", async ({page, context, syntheticAccount, baseURL}) => {
  test.skip(!enabled);
  test.setTimeout(60000);
  await page.setViewportSize({width:360,height:820});
  for (const locale of locales) {
    const text = getCommunityGrowthMessages(locale);
    await context.addCookies([{name:"brawl-locale",value:locale,url:baseURL!}]);
    await page.goto(localizedHref(locale, "/community"));
    const trigger = page.getByRole("button", {name:growthTab[locale], exact:true});
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    const request = page.waitForRequest(r => r.url().endsWith(endpoint+"day"));
    await trigger.click();
    expect((await request).headers()["x-expected-user-id"]).toBe(syntheticAccount.userId);
    const panel = page.getByRole("region", {name:text.heading, exact:true});
    await expect(panel.getByText(text.noTag, {exact:true})).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),locale).toBe(true);
    await trigger.click();
    await expect(panel).toHaveCount(0);
  }
});
