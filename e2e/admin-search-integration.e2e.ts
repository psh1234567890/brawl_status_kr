import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { examples, type SearchCase, type SearchFixture } from "./fixtures/admin-search-panel-data";

const source = process.env.K17_A25_FIXTURE;
const inputs: Record<SearchCase, SearchFixture> = source
  ? JSON.parse(readFileSync(source, "utf8").replace(/^\uFEFF/, "")) : examples;

for (const key of Object.keys(inputs) as SearchCase[]) {
  test("integrated search report · "+key, async ({ page }) => {
    let reads = 0;
    const data = inputs[key];
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.name));
    await page.route("**/api/admin/usage", route => {
      reads++;
      return route.fulfill({json:{
        daily:[], recentHours:[], byGame:{}, byGameToday:{}, byGameAllTime:{},
        sampledAt:"2026-12-29T03:30:00Z", ...data,
      }});
    });
    await page.setViewportSize({width:320,height:640});
    await page.goto("/admin/usage");
    const summary = page.getByRole("region", {name:"플레이어 검색 요약"});
    const ranking = page.getByRole("region", {name:"태그별 검색 횟수 순위"});
    await expect(page.getByRole("group", {name:"집계 기간 선택"})).toHaveCount(1);
    for (const [period,label,width] of [["today","오늘",320],["last7Days","최근 7일",390]] as const) {
      await page.setViewportSize({width,height:720});
      await summary.getByRole("button",{name:label,exact:true}).click();
      const item = data.searchReport![period];
      const distinct = summary.getByText("고유 태그", {exact:true}).locator("..");
      await expect(distinct).toContainText(item.distinctTags == null ? "미집계" : item.distinctTags+"개");
      await expect(ranking.getByRole("listitem")).toHaveCount(item.topTags?.length ?? 0);
      await expect(page.locator("article").first()).toContainText(label+" 방문 세션");
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await summary.getByRole("button",{name:"전체 누적"}).click();
    await expect(ranking).toContainText("누적 태그 순위는 미집계");
    await expect(page.getByRole("region",{name:"최근 검색된 플레이어 태그 목록"}).getByRole("listitem")).toHaveCount(data.recentSearchTags.length);
    expect(reads).toBe(1);
    expect(errors).toEqual([]);
  });
}
