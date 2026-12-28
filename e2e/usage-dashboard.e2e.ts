import { expect, test } from "@playwright/test";
import { emptyEngagement } from "../src/utils/usageEvents";
import { emptyProductCounts } from "../src/utils/productFunnel";

test("product flow dashboard uses session denominators and remains readable on mobile", async ({ page }) => {
  const base = { visits: 10, searches: 10, successfulSearches: 9, gameEnds: 1 };
  const counts = { ...emptyProductCounts(), sessions: 10, active: 8, searches: 4, followups: 1, meta: 1, save: 1 };
  await page.route("**/api/admin/usage", route => route.fulfill({ json: {
    automatedToday:17,automatedLast7Days:48,automatedAllTime:60,automationFirstSeen:"2026-10-13T00:00:00Z",
    today: base, last7Days: base, allTime: base, daily: [], byGame: {}, byGameToday: {}, byGameAllTime: {},
    recentHours: [], recentSearchTags: [], trackingStartedAt: "2026-09-01T00:00:00Z", sampledAt: "2026-10-18T03:00:00Z",
    productFunnel: { today: counts, last7Days: counts, allTime: counts, trackingStartedAt: "2026-10-18T03:00:00Z" },
  } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/usage");
  const split = page.getByRole("region",{name:"자동화·조회 패턴"});
  await expect(split.getByText("17건",{exact:true})).toBeVisible();
  await expect(page.getByRole("region",{name:"오늘 참여 세션"}).getByText("8",{exact:true})).toBeVisible();
  const panel = page.getByRole("region", { name: "오늘 유효 이용·검색 후 행동" });
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("검색 → 다음 행동 비율: 25.0%");
  await expect(panel).toContainText("유효 이용 세션 비중: 80.0%");
  await expect(panel).toContainText("D7 코호트 재방문율이 아닙니다");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await panel.screenshot({ path: test.info().outputPath("product-funnel-mobile.png") });
  await page.getByRole("button", { name: "최근 7일", exact: true }).click();
  await expect(page.getByRole("region", { name: "최근 7일 유효 이용·검색 후 행동" })).toContainText("25.0%");
});

test("operator sees measured returns and leaves unknown monthly costs blank", async ({ page }) => {
  const counts = { visits: 10, searches: 10, successfulSearches: 9, gameEnds: 1 };
  const engagementCounts = { ...emptyEngagement(), pageViews: 25, browserSessions: 10, returningBrowserSessions: 3, saves: 2 };
  await page.route("**/api/admin/usage", route => route.fulfill({ json: {
    today: counts, last7Days: counts, allTime: counts, daily: [], byGame: {}, byGameToday: {}, byGameAllTime: {},
    recentHours: [], recentSearchTags: [], trackingStartedAt: "2026-10-13T00:00:00Z", sampledAt: "2026-10-13T03:00:00Z",
    engagement: { today: engagementCounts, last7Days: engagementCounts, allTime: engagementCounts, trackingStartedAt: "2026-10-13T00:00:00Z" },
  } }));
  await page.goto("/admin/usage");
  await expect(page.getByText("7일 내 재방문 세션 비중: 30.0%")).toBeVisible();
  await expect(page.getByText("수익·비용 차액: 미확인", { exact: true })).toBeVisible();
  const panel = page.getByRole("region", { name: "월별 수익·운영비" });
  await panel.getByLabel("집계 월").fill("2026-10");
  for (const label of ["광고 수익 (원)", "스폰서 수익 (원)", "순수 후원 (원)", "호스팅 비용 (원)", "DB 비용 (원)", "도메인 월 환산 비용 (원)", "기타 비용·수수료 (원)"]) {
    await panel.getByLabel(label, { exact: true }).fill(label === "광고 수익 (원)" ? "1000" : label === "DB 비용 (원)" ? "500" : "0");
  }
  await expect(panel.getByRole("status").first()).toContainText("차액 500원");
  await panel.getByRole("button", { name: "이 브라우저에 저장" }).click();
  await page.reload();
  await panel.getByLabel("집계 월").fill("2026-10");
  await panel.getByRole("button", { name: "선택 월 불러오기" }).click();
  await expect(panel.getByRole("status").first()).toContainText("차액 500원");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await panel.scrollIntoViewIfNeeded();
  await panel.screenshot({ path: test.info().outputPath("monthly-finance-mobile.png") });
});

test("admin dashboard switches between today, seven days, and lifetime totals", async ({ page }) => {
  await page.route("**/api/admin/usage", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      today: { visits: 2, searches: 3, successfulSearches: 2, gameEnds: 1 },
      last7Days: { visits: 8, searches: 11, successfulSearches: 9, gameEnds: 5 },
      allTime: { visits: 123, searches: 250, successfulSearches: 220, gameEnds: 90 },
      byGameToday: { map_quiz: 1 },
      byGame: { map_quiz: 5 },
      byGameAllTime: { map_quiz: 90 },
      failureReasonsToday: { player_search_error_404: 1 },
      failureReasonsLast7Days: { player_search_error_404: 1, player_search_error_5xx: 1 },
      failureReasonsAllTime: { player_search_error_404: 5, player_search_error_5xx: 10 },
      trackingStartedAt: "2026-10-10T00:00:00.000Z",
      daily: [{ day: "2026-10-12", visits: 2 }],
      recentHours: [],
      recentSearchTags: [],
      sampledAt: "2026-10-12T03:00:00.000Z",
    }),
  }));
  await page.goto("/admin/usage");
  const stats = page.locator("article");
  await expect(stats.first()).toContainText("오늘 방문 세션");
  await expect(stats.first()).toContainText("2");
  await page.getByText("검색 실패 원인", { exact: true }).click();
  await expect(page.getByText("플레이어 없음 (404)").locator("..")).toContainText("1회");
  await page.getByRole("button", { name: "최근 7일", exact: true }).click();
  await expect(stats.first()).toContainText("최근 7일 방문 세션");
  await expect(stats.first()).toContainText("8");
  await expect(page.getByText("서버·외부 API 오류 (5xx)", { exact: true }).locator("..")).toContainText("1회");
  await page.getByRole("button", { name: "전체 누적", exact: true }).click();
  await expect(stats.first()).toContainText("전체 누적 방문 세션");
  await expect(stats.first()).toContainText("123");
  await expect(page.getByText("검색 실패 원인", { exact: true })).toBeVisible();
  await expect(page.getByText("이전 기록·미분류", { exact: true }).locator("..")).toContainText("15회");
  await expect(page.getByRole("heading", { name: "전체 누적 미니게임별 종료" })).toBeVisible();
  await expect(page.getByRole("button", { name: "전체 누적" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/부터 누적 · 한국 시간 기준/)).toBeVisible();
});

