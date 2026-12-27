import { pixel } from "./fixtures/pixel";
import { expect, test, type Page, type Route } from "@playwright/test";

// Synthetic players only. The battle log and the stored summary load after the profile,
// so each test controls when and how those two requests answer.
const tagA = "9C82J8YPP";
const tagB = "2PYLQ";

type Handler = (route: Route, tag: string) => Promise<unknown> | unknown;
type Result = "victory" | "defeat";

test.beforeEach(async ({ context, page }) => {
  await context.addCookies([{ name: "brawl-locale", value: "ko", url: "http://localhost:3020" }]);
  await page.route("https://cdn.brawlify.com/**", route => route.fulfill({ contentType: "image/png", body: pixel }));
  await page.route("**/api/usage/event", route => route.fulfill({ status: 204 }));
  await page.route("**/api/events", route => route.fulfill({ json: { active: [], upcoming: [], fetchedAt: new Date().toISOString() } }));
  await page.route(/\/api\/player\/skins\?tag=/, route => route.fulfill({ status: 204 }));
});

test("the profile appears first and a loading win rate is not shown as 0%", async ({ page }) => {
  const battles = gate();
  await mockSearch(page, { matches: async route => { await battles.opened; await route.fulfill({ json: battleLog(["victory", "victory", "defeat"]) }); } });
  await page.goto(`/?tag=${tagA}`);

  await expect(page.getByRole("heading", { level: 1, name: "Player 9C82J8YPP" })).toBeVisible();
  const winRate = page.getByRole("button", { name: /최근 승률/ });
  await expect(winRate).toContainText("불러오는 중");
  await expect(winRate).not.toContainText("%");
  await expect(page.getByRole("button", { name: /저장된 전투/ })).toContainText("불러오는 중");
  await expect(page.getByRole("region", { name: "프로필 아이콘" })).toContainText("불러오는 중");

  battles.open();
  await expect(winRate).toContainText("66%");
  await expect(page.getByRole("button", { name: /저장된 전투/ })).toContainText("7전");
  await expect(page.getByText("불러오는 중")).toHaveCount(0);
});

test("a failed battle log is shown as a failure and can be retried without losing the profile", async ({ page }) => {
  let healthy = false;
  await mockSearch(page, {
    matches: route => healthy
      ? route.fulfill({ json: battleLog(["victory"]) })
      : route.fulfill({ status: 503, json: { error: "offline" } }),
  });
  await page.goto(`/?tag=${tagA}`);

  const heading = page.getByRole("heading", { level: 1, name: "Player 9C82J8YPP" });
  const winRate = page.getByRole("button", { name: /최근 승률/ });
  await expect(winRate).toContainText("불러오지 못함");
  await expect(winRate).not.toContainText("%");
  await expect(page.getByRole("button", { name: /많이 이긴 모드/ })).toContainText("불러오지 못함");
  await expect(page.getByText("프로필은 불러왔지만 최근 전투 기록은 갱신하지 못했습니다.", { exact: false })).toBeVisible();

  await page.getByRole("button", { name: "전투", exact: true }).click();
  await expect(page.getByRole("heading", { name: "전투 기록을 불러오지 못했습니다" })).toBeVisible();
  healthy = true;
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(heading).toBeVisible();
  await expect(page.getByRole("region", { name: "전투 기록", exact: true })).toBeVisible();
  await expect(page.getByText("프로필은 불러왔지만 최근 전투 기록은 갱신하지 못했습니다.", { exact: false })).toHaveCount(0);

  await page.getByRole("button", { name: "요약", exact: true }).click();
  await expect(winRate).toContainText("100%");
});

test("no counted battles and a real 0% look different", async ({ page }) => {
  await mockSearch(page, {
    matches: (route, tag) => route.fulfill({ json: battleLog(tag === tagA ? [] : ["defeat", "defeat"]) }),
  });
  await page.goto(`/?tag=${tagA}`);
  const winRate = page.getByRole("button", { name: /최근 승률/ });
  await expect(winRate).toContainText("기록 없음");
  await expect(winRate).not.toContainText("%");
  await expect(page.getByRole("region", { name: "프로필 아이콘" })).toContainText("최근 전투 없음");

  await page.goto(`/?tag=${tagB}`);
  await expect(page.getByRole("heading", { level: 1, name: "Player 2PYLQ" })).toBeVisible();
  await expect(winRate).toContainText("0%");
  await expect(winRate).not.toContainText("기록 없음");
  await expect(page.getByRole("region", { name: "프로필 아이콘" })).toContainText("0%");
});

test("a failed summary is shown as a failure, not as zero stored battles", async ({ page }) => {
  let healthy = false;
  let battleRequests = 0;
  await mockSearch(page, {
    matches: route => { battleRequests += 1; return route.fulfill({ json: battleLog(["victory"]) }); },
    summary: route => healthy ? route.fulfill({ json: summary(7) }) : route.fulfill({ status: 503, json: { error: "offline" } }),
  });
  await page.goto(`/?tag=${tagA}`);

  const stored = page.getByRole("button", { name: /저장된 전투/ });
  await expect(stored).toContainText("불러오지 못함");
  await expect(stored).not.toContainText("0전");
  await expect(page.getByRole("button", { name: /최근 승률/ })).toContainText("100%");

  await page.getByRole("button", { name: "누적", exact: true }).click();
  await expect(page.getByRole("heading", { name: "누적 기록을 불러오지 못했습니다" })).toBeVisible();
  healthy = true;
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(page.getByRole("heading", { name: "누적 기록을 불러오지 못했습니다" })).toHaveCount(0);
  await page.getByRole("button", { name: "요약", exact: true }).click();
  await expect(stored).toContainText("7전");
  await expect(page.getByRole("button", { name: /최근 승률/ })).toContainText("100%");
  // The battle log was already loaded, so the retry asks only for the summary.
  expect(battleRequests).toBe(1);
});

