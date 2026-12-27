import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import { getCommunityGuestMessages } from "../src/i18n/communityGuestMessages";
import { getParticipationMessages } from "../src/i18n/communityParticipationMessages";
import { locales, type Locale } from "../src/i18n/config";
import { pixel } from "./fixtures/pixel";

const origin = "https://k12.test";
const recent = { season: 7, patch: 2, modeId: 0 };
const past = { season: 6, patch: 1, modeId: 0 };
const id = (n: number) => "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
let script: string;
let css: string;

test.beforeAll(async () => {
  const built = await build({ entryPoints: ["e2e/fixtures/community-participation-ui.tsx"],
    bundle: true, jsx: "automatic", outdir: "unused-k12-fixture", write: false, define: { "process.env": "{}" } });
  script = built.outputFiles.find(file => file.path.endsWith(".js"))!.text;
  css = built.outputFiles.find(file => file.path.endsWith(".css"))!.text;
});

async function open(page: Page, locale: Locale = "en", width = 390, theme = "light") {
  await page.setViewportSize({ width, height: 850 });
  await page.route(origin + "/script.js", route => route.fulfill({ contentType: "text/javascript", body: script }));
  await page.route(origin + "/styles.css", route => route.fulfill({ contentType: "text/css", body: css }));
  await page.route(origin + "/api/community/images/*", route => route.request().url().endsWith(id(2))
    ? route.fulfill({ status: 404 }) : route.fulfill({ contentType: "image/png", body: pixel }));
  await page.route(url => url.origin === origin && url.pathname === "/", route => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box}body{font:16px system-ui;background:var(--background,#fff)}main{display:grid;gap:12px;max-width:780px;margin:auto}nav{display:flex;gap:4px;flex-wrap:wrap}</style><link rel="stylesheet" href="/styles.css"><main id="root"></main><script defer src="/script.js"></script>',
  }));
  await page.goto(origin + "/?locale=" + locale + "&theme=" + theme);
}

test("the poll editor validates normalized choices, deadlines, and attached images", async ({ page }) => {
  await open(page, "en", 360);
  const editor = page.getByRole("region", { name: "Poll editor fixture" });
  const button = editor.getByRole("button", { name: "Prepare vote" });
  await editor.getByRole("checkbox", { name: "Add a poll" }).check();
  await expect(button).toHaveCount(0);
  await editor.getByRole("textbox", { name: "Option 1" }).fill("  First   choice ");
  await editor.getByRole("textbox", { name: "Option 2" }).fill("Ｆｉｒｓｔ choice");
  await expect(editor.getByRole("status")).toHaveText("Enter 2–6 different options of 1–60 characters each.");
  await editor.getByRole("textbox", { name: "Option 2" }).fill("Second");
  const date = editor.locator("input[type=datetime-local]");
  await date.fill("2000-01-01T00:00");
  await expect(editor.getByRole("status")).toContainText("next 30 days");
  await date.fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 16));
  await expect(button).toBeVisible();
  await editor.getByRole("checkbox", { name: "Image poll" }).check();
  await expect(button).toHaveCount(0);
  await editor.getByRole("combobox", { name: "Choose an attached image 1" }).selectOption(id(1));
  const second = editor.getByRole("combobox", { name: "Choose an attached image 2" });
  await expect(second.getByRole("option", { name: "Mock attachment 1" })).toHaveAttribute("disabled", "");
  await second.selectOption(id(2));
  await editor.getByRole("combobox", { name: "Maximum choices" }).selectOption("2");
  await editor.getByRole("button", { name: "Add option" }).click();
  await expect(editor.getByRole("button", { name: "Add option" })).toHaveCount(0);
  await editor.getByRole("button", { name: "Remove · Option 3" }).click();
  const sent = page.waitForRequest(origin + "/action/create-poll");
  await page.route(origin + "/action/create-poll", route => route.fulfill({ json: { saved: true } }));
  await button.click();
  const payload = (await sent).postDataJSON();
  expect(payload.options).toEqual([{ label: "First choice", imageId: id(1) }, { label: "Second", imageId: id(2) }]);
  expect(payload.maxChoices).toBe(2);
  expect(payload.endsAt).toMatch(/:00\.000Z$/);
});