test("recent player tags stay in a fixed, keyboard-accessible scrolling list on desktop and mobile", async ({ page }) => {
  const tags = Array.from({ length: 200 }, (_, index) => ({
    playerTag: `2PYLQ${String(index).padStart(2, "0")}`,
    searchCount: String(index === 0 ? 5 : index + 1),
    lastSearchedAt: "2026-10-12T02:00:00.000Z",
    countries: index === 0
      ? [{ countryCode: "KR", searchCount: "2" }, { countryCode: "JP", searchCount: "1" }]
      : index === 1 ? [{ countryCode: "ZZ", searchCount: "2" }] : [],
  }));
  await page.route("**/api/admin/usage", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      today: { visits: 3, searches: 4, successfulSearches: 3, gameEnds: 1 },
      last7Days: { visits: 12, searches: 20, successfulSearches: 18, gameEnds: 5 },
      allTime: { visits: 100, searches: 250, successfulSearches: 230, gameEnds: 40 },
      byGameToday: {},
      byGame: {},
      byGameAllTime: {},
      trackingStartedAt: "2026-10-10T00:00:00.000Z",
      daily: [],
      recentHours: [],
      recentSearchTags: tags,
      sampledAt: "2026-10-12T02:00:00.000Z",
    }),
  }));

  await page.goto("/admin/usage");
  const region = page.getByRole("region", { name: "최근 검색된 플레이어 태그 목록" });
  await expect(region).toBeVisible();
  await expect(region).toHaveAttribute("tabindex", "0");
  await expect(region.getByRole("listitem")).toHaveCount(200);
  await expect(region.getByRole("listitem").first()).toContainText("마지막 검색");
  await expect(region.getByRole("listitem").first()).toContainText(/(한국|대한민국) 2회/);
  await expect(region.getByRole("listitem").first()).toContainText("일본 1회");
  await expect(region.getByRole("listitem").first()).toContainText("이전 기록·미분류 2회");
  await expect(region.getByRole("listitem").nth(1)).toContainText("국가 미확인 2회");
  await expect(region.getByRole("listitem").nth(1)).not.toContainText("이전 기록");
  expect(await region.evaluate((element) => ({
    scrollable: element.scrollHeight > element.clientHeight,
    maxHeight: element.getBoundingClientRect().height,
    overflowY: getComputedStyle(element).overflowY,
  }))).toMatchObject({ scrollable: true, maxHeight: 304, overflowY: "auto" });
  await region.focus();
  await expect(region).toBeFocused();

  await region.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  expect(await region.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(region.getByRole("listitem").last()).toBeAttached();

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await region.evaluate((element) => ({
    height: element.getBoundingClientRect().height,
    hasHorizontalScroll: element.scrollWidth > element.clientWidth,
  }))).toEqual({ height: 304, hasHorizontalScroll: false });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