test("a slow profile for an earlier tag cannot replace the tag searched after it", async ({ page }) => {
  const slowProfile = gate();
  let lateProfileSent = false;
  const started = gate();
  await mockSearch(page, {
    profile: async (route, tag) => {
      if (tag === tagA) {
        started.open();
        await slowProfile.opened;
        lateProfileSent = true;
        await route.fulfill({ json: profile(tag) }).catch(() => {});
        return;
      }
      await route.fulfill({ json: profile(tag) });
    },
  });
  // The search button is disabled while a profile is loading, so the second tag comes from a recent-search chip.
  await page.addInitScript(tags => localStorage.setItem("recentTags", JSON.stringify(tags)), [tagA, tagB]);
  await page.goto(`/?tag=${tagA}`);
  await started.opened;
  await expect(page.getByRole("button", { name: tagA, exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: tagB, exact: true })).toBeEnabled();
  await page.getByRole("button", { name: tagB, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Player 2PYLQ" })).toBeVisible();

  slowProfile.open();
  await expect.poll(() => lateProfileSent).toBe(true);
  await page.waitForTimeout(300);
  await expect(page.getByRole("heading", { level: 1, name: "Player 2PYLQ" })).toBeVisible();
  await expect(page.getByText("Player 9C82J8YPP")).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("tag")).toBe(tagB);
});

test("late battle and summary answers for an earlier tag do not change the current player's figures", async ({ page }) => {
  const slowBattles = gate();
  let lateBattlesSent = false;
  let summaryRequestsForA = 0;
  await mockSearch(page, {
    matches: async (route, tag) => {
      if (tag === tagA) {
        await slowBattles.opened;
        lateBattlesSent = true;
        await route.fulfill({ json: battleLog(["defeat", "defeat", "defeat"]) }).catch(() => {});
        return;
      }
      await route.fulfill({ json: battleLog(["victory"]) });
    },
    summary: (route, tag) => {
      if (tag === tagA) summaryRequestsForA += 1;
      return route.fulfill({ json: summary(tag === tagA ? 999 : 7) });
    },
  });
  await page.goto(`/?tag=${tagA}`);
  await expect(page.getByRole("heading", { level: 1, name: "Player 9C82J8YPP" })).toBeVisible();
  await page.getByRole("textbox", { name: "플레이어 태그" }).fill(tagB);
  await page.getByRole("textbox", { name: "플레이어 태그" }).press("Enter");

  const winRate = page.getByRole("button", { name: /최근 승률/ });
  const stored = page.getByRole("button", { name: /저장된 전투/ });
  await expect(page.getByRole("heading", { level: 1, name: "Player 2PYLQ" })).toBeVisible();
  await expect(winRate).toContainText("100%");
  await expect(stored).toContainText("7전");

  slowBattles.open();
  await expect.poll(() => lateBattlesSent).toBe(true);
  await page.waitForTimeout(300);
  await expect(winRate).toContainText("100%");
  await expect(stored).toContainText("7전");
  expect(summaryRequestsForA).toBe(0);
});

/** A promise the test opens when the held request may answer. */
function gate() {
  let open!: () => void;
  const opened = new Promise<void>(resolve => { open = resolve; });
  return { opened, open };
}

async function mockSearch(page: Page, handlers: { profile?: Handler; matches?: Handler; summary?: Handler } = {}) {
  const tagOf = (route: Route) => new URL(route.request().url()).searchParams.get("tag") ?? "";
  await page.route(/\/api\/player\?tag=/, route =>
    handlers.profile ? handlers.profile(route, tagOf(route)) : route.fulfill({ json: profile(tagOf(route)) }));
  await page.route(/\/api\/player\/matches\?tag=/, route =>
    handlers.matches ? handlers.matches(route, tagOf(route)) : route.fulfill({ json: battleLog(["victory"]) }));
  await page.route(/\/api\/player\/summary\?tag=/, route =>
    handlers.summary ? handlers.summary(route, tagOf(route)) : route.fulfill({ json: summary(7) }));
}

function profile(tag: string) {
  return {
    tag: `#${tag}`, name: `Player ${tag}`, trophies: 12345, highestTrophies: 13000, expLevel: 50,
    "3vs3Victories": 100, soloVictories: 20, duoVictories: 30,
    brawlers: [{ id: 16000000, name: "SHELLY", power: 11, trophies: 500, highestTrophies: 700,
      gadgets: [], starPowers: [], hyperCharges: [], gears: [] }],
  };
}

function battleLog(results: Result[]) {
  return {
    storageStatus: "saved",
    items: results.map((result, index) => ({
      battleTime: `20261012T1230${String(10 + index)}.000Z`,
      event: { mode: "gemGrab", map: "Hard Rock Mine" },
      battle: {
        type: "ranked", result, duration: 120, trophyChange: result === "victory" ? 8 : -8,
        teams: [
          [{ tag: `#${tagA}`, name: "Player", brawler: { id: 16000000, name: "SHELLY", power: 11, trophies: 500 } }],
          [{ tag: "#2PY", name: "Opponent", brawler: { id: 16000001, name: "COLT", power: 9, trophies: 400 } }],
        ],
      },
    })),
  };
}

function summary(totalTrackedGames: number) {
  return {
    stats: { totalGames: totalTrackedGames, brawlers: [] },
    history: { totalTrackedGames, trackedDays: 1, totalTrophyDelta: 0, daily: [], topModes: [], topMaps: [] },
  };
}
