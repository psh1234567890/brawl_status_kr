import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { build } from "esbuild";
import { examples, type SearchCase, type SearchFixture } from "./fixtures/admin-search-panel-data";

const origin = "https://admin-search-fixture.test";
const source = process.env.K17_A25_FIXTURE;
const payloads: Record<SearchCase, SearchFixture> = source
  ? JSON.parse(readFileSync(source, "utf8").replace(/^\uFEFF/, ""))
  : examples;
let script: string;
let css: string;

test.beforeAll(async () => {
  const bundled = await build({ entryPoints: ["e2e/fixtures/admin-search-panel.tsx"], bundle: true,
    jsx: "automatic", outdir: "unused-k17", write: false, define: { "process.env": "{}" } });
  script = bundled.outputFiles.find(item => item.path.endsWith(".js"))!.text;
  css = bundled.outputFiles.find(item => item.path.endsWith(".css"))!.text;
});

async function open(page: Page, name: SearchCase = "example", width = 320, theme = "light", legacy = false) {
  await page.setViewportSize({ width, height: 830 });
  await page.unrouteAll({ behavior: "wait" });
  const data = payloads[name];
  await page.route(origin + "/snapshot", route => route.fulfill({ json: legacy ? { ...data, searchReport: undefined } : data }));
  await page.route(origin + "/main.js", route => route.fulfill({ contentType: "text/javascript", body: script }));
  await page.route(origin + "/main.css", route => route.fulfill({ contentType: "text/css", body: css }));
  await page.route(url => url.origin === origin && url.pathname === "/", route => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/main.css"><style>*{box-sizing:border-box}body{font:1rem system-ui;color:var(--theme-text);background:var(--background,#faf8fc)}main{max-width:1050px;margin:auto;padding-inline:8px}</style><main id="root"></main><script defer src="/main.js"></script>',
  }));
  await page.goto(origin + "/?theme=" + theme);
  await expect(overview(page)).toBeVisible();
}

const overview = (page: Page) => page.getByRole("region", { name: "플레이어 검색 요약", exact: true });
const ranking = (page: Page) => page.getByRole("region", { name: "태그별 검색 횟수 순위", exact: true });
const recent = (page: Page) => page.getByRole("region", { name: "최근 검색된 플레이어 태그", exact: true });
const recentList = (page: Page) => page.getByRole("region", { name: "최근 검색된 플레이어 태그 목록", exact: true });
const metric = (panel: Locator, name: string) => panel.getByText(name, { exact: true }).locator("..").locator("dd");

test("A25 example shows period-specific metrics, failure counts and separate automation", async ({ page }) => {
  await open(page);
  const summary = overview(page);
  for (const [label, value] of [["전체 검색 요청", "111회"], ["성공", "108회"], ["실패", "3회"],
    ["고유 태그", "15개"], ["반복 성공", "93회"], ["성공률", "97.3%"]]) {
    await expect(metric(summary, label)).toHaveText(value);
  }
  await expect(summary.getByText("2026-12-29", { exact: true })).toBeVisible();
  await summary.getByText("검색 실패 원인", { exact: true }).click();
  await expect(metric(summary, "플레이어 없음 (404)")).toHaveText("3회");
  await expect(ranking(page).getByRole("listitem").first()).toContainText("89회");
  await expect(recentList(page).getByRole("listitem").first()).toContainText("91회");
  await expect(recentList(page).getByText("국가 미확인 91회")).toBeVisible();
  const automation = page.getByRole("region", { name: "자동화·조회 패턴" });
  await expect(metric(automation, "식별된 자동화 요청")).toHaveText("12건");
  await expect(metric(automation, "한 시간에 30회 이상 조회된 태그")).toHaveText("1개");
  await expect(automation.getByText(/검토용/)).toBeVisible();

  const todayRows = await recentList(page).textContent();
  const next = summary.getByRole("button", { name: "최근 7일", exact: true });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(next).toBeFocused();
  await expect(next).toHaveAttribute("aria-pressed", "true");
  await expect(summary.getByText("2026-12-23", { exact: true })).toBeVisible();
  await expect(metric(summary, "성공")).toHaveText("114회");
  await expect(metric(summary, "고유 태그")).toHaveText("16개");
  await expect(metric(summary, "반복 성공")).toHaveText("98회");
  await expect(ranking(page).getByRole("listitem").first()).toContainText("91회");
  expect(await recentList(page).textContent()).toBe(todayRows);

  await summary.getByRole("button", { name: "전체 누적", exact: true }).click();
  await expect(summary.getByText(/2026.*12.*22.*부터 누적/)).toBeVisible();
  await expect(metric(summary, "전체 검색 요청")).toHaveText("1,117회");
  await expect(metric(summary, "고유 태그")).toHaveText("미집계");
  await expect(ranking(page).getByText("누적 태그 순위는 미집계입니다.")).toBeVisible();
  expect(await recentList(page).textContent()).toBe(todayRows);
});

