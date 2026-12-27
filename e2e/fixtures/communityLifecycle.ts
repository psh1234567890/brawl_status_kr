import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { getCommunityMessages } from "../../src/i18n/communityMessages";

type Flow = {
  api: APIRequestContext;
  reader: Page;
  board: Page;
  id: string;
  title: string;
  member: string;
  headers: { Origin: string };
  listings: string[];
};

// Exercise the same guest question and member reply across each enabled feature.
export async function verifyLifecycle({ api, reader, board, id, title, member, headers, listings }: Flow) {
  const guest = reader.request;
  const detail = "/api/community/posts/" + id;
  const href = "/en/community/" + id;
  const actions = detail + "/actions";
  const engagement = process.env.COMMUNITY_ENGAGEMENT_ENABLED === "1";
  const members = process.env.COMMUNITY_MEMBERS_ENABLED === "1";
  const indexing = process.env.COMMUNITY_PUBLIC_INDEXING === "1";
  const moderate = (revision: number, status: "published" | "hidden") =>
    api.patch("/api/admin/community", { headers, data: {
      expectedUserId: member, kind: "post", id, revision, status, note: "Synthetic visibility check",
    } });
  const setAction = (data: object) => api.put(actions, { headers, data: { expectedUserId: member, ...data } });

  async function read(url: string, signedIn = false, status = 200) {
    const response = signedIn
      ? await api.get(url, { headers: { "X-Expected-User-Id": member } })
      : await guest.get(url);
    expect(response.status(), url).toBe(status);
    expect(response.headers()["cache-control"], url).toContain("no-store");
    return response.json();
  }

  async function checkIndex(visible: boolean) {
    const html = await guest.get(href, { headers: { "user-agent": "Twitterbot/1.0" } });
    expect(html.status()).toBe(200);
    const source = await html.text();
    const sitemap = await guest.get("/community/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    expect((await sitemap.text()).includes(href)).toBe(visible);
    expect(source.includes(title)).toBe(visible);
    expect(source).toContain('name="robots" content="' + (visible ? "index," : "noindex"));
    expect(source).not.toContain("Try lane control");
  }

  async function checkLists(visible: boolean) {
    const paths = [...listings,
      "/api/community/posts?locale=en",
      "/api/community/posts?locale=en&summary=1&category=question&query=" + encodeURIComponent(title),
    ];
    if (engagement) paths.push("/api/community/posts?locale=en&category=popular&summary=1",
      ...["day", "week", "month"].map(period => "/api/community/popular?locale=en&period=" + period));
    for (const path of paths) {
      const { posts } = await read(path);
      expect(posts.some((post: { id: string }) => post.id === id), path).toBe(visible);
    }
    if (engagement) {
      const saved = await read("/api/community/bookmarks?locale=en", true);
      expect(saved.posts).toMatchObject(visible ? [{ id }] : []);
    }
    if (members) {
      const activity = (tab: string) => read("/api/community/me?locale=en&tab=" + tab, true);
      expect((await activity("comments")).items).toMatchObject(visible ? [{ postId: id }] : []);
      if (engagement) expect((await activity("bookmarks")).items).toMatchObject(visible ? [{ id }] : []);
    }
  }

  expect(await read(detail)).toMatchObject({
    post: { id, title, category: "question", authorType: "guest" },
    comments: [{ authorType: "member", body: "Try lane control" }],
  });
  if (engagement) {
    expect((await setAction({ recommended: true })).status()).toBe(200);
    expect((await setAction({ bookmarked: true })).status()).toBe(200);
  }
  if (indexing) await checkIndex(false);
  expect((await moderate(0, "published")).status()).toBe(200);
  if (indexing) await checkIndex(true);
  await checkLists(true);

  await board.goto("/en/community");
  const question = board.getByText(title, { exact: true });
  await expect(question).toBeVisible();
  const activity = board.getByRole("region", { name: "My activity" });
  if (members) {
    await board.getByRole("button", { name: "My activity" }).click();
    await activity.getByRole("tab", { name: "My comments" }).click();
    await expect(activity.getByText("Try lane control", { exact: true })).toBeVisible();
  }
  await reader.goto(href);
  await expect(reader.getByText("Try lane control", { exact: true })).toBeVisible();
  expect((await moderate(1, "hidden")).status()).toBe(200);
  expect((await moderate(1, "published")).status()).toBe(409);
  await checkLists(false);
  if (indexing) await checkIndex(false);
  for (const signedIn of [false, true]) {
    expect(await read(detail, signedIn, 404)).toMatchObject({ error: "NOT_FOUND" });
    if (engagement) await read(actions, signedIn, 404);
  }
  if (engagement) expect((await setAction({ recommended: false })).status()).toBe(404);

  // Simulate a persisted browser history restore, even on runners without BFCache.
  const restore = (page: Page) => page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  const refreshed = board.waitForResponse(r => r.url().includes("/api/community/posts?"));
  await restore(board);
  expect((await refreshed).status()).toBe(200);
  await expect(question).toHaveCount(0);
  if (members) {
    await expect(activity.getByText("Nothing here yet.", { exact: true })).toBeVisible();
    await expect(activity.getByText("Try lane control", { exact: true })).toHaveCount(0);
  }

  // Pause the recheck so even a transient reuse of the SSR preview fails.
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await reader.route("**" + detail + "?*", async route => { await pending; await route.continue(); });
  try {
    const request = reader.waitForRequest(r => new URL(r.url()).pathname === detail, { timeout: 5000 });
    await restore(reader);
    await request;
    await expect(reader.getByRole("heading", { name: title })).toHaveCount(0);
    await expect(reader.getByText("Try lane control", { exact: true })).toHaveCount(0);
  } finally { release(); }
  await expect(reader.getByRole("heading", { name: title })).toHaveCount(0);
  await expect(reader.getByText("Try lane control", { exact: true })).toHaveCount(0);
  const unavailable = getCommunityMessages("en").unavailable;
  await expect(reader.getByRole("alert").filter({ hasText: unavailable })).toBeVisible();
}