test("multiple image choices use participant percentages and submit at most once", async ({ page }) => {
  await open(page);
  const poll = page.getByRole("region", { name: "Poll", exact: true });
  await expect(poll.getByText("Participants 3")).toBeVisible();
  await expect(poll.getByText("2 · 66.7%")).toBeVisible();
  await expect(poll.getByText("1 · 33.3%", { exact: true })).toHaveCount(2);
  const center = poll.getByRole("checkbox", { name: "Center" });
  await center.focus();
  await page.keyboard.press("Space");
  await poll.getByRole("checkbox", { name: "Right" }).check();
  await expect(poll.getByRole("checkbox", { name: /Left/ })).toBeDisabled();
  await expect(poll.getByText("Could not load the photo.")).toBeVisible();
  const vote = poll.getByRole("button", { name: "Vote", exact: true });
  let finish: () => void = () => undefined;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  let calls = 0;
  await page.route(origin + "/action/vote", async route => {
    calls++;
    expect(route.request().postDataJSON()).toEqual({ selected: [0, 2] });
    await pending;
    await route.fulfill({ json: { selected: [0, 2] } });
  });
  await vote.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(vote).toBeDisabled();
  finish();
  await expect(poll.getByRole("button", { name: "Vote", exact: true })).toHaveCount(0);
  await expect(poll.getByRole("status")).toHaveText("Vote submitted.");
  expect(calls).toBe(1);
});