test("recent results use their own 200-row limit, search scope and sorting", async ({ page }) => {
  await open(page, "truncated", 320, "dark");
  await expect(metric(overview(page), "고유 태그")).toHaveText("205개");
  await expect(ranking(page).getByRole("listitem")).toHaveCount(20);
  await expect(ranking(page).getByRole("listitem").first()).toContainText("#FIX1");
  const rows = recentList(page).getByRole("listitem");
  await expect(rows).toHaveCount(200);
  await expect(recentList(page).getByText("#FIX1", { exact: true })).toHaveCount(0);
  await expect(rows.first()).toContainText("#FIX205");
  await expect(recent(page).getByText(/최대 200개/)).toBeVisible();
  const recentBox = await recentList(page).evaluate(element => ({
    width: element.clientWidth, contentWidth: element.scrollWidth, height: element.clientHeight, contentHeight: element.scrollHeight,
  }));
  expect(recentBox.contentWidth).toBe(recentBox.width);
  expect(recentBox.contentHeight).toBeGreaterThan(recentBox.height);
  await recentList(page).focus();
  await page.keyboard.press("PageDown");
  await expect.poll(() => recentList(page).evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  const search = recent(page).getByRole("searchbox", { name: "태그 검색 (최근 목록)", exact: true });
  await search.fill("#fix205");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("#FIX205");
  await expect(ranking(page).getByRole("listitem")).toHaveCount(20);
  await search.fill("NO_RESULTS");
  await expect(recent(page).getByText("검색 조건에 맞는 최근 태그가 없습니다.")).toBeVisible();
  await search.fill("");
  await recent(page).getByRole("combobox", { name: "최근 목록 정렬" }).selectOption("count");
  await expect(rows.first()).toContainText("#FIX10");
  await expect(recent(page).getByText("200개 표시")).toBeVisible();
});

test("missing collection and measured zero stay distinct", async ({ page }) => {
  await open(page, "empty");
  await expect(metric(overview(page), "전체 검색 요청")).toHaveText("미집계");
  await expect(metric(overview(page), "성공률")).toHaveText("미집계");
  await expect(ranking(page).getByText("이 기간의 태그 순위는 미집계입니다.")).toBeVisible();
  await expect(recent(page).getByText("최근 태그 기록은 미집계입니다.")).toBeVisible();
  await open(page, "zero");
  await expect(metric(overview(page), "전체 검색 요청")).toHaveText("0회");
  await expect(metric(overview(page), "고유 태그")).toHaveText("0개");
  await expect(metric(overview(page), "성공률")).toHaveText("해당 없음");
  await expect(ranking(page).getByText("이 기간에 성공한 태그 검색이 없습니다.")).toBeVisible();
});

test("equal totals cannot hide hourly gaps and a missing tag source never becomes zero", async ({ page }) => {
  await open(page, "offset");
  await expect(metric(overview(page), "성공")).toHaveText("0회");
  await expect(recent(page).getByText(/기록은 일부 누락/)).toBeVisible();
  await overview(page).getByRole("button", { name: "최근 7일", exact: true }).click();
  await expect(metric(overview(page), "성공")).toHaveText("3회");
  await expect(overview(page).getByRole("status")).toHaveText(/관측한 검색은 3회/);
  await expect(metric(overview(page), "고유 태그")).toHaveText("미집계");
  await expect(metric(overview(page), "반복 성공")).toHaveText("미집계");
  await expect(ranking(page).getByRole("listitem")).toHaveCount(0);
  await expect(recentList(page).getByRole("listitem")).toHaveCount(1);

  await open(page, "missing");
  await expect(metric(overview(page), "성공")).toHaveText("2회");
  await expect(overview(page).getByRole("status")).toHaveText(/관측한 검색은 0회/);
  await expect(metric(overview(page), "고유 태그")).toHaveText("미집계");
  await expect(ranking(page).getByRole("listitem")).toHaveCount(0);
});

test("older responses keep the known search counts and independently supplied recent tags", async ({ page }) => {
  await open(page, "example", 320, "light", true);
  await expect(metric(overview(page), "전체 검색 요청")).toHaveText("111회");
  await expect(metric(overview(page), "성공")).toHaveText("108회");
  await expect(metric(overview(page), "고유 태그")).toHaveText("미집계");
  await expect(ranking(page).getByRole("listitem")).toHaveCount(0);
  await expect(recentList(page).getByRole("listitem").first()).toContainText("91회");
});

test("five widths, both themes and 200% text keep numbers and controls in view", async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    await open(page, "example", 320, theme);
    for (const width of [320, 360, 390, 412, 1280]) {
      await page.setViewportSize({ width, height: 830 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(recentList(page).locator("strong").first()).toContainText("91회");
      const choices = overview(page).getByRole("group").getByRole("button");
      expect(await choices.evaluateAll(nodes => Math.min(...nodes.map(node => node.getBoundingClientRect().height))))
        .toBeGreaterThanOrEqual(43.5);
    }
    await page.setViewportSize({ width: 320, height: 830 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    expect(await recentList(page).evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(
      await recentList(page).evaluate(element => element.clientWidth),
    );
  }
});
