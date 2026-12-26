import { expect, test } from "@playwright/test";

const leftTag = "2GQ9L0VY8P";
const rightTag = "9L2Q8VG0YP";

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: "brawl-locale", value: "ko", url: "http://localhost:3020" }]);
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://localhost:3020") return route.abort();
    if (url.pathname === "/api/account") return route.fulfill({ json: { state: "guest", syncEnabled: false } });
    if (url.pathname === "/api/events") {
      return route.fulfill({ json: { active: [], upcoming: [], fetchedAt: new Date().toISOString() } });
    }
    return route.fallback();
  });
});

test("comparison shows a signed trophy gap and a tie without relying on color", async ({ page }) => {
  let rightTrophies = 1400;
  await page.route("**/api/player?*", route => {
    const tag = new URL(route.request().url()).searchParams.get("tag");
    return route.fulfill({ json: {
      tag: "#" + tag, name: tag === leftTag ? "비교용 플레이어 하나" : "비교용 플레이어 둘",
      trophies: tag === leftTag ? 1500 : rightTrophies, highestTrophies: 1600,
      expLevel: 10, "3vs3Victories": 10, soloVictories: 0, duoVictories: 0, brawlers: [],
    } });
  });
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 840 });
    await page.goto("/compare?a=" + leftTag + "&b=" + rightTag);
    const comparison = page.getByRole("region", { name: "프로필 비교", exact: true });
    await expect(comparison.getByText("+100", { exact: true })).toHaveClass(/text-emerald/);
    await expect(comparison.getByText("-100", { exact: true })).toHaveClass(/text-rose/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  rightTrophies = 1500;
  await page.reload();
  await expect(page.getByText("동률", { exact: true })).toHaveCount(2);
});

test("battle cards and details distinguish wins, defeats and zero trophy change", async ({ page }) => {
  await page.route("**/api/player?*", route => route.fulfill({ json: {
    tag: "#" + leftTag, name: "전투 기록 테스트", trophies: 1500, highestTrophies: 1600,
    expLevel: 10, "3vs3Victories": 10, soloVictories: 0, duoVictories: 0, brawlers: [],
  } }));
  await page.route("**/api/player/matches?*", route => route.fulfill({ json: {
    items: [
      ["victory", 8, "Triple Dribble"],
      ["defeat", -6, "Backyard Bowl"],
      ["draw", 0, "Super Beach"],
    ].map(([result, trophyChange, map], index) => ({
      battleTime: "20261226T00000" + index + ".000Z",
      event: { mode: "brawlBall", map },
      battle: { type: "trophy", result, trophyChange, duration: 90 },
    })),
  } }));
  await page.route("**/api/player/summary?*", route => route.fulfill({ json: { stats: null, history: null } }));
  await page.setViewportSize({ width: 360, height: 840 });
  await page.goto("/?tag=" + leftTag);
  await page.getByRole("button", { name: "전투", exact: true }).click();
  const list = page.getByRole("region", { name: "전투 기록", exact: true });
  const outcomeCases = [
    { map: "트리플 드리블", label: "승리", delta: "+8 트로피", color: /text-emerald/ },
    { map: "뒷마당 월드컵", label: "패배", delta: "-6 트로피", color: /text-rose/ },
    { map: "슈퍼 해변", label: "무승부", delta: "0 트로피", color: /text-slate/ },
  ];
  for (const { map, label, delta, color } of outcomeCases) {
    const card = list.getByRole("button", { name: new RegExp(map) });
    await expect(card.getByText(label, { exact: true })).toHaveClass(color);
    await expect(card.getByText(delta, { exact: true })).toHaveClass(color);
  }
  await list.getByRole("button", { name: /슈퍼 해변/ }).click();
  const detail = page.getByRole("dialog");
  await expect(detail.getByText("무승부", { exact: true })).toBeVisible();
  await expect(detail.getByText("0 트로피", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(detail).toHaveCount(0);
});
