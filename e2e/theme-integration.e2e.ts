import { expect,test } from "@playwright/test";
import {localizedHref,locales} from "../src/i18n/config";
import {getThemeMessages} from "../src/i18n/themeMessages";
import {themeKey} from "../src/utils/theme";

test.beforeEach(async ({context,baseURL})=>{
  await context.addCookies([{name:"brawl-locale",value:"ko",url:baseURL!}]);
  await context.route("**/api/**",route=>{
    const path = new URL(route.request().url()).pathname;
    const json = path==="/api/account" ? {state:"guest"} : path==="/api/events" ? {active:[],upcoming:[]} : {posts:[],hasMore:false};
    return route.fulfill({json});
  });
});

test("stored preference sets the first frame before hydration",async ({page})=>{
  await page.emulateMedia({colorScheme:"light"});
  await page.addInitScript(key=>localStorage.setItem(key,"dark"),themeKey);
  await page.route("**/_next/static/**/*.js",route=>route.abort());
  await page.goto("/community",{waitUntil:"domcontentloaded"});
  await expect(page.locator("html")).toHaveAttribute("data-theme","dark");
  await expect(page.locator("html")).toHaveCSS("color-scheme","dark");
  await expect(page.locator("header").first().locator("..")).toHaveCSS("background-color","rgb(21, 17, 34)");
});

test("system changes, two-tab selection, reload, reduced motion and mobile menu",async ({page,context})=>{
  await page.setViewportSize({width:1280,height:800});
  await page.goto("/community");
  // Firefox can reset the media override when a new document loads.
  await page.emulateMedia({colorScheme:"dark",reducedMotion:"reduce"});
  const picker=page.getByRole("combobox",{name:"테마"});
  await expect(picker).toHaveValue("system");
  const html=page.locator("html");
  await expect(html).toHaveAttribute("data-theme","dark");
  await expect(picker).toHaveCSS("transition-duration","0s");
  await page.emulateMedia({colorScheme:"light"});
  await expect(html).toHaveAttribute("data-theme","light");
  const second=await context.newPage();
  await second.goto("/en/community");
  await picker.selectOption("dark");
  await expect(html).toHaveAttribute("data-theme","dark");
  await expect.poll(()=>page.evaluate(key=>localStorage.getItem(key),themeKey)).toBe("dark");
  await expect(second.locator("html")).toHaveAttribute("data-theme","dark");
  await expect(second.getByRole("combobox",{name:"Theme"})).toHaveValue("dark");
  await page.reload();
  await expect(picker).toHaveValue("dark");
  await page.setViewportSize({width:360,height:800});
  await page.getByLabel("전체 메뉴",{exact:true}).click();
  await expect(picker).toBeVisible();
  await picker.selectOption("light");
  await expect(html).toHaveAttribute("data-theme","light");
  await page.emulateMedia({colorScheme:"dark"});
  await expect(html).toHaveAttribute("data-theme","light");
  await picker.selectOption("system");
  await expect(html).toHaveAttribute("data-theme","dark");
  await second.close();
  await page.goto("/contact");
  await page.emulateMedia({colorScheme:"dark"});
  await expect(page.locator("article h1")).toHaveCSS("color","rgb(200, 182, 255)");
  await expect(page.locator("#email")).toHaveCSS("color","rgb(242, 238, 248)");
});

test("denied storage leaves a working session selection",async({page})=>{
  await page.setViewportSize({width:1280,height:800});
  await page.addInitScript(()=>Object.defineProperty(window,"localStorage",{get(){throw new Error("storage unavailable");}}));
  await page.emulateMedia({colorScheme:"light"});
  await page.goto("/community");
  await page.getByRole("combobox",{name:"테마"}).selectOption("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme","dark");
});

test("localized headers fit; mobile and desktop keep one usable theme control",async({page})=>{
  test.setTimeout(60000);
  await page.emulateMedia({colorScheme:"dark"});
  for(const locale of locales) {
    await page.setViewportSize({width:1280,height:800});
    await page.goto(localizedHref(locale,"/community"));
    const picker=page.getByRole("combobox",{name:getThemeMessages(locale).label,exact:true});
    await expect(picker).toHaveCount(1);
    for(const width of [1280,1051,390,360]){
      await page.setViewportSize({width,height:800});
      const header=page.locator("header").first();
      if(width===390) await header.locator("summary").click();
      if(width!==1051) await expect(picker).toBeVisible();
      const overflow = await header.evaluate(node=>Math.max(node.scrollWidth-node.clientWidth,
        node.querySelector("summary")!.getBoundingClientRect().right-innerWidth));
      expect(overflow,locale+" "+width).toBeLessThanOrEqual(1);
    }
  }
});