test("single, closed and zero-result polls respect the server state", async ({ page }) => {
  await open(page);
  const poll = page.getByRole("region", { name: "Poll", exact: true });
  await page.getByRole("button", { name: "Single fixture" }).click();
  await poll.getByRole("radio", { name: "Center" }).check();
  await poll.getByRole("radio", { name: "Right" }).check();
  await expect(poll.getByRole("radio", { name: "Center" })).not.toBeChecked();
  await page.route(origin + "/action/vote", route => {
    expect(route.request().postDataJSON()).toEqual({ selected: [2] });
    return route.fulfill({ status: 409, json: { error: "POLL_CLOSED" } });
  });
  await poll.getByRole("button", { name: "Vote", exact: true }).click();
  await expect(poll.getByRole("alert")).toHaveText("Poll closed");
  await expect(poll.getByRole("radio")).toHaveCount(0);
  await page.getByRole("button", { name: "Closed fixture" }).click();
  await expect(poll.getByText("Poll closed", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Zero fixture" }).click();
  await expect(poll.getByText("Participants 0")).toBeVisible();
  await expect(poll.getByText("0 · 0%", { exact: true })).toHaveCount(3);
  await page.getByRole("button", { name: "Guest fixture" }).click();
  await expect(poll.getByRole("checkbox")).toHaveCount(0);
  await expect(poll.getByText("Vote submitted.", { exact: true })).toHaveCount(0);
});

test("ratings keep battle statistics separate and scope votes to brawler or gear", async ({ page }) => {
  await open(page);
  const rating = page.getByRole("region", { name: "Community ratings", exact: true }).first();
  const battle = rating.getByRole("region", { name: "Battle statistics" });
  const users = rating.getByRole("region", { name: "Community ratings" });
  await expect(battle.getByText("Sample size 200")).toBeVisible();
  await expect(battle.getByText("Tier B")).toBeVisible();
  await expect(users.getByText("Average rating 4.2")).toBeVisible();
  await expect(users.getByText("Tier A")).toBeVisible();
  await rating.getByRole("radio", { name: "5", exact: true }).check();
  await rating.getByRole("radio", { name: "Strong", exact: true }).check();
  const calls: unknown[] = [];
  await page.route(origin + "/action/rating", route => {
    calls.push(route.request().postDataJSON());
    return route.fulfill({ json: { saved: true } });
  });
  const save = rating.getByRole("button", { name: getCommunityGuestMessages("en").save });
  await save.click();
  await expect(rating.getByText("Saved.", { exact: true })).toBeVisible();
  await rating.getByRole("combobox", { name: "Gear", exact: true }).selectOption("62000000");
  await expect(users.getByText("Not enough ratings", { exact: false })).toBeVisible();
  await expect(users.getByText(/Tier|Average rating/)).toHaveCount(0);
  await expect(rating.getByRole("group", { name: "Balance" })).toHaveCount(0);
  await rating.getByRole("radio", { name: "4", exact: true }).check();
  await save.click();
  await expect(rating.getByText("Saved.", { exact: true })).toBeVisible();
  expect(calls).toEqual([
    { scope: recent, rating: { brawlerId: 16000000, gearId: 0, stars: 5, balance: 1 } },
    { scope: recent, rating: { brawlerId: 16000000, gearId: 62000000, stars: 4 } },
  ]);
  await page.getByRole("button", { name: "Past scope" }).click();
  await expect(save).toHaveCount(0);
  await expect(rating.getByText("Past season or patch")).toBeVisible();
});

test("tier editing preserves ordering and only copies an approved current link", async ({ page }) => {
  await open(page, "en", 360, "dark");
  const mine = page.getByRole("region", { name: "My tier list" });
  const published = page.getByRole("region", { name: "Shared tier list" });
  const share = mine.getByRole("checkbox", { name: "Enable link sharing" });
  const copy = mine.getByRole("button", { name: "Copy link" });
  await expect(share).not.toBeChecked();
  await expect(copy).toHaveCount(0);
  await expect(published.getByRole("button")).toHaveCount(0);
  await mine.getByRole("combobox", { name: "Choose a brawler" }).selectOption("16000001");
  await mine.getByRole("button", { name: "Add", exact: true }).click();
  await mine.getByRole("button", { name: "Move up · Colt" }).click();
  const row = mine.getByRole("list", { name: "Tier S", exact: true });
  await expect(row.getByRole("listitem").first()).toContainText("Colt");
  await mine.getByRole("combobox", { name: "Move to tier · Shelly" }).selectOption("A");
  await expect(mine.getByRole("combobox", { name: "Move to tier · Shelly" })).toBeFocused();
  await share.check();
  let calls = 0;
  await page.route(origin + "/action/tier", route => {
    calls++;
    const payload = route.request().postDataJSON();
    if (calls === 1) {
      expect(payload).toEqual({ scope: recent, revision: 1, shared: true,
        rows: { S: [16000001], A: [16000000], B: [], C: [], D: [] } });
      return route.fulfill({ json: { scope: recent, revision: 2, rows: payload.rows, shareId: id(92) } });
    }
    expect(payload.revision).toBe(2);
    return route.fulfill({ status: 409, json: { error: "REVISION_CONFLICT" } });
  });
  const save = mine.getByRole("button", { name: "Save changes", exact: true });
  await save.click();
  await expect(mine.getByRole("status")).toHaveText("Saved.");
  await expect(copy).toHaveCount(0);
  await page.getByRole("button", { name: "Supply new link" }).click();
  await page.route(origin + "/action/copy", route => {
    expect(route.request().postDataJSON()).toEqual({ href: "/shared/" + id(92) });
    return route.fulfill({ json: { copied: true } });
  });
  await copy.click();
  await expect(mine.getByRole("status")).toHaveText("Link copied.");
  await mine.getByRole("button", { name: "Remove · Colt" }).click();
  await save.click();
  await expect(mine.getByRole("alert")).toContainText("This information has changed");
  await expect(mine.getByRole("combobox", { name: "Move to tier · Colt" })).toHaveCount(0);
  await expect(save).toBeDisabled();
  await expect(copy).toHaveCount(0);
});

test("past lists only revoke and stale account responses cannot mark the next account", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Past scope" }).click();
  const mine = page.getByRole("region", { name: "My tier list" });
  await expect(mine.getByRole("checkbox")).toHaveCount(0);
  await expect(mine.getByRole("combobox")).toHaveCount(0);
  await page.route(origin + "/action/tier", route => {
    const payload = route.request().postDataJSON();
    expect(payload.scope).toEqual(past);
    expect(payload.shared).toBe(false);
    return route.fulfill({ json: { scope: past, revision: 2, rows: payload.rows, shareId: null } });
  });
  await mine.getByRole("button", { name: "End sharing" }).click();
  await expect(mine.getByRole("button", { name: "End sharing" })).toHaveCount(0);
  let release: () => void = () => undefined;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(origin + "/action/vote", async route => {
    await pending;
    await route.fulfill({ json: { selected: [0] } });
  });
  const poll = page.getByRole("region", { name: "Poll", exact: true });
  await poll.getByRole("checkbox", { name: "Center" }).check();
  await poll.getByRole("button", { name: "Vote", exact: true }).click();
  await page.getByRole("button", { name: "Switch account" }).click();
  await expect(poll.getByRole("checkbox")).toHaveCount(0);
  await expect(mine.getByText("Shelly")).toHaveCount(0);
  await page.getByRole("button", { name: "Load account" }).click();
  release();
  await expect(page.locator("html")).toHaveAttribute("data-fixture-response", "vote");
  await expect(poll.getByRole("checkbox", { name: "Center" })).not.toBeChecked();
  await expect(poll.getByText("Vote submitted.", { exact: true })).toHaveCount(0);
});

test("localized participation UI fits 10 languages and three viewports in both themes", async ({ page }) => {
  test.setTimeout(45_000);
  for (const locale of locales) {
    const copy = getParticipationMessages(locale);
    for (const theme of ["light", "dark"]) {
      await open(page, locale, 360, theme);
      await expect(page.getByRole("heading", { name: copy.poll, exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: copy.rating, exact: true }).first()).toBeVisible();
      await expect(page.getByRole("heading", { name: copy.personal, exact: true })).toBeVisible();
      await page.getByRole("checkbox", { name: copy.addPoll, exact: true }).check();
      await page.getByRole("checkbox", { name: copy.imageChoices, exact: true }).check();
      for (const width of [360, 390, 1280]) {
        await page.setViewportSize({ width, height: 850 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), locale + " " + theme + " " + width).toBe(true);
      }
    }
  }
});
