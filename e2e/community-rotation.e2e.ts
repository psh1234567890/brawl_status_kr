import { expect, test } from "@playwright/test";
import { getCommunityListingMessages } from "../src/i18n/communityListingMessages";
import { getCommunityMessages } from "../src/i18n/communityMessages";

test("board sends summary filters, paginates and resets to page one", async ({ page }) => {
  const copy = getCommunityMessages("en");
  const labels = getCommunityListingMessages("en");
  await page.route("**/api/account", route => route.fulfill({ json: { state: "guest", syncEnabled: false } }));
  await page.route("**/api/community/posts?*", route => {
    const p = new URL(route.request().url()).searchParams;
    const title = ["summary","category","field","query","sort","page"].map(k => p.get(k)).join("/");
    return route.fulfill({ json: { hasMore: p.get("page") === "1", posts: [{
      id: "11111111-1111-4111-8111-111111111111", title, authorType: "guest", alias: "Example #abcdef12",
      createdAt: "2026-12-26T00:00:00Z", category: "question", pinned: true, status: "published", images: [], commentCount: 3,
    }] } });
  });
  await page.goto("/en/community");
  await expect(page.getByText("1/all/title//latest/1")).toBeVisible();
  await expect(page.getByText("[Guest] Example #abcdef12")).toBeVisible();
  await page.getByRole("button", { name: labels.question, exact: true }).click();
  await page.getByRole("combobox", { name: labels.searchBy }).selectOption("author");
  await page.getByRole("searchbox").fill("Example");
  await page.getByRole("searchbox").press("Enter");
  await expect(page.getByText("1/question/author/Example/latest/1")).toBeVisible();
  await page.getByRole("button", { name: copy.next, exact: true }).click();
  await expect(page.getByText("1/question/author/Example/latest/2")).toBeVisible();
  await page.getByRole("combobox", { name: labels.sort, exact: true }).selectOption("byComments");
  await expect(page.getByText("1/question/author/Example/byComments/1")).toBeVisible();
  await expect(page.getByRole("button", { name: copy.mine })).toHaveCount(0);
});

test("rotation switches on time, keeps fresh data during outages and coalesces tab returns", async ({ page }) => {
  let calls = 0;
  const now = Date.now();
  await page.clock.install({ time: new Date(now - 60_000) });
  await page.clock.pauseAt(new Date(now));
  await page.route("**/api/account", route => route.fulfill({ json: { state: "guest", syncEnabled: false } }));
  await page.route("**/api/events", async route => {
    calls++;
    if (calls > 1) return route.fulfill({ status: 503 });
    const event = (slotId: number, map: string, start: number, end: number) => ({
      slotId, mapId: 15000000 + slotId, mode: "brawlBall", map,
      startTime: new Date(now + start).toISOString(), endTime: new Date(now + end).toISOString(),
    });
    return route.fulfill({ json: { fetchedAt: new Date(now).toISOString(),
      active: [event(1, "Triple Dribble", -500, 5500)], upcoming: [event(2, "Backyard Bowl", 5500, 600000)] } });
  });
  await page.goto("/en");
  const maps = page.getByTestId("current-maps");
  await expect(maps).toBeVisible();
  await expect.poll(async () => { await page.clock.runFor(50); return calls; }).toBe(1);
  await expect(maps.getByText("Triple Dribble", { exact: true })).toBeVisible();
  await page.clock.fastForward(5500);
  await expect(maps.getByText("Backyard Bowl", { exact: true })).toBeVisible();
  await expect.poll(() => calls).toBe(2);
  await page.evaluate(() => {
    for (let i = 0; i < 5; ++i) document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.fastForward(15000);
  expect(calls).toBe(2);
  await page.clock.fastForward(300001);
  await expect(maps.getByText("Backyard Bowl", { exact: true })).toHaveCount(0);
  await expect(maps.getByRole("button")).toBeVisible();
});
