import { expect, test } from "@playwright/test";
import { mockCommunityRegression, postId, title } from "./fixtures/community-regression";
import { getCommunityMessages } from "../src/i18n/communityMessages";
import { getCommunityListingMessages } from "../src/i18n/communityListingMessages";

test.use({viewport:{width:320,height:568},hasTouch:true});
const copy = getCommunityMessages("ko");
const labels = getCommunityListingMessages("ko");

test("browser back restores a delayed page of results without persisting search text", async ({page,context,baseURL}) => {
  await mockCommunityRegression(context,baseURL!,"ko");
  const pages: URLSearchParams[] = [];
  await context.route(url => url.pathname === "/api/community/posts", async route => {
    const params = new URL(route.request().url()).searchParams;
    pages.push(params);
    const posts = Array.from({length:20},(_,n) => ({
      id:n === 10 ? postId : "11111111-1111-4111-8111-"+String(n+20).padStart(12,"0"),
      title:"전략 "+params.get("page")+"-"+n, alias:"테스트", authorType:"member", status:"published",
      category:"guide", pinned:false, images:[], commentCount:0, createdAt:"2026-12-28T00:00:00Z",
    }));
    if (params.get("page") === "2") await new Promise(resolve=>setTimeout(resolve,120));
    await route.fulfill({json:{posts,hasMore:params.get("page")==="1"}});
  });
  await page.goto("/community");
  const guide = page.getByRole("button",{name:labels.guide,exact:true});
  await guide.click();
  const search = page.locator("form").filter({has:page.locator('input[type="search"]')});
  const field = search.locator("select").first();
  const sort = search.locator("select").last();
  await field.selectOption("body");
  await sort.selectOption("byComments");
  const query = "개인검색예시";
  await search.getByRole("searchbox").fill(query);
  await search.getByRole("searchbox").press("Enter");
  await page.getByRole("button",{name:copy.next,exact:true}).click();
  const link = page.getByRole("link",{name:"전략 2-10",exact:true});
  await link.evaluate(node=>node.scrollIntoView({block:"center",behavior:"instant"}));
  const y = await page.evaluate(()=>scrollY);
  expect(y).toBeGreaterThan(300);
  await link.tap();
  await expect(page).toHaveURL(new RegExp("/community/"+postId+"$"));
  await page.goBack();
  await expect(link).toBeVisible();
  await expect(guide).toHaveAttribute("aria-pressed","true");
  await expect(field).toHaveValue("body");
  await expect(sort).toHaveValue("byComments");
  await expect(search.getByRole("searchbox")).toHaveValue(query);
  expect(Object.fromEntries(pages.at(-1)!)).toMatchObject({query,category:"guide",page:"2",field:"body",sort:"byComments"});
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBeCloseTo(y,0);
  expect(await page.evaluate(()=>JSON.stringify([location.href,history.state,localStorage,sessionStorage]))).not.toContain(query);
  await page.reload();
  await expect(page.getByRole("link",{name:"전략 1-10",exact:true})).toBeVisible();
  await expect(search.getByRole("searchbox")).toHaveValue("");
  await expect(field).toHaveValue("title");
  await expect(sort).toHaveValue("latest");
});

test("a new visit via the list link starts without the previous search", async ({page,context,baseURL}) => {
  await mockCommunityRegression(context,baseURL!,"ko");
  await page.goto("/community");
  const search = page.locator('input[type="search"]').first();
  await search.fill("이전검색");
  const searched = page.waitForResponse(r=>new URL(r.url()).searchParams.get("query")==="이전검색");
  await search.press("Enter");
  await searched;
  await page.getByRole("link",{name:title,exact:true}).first().tap();
  await expect(page).toHaveURL(new RegExp("/community/"+postId+"$"));
  await page.getByRole("link",{name:copy.back,exact:true}).first().tap();
  await expect(page).toHaveURL(/\/community$/);
  await expect(search).toHaveValue("");
});

test("account change while reading clears the previous owner's filters", async ({page,context,baseURL}) => {
  const view = await mockCommunityRegression(context,baseURL!,"ko");
  view.member = 0;
  await page.goto("/community");
  await page.getByRole("button",{name:copy.mine,exact:true}).click();
  const search = page.locator('input[type="search"]').first();
  await search.fill("회원검색");
  await search.press("Enter");
  const link = page.getByRole("link",{name:title,exact:true}).first();
  await link.tap();
  await expect(page).toHaveURL(new RegExp("/community/"+postId+"$"));
  view.member = 1;
  const refresh = page.waitForResponse(r=>r.url().endsWith("/api/account"));
  await page.evaluate(()=>window.dispatchEvent(new Event("brawlStatusAccountSessionChanged")));
  await refresh;
  await page.goBack();
  await expect(page.getByRole("button",{name:copy.mine,exact:true})).toHaveAttribute("aria-pressed","false");
  await expect(search).toHaveValue("");
});

test("member submit stays accessible above a simulated keyboard", async ({page,context,baseURL}) => {
  const view = await mockCommunityRegression(context,baseURL!,"ko");
  view.member = 0;
  await page.goto("/community/new");
  const body = page.locator('textarea[name="body"]');
  await body.focus();
  await page.setViewportSize({width:320,height:318});
  const submit = page.getByRole("button",{name:copy.submitPost,exact:true});
  await expect(submit).toBeInViewport({ratio:0.95});
  await expect(body).toBeFocused();
  await expect(submit).toHaveCount(1);
});
