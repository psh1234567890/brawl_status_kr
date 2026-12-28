import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext } from "@playwright/test";
import { getCommunityEngagementMessages } from "../src/i18n/communityEngagementMessages";
import { getCommunityGuestMessages } from "../src/i18n/communityGuestMessages";
import { getCommunityImageMessages } from "../src/i18n/communityImageMessages";
import { getCommunityListingMessages } from "../src/i18n/communityListingMessages";
import { getCommunityMessages } from "../src/i18n/communityMessages";
import { getParticipationMessages } from "../src/i18n/communityParticipationMessages";
import { getCommunityShareMessages } from "../src/i18n/communityShareMessages";
import type { CommunityEntry } from "../src/utils/community";
import type { PollResult } from "../src/utils/communityParticipation";
import { mockCommunityRegression } from "./fixtures/community-regression";
import { pixel } from "./fixtures/pixel";

const locale = "ko";
const board = getCommunityMessages(locale);
const listing = getCommunityListingMessages(locale);
const guest = getCommunityGuestMessages(locale);
const engagement = getCommunityEngagementMessages(locale);
const share = getCommunityShareMessages(locale);
const photo = getCommunityImageMessages(locale);
const poll = getParticipationMessages(locale);
const stamp = "2026-12-28T06:00:00Z";
const uuid = (n: number) => "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
const memberId = uuid(21);
const draftImage = uuid(22);
const newComment = uuid(23);

type Detail = {
  post: CommunityEntry;
  comments: CommunityEntry[];
  hasMoreComments: boolean;
  engagement?: { recommendationCount: number; viewer: object };
  poll?: PollResult;
};
type Stage = { stage: number; accountOverlay: Record<string, boolean>; owner: Detail; guest: Detail; shared?: Detail; voted?: Detail };

const sample: CommunityEntry = {
  id: uuid(10), postId: uuid(10), title: "맵 공략", body: "왼쪽 통로에서 시작해요.", alias: "Loop-DEMO",
  status: "published", locale, authorType: "member", category: "guide", pinned: false, createdAt: stamp,
  images: [{ id: uuid(11), width: 96, height: 96 }], evidenceUrls: [], revision: 0,
  kind: null, replyTo: null, moderationNote: "", commentCount: 0, filtered: false, isOwner: true,
};
const root = { ...sample, id: uuid(12), title: "", body: "첫 댓글", images: [], kind: "opinion" as const };
const response = (post: CommunityEntry, comments: CommunityEntry[] = []): Detail => ({ post, comments, hasMoreComments: false });

function syntheticStage(stage: number): Stage {
  const accountOverlay = {
    ...(stage >= 1 && { communityEngagementEnabled: true, communityCatalogEnabled: true }),
    ...(stage >= 2 && { communityMembersEnabled: true, communitySharingEnabled: true }),
    ...(stage >= 3 && { communityParticipationEnabled: true, communityGrowthEnabled: true }),
  };
  const owner = response(sample, stage >= 1 ? [root, { ...root, id: uuid(13), body: "같은 길로 가요", replyTo: root.id }] : []);
  const publicDetail = response({ ...sample, isOwner: false }, owner.comments.map(comment => ({ ...comment, isOwner: false })));
  if (stage >= 1) {
    owner.engagement = { recommendationCount: 0, viewer: { state: "member", isOwner: true, recommended: false, bookmarked: true } };
    publicDetail.engagement = { recommendationCount: 0, viewer: { state: "guest" } };
  }
  const shared = response({ ...publicDetail.post, title: "공유 카드", id: uuid(14), postId: uuid(14), images: [],
    gameCard: { kind: "profile", trophies: 0, capturedAt: stamp }, gameCardLabels: {} });
  const voted = { ...owner, post: { ...sample, title: "어느 길로 갈까요", id: uuid(15), postId: uuid(15) },
    poll: { options: [{ label: "왼쪽" }, { label: "오른쪽" }], maxChoices: 1, endsAt: stamp, closed: false, participants: 1, counts: [1, 0], selected: [0] } };
  return { stage, accountOverlay, owner, guest: publicDetail, ...(stage >= 2 ? { shared } : {}), ...(stage >= 3 ? { voted } : {}) };
}

const fixtureFile = process.env.K16_A23_FIXTURE;
const staged: Stage[] = fixtureFile
  ? JSON.parse(readFileSync(fixtureFile, "utf8").replace(/^\uFEFF/, ""))
  : [0, 1, 2, 3].map(syntheticStage);

async function mock(context: BrowserContext, baseURL: string, stage: number, member = false, guestWriting = false) {
  await mockCommunityRegression(context, baseURL, locale);
  const current = structuredClone(staged[stage]);
  expect(current.stage).toBe(stage);
  const detail = member ? current.owner : current.guest;
  const base = "/api/community/posts/" + detail.post.id;
  const sent = { bookmarked: true, replyTo: "", removed: false, withdrawn: false, report: "", cardUnavailable: false };
  const origin = new URL(baseURL).origin;
  await context.route(url => url.origin === origin && url.pathname.startsWith("/api/"), async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    const method = request.method();
    const json = (data: unknown, status = 200) => route.fulfill({ json: data, status });
    if (pathname === "/api/account") {
      const account = { id: memberId, onboardingComplete: true, nickname: "테스트 회원",
        onboardingCompletedAt: stamp, profileRevision: 1, policyReady: true };
      return json({ ...(member ? { state: "account", account } : { state: "guest" }), syncEnabled: false,
        ...current.accountOverlay, ...(guestWriting ? { communityGuestEnabled: true } : {}) });
    }
    if (pathname === "/api/community/posts" && method === "GET") return json({ posts: [detail.post], hasMore: false });
    if (pathname === base && method === "GET") return json(detail);
    if (pathname === base && method === "DELETE" && member) {
      expect(request.postDataJSON()).toEqual({ expectedUserId: memberId });
      sent.withdrawn = true;
      detail.post.status = "withdrawn";
      return json({ id: detail.post.id });
    }
    if (pathname === base + "/actions" && method === "PUT" && current.accountOverlay.communityEngagementEnabled) {
      const payload = request.postDataJSON();
      expect(payload.expectedUserId).toBe(memberId);
      sent.bookmarked = payload.bookmarked;
      return json({ bookmarked: sent.bookmarked });
    }
    if (pathname === base + "/comments" && method === "POST" && member) {
      const payload = request.postDataJSON();
      expect(payload.expectedUserId).toBe(memberId);
      sent.replyTo = payload.replyTo;
      detail.comments.push({ ...root, id: newComment, postId: detail.post.id, body: payload.body, replyTo: payload.replyTo });
      return json({ id: newComment });
    }
    if (pathname === "/api/community/images" && method === "POST" && member) {
      expect(request.headers()["x-expected-user-id"]).toBe(memberId);
      expect(request.headers()["content-type"]).toBe("image/webp");
      return json({ id: draftImage, width: 1, height: 1 });
    }
    if (pathname === "/api/community/images/" + draftImage && method === "DELETE" && member) {
      expect(request.postDataJSON()).toEqual({ expectedUserId: memberId });
      sent.removed = true;
      return json({ id: draftImage });
    }
    if (pathname === "/api/community/report" && method === "POST" && guestWriting) {
      const payload = request.postDataJSON();
      expect(payload).toMatchObject({ id: detail.post.id, kind: "post" });
      sent.report = payload.reason;
      return json({ status: "received" });
    }
    if (current.shared && pathname === "/api/community/posts/" + current.shared.post.id) {
      return sent.cardUnavailable ? json({ error: "NOT_FOUND" }, 404) : json(current.shared);
    }
    if (current.shared && pathname === "/api/community/posts/" + current.shared.post.id + "/card") {
      sent.cardUnavailable = true;
      return json({ error: "NOT_FOUND" }, 404);
    }
    if (current.voted && pathname === "/api/community/posts/" + current.voted.post.id) return json(current.voted);
    if (pathname.startsWith("/api/community/images/")) return route.fulfill({ contentType: "image/png", body: pixel });
    return route.fallback();
  });
  return { current, detail, sent, path: "/community/" + detail.post.id };
}

test.use({ viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true });

test("stage zero hides popularity while preserving public reading and the published photo", async ({ page, context, baseURL }) => {
  const { detail, path } = await mock(context, baseURL!, 0);
  await page.goto("/community");
  const link = page.getByRole("link", { name: detail.post.title, exact: true });
  await expect(link).toBeVisible();
  await expect(page.getByRole("button", { name: listing.popular, exact: true })).toHaveCount(0);
  await expect(page.locator('option[value="recommended"]')).toHaveCount(0);
  await page.getByRole("button", { name: new RegExp(listing.zoom) }).tap();
  const image = page.getByRole("dialog");
  await expect(image.locator("img")).toBeVisible();
  await image.getByRole("button", { name: listing.close }).tap();
  await link.tap();
  await expect(page).toHaveURL(new RegExp(path + "$"));
  await expect(page.getByText(detail.post.body)).toBeVisible();
  await expect(page.getByRole("button", { name: guest.report, exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: engagement.bookmark, exact: true })).toHaveCount(0);
});

test("stage one keeps bookmark and root reply functional while report stays hidden", async ({ page, context, baseURL }) => {
  const { detail, sent, path } = await mock(context, baseURL!, 1, true);
  const parent = detail.comments.find(item => !item.replyTo)!;
  await page.goto(path);
  const bookmark = page.getByRole("button", { name: new RegExp(engagement.bookmark) });
  await expect(bookmark).toHaveAttribute("aria-pressed", "true");
  await bookmark.tap();
  await expect(bookmark).toHaveAttribute("aria-pressed", "false");
  expect(sent.bookmarked).toBe(false);
  await expect(page.getByRole("button", { name: guest.report, exact: true })).toHaveCount(0);
  const reply = page.getByRole("button", { name: guest.reply, exact: true });
  await expect(reply).toHaveCount(1);
  await reply.tap();
  await expect(reply).toHaveAttribute("aria-expanded", "true");
  const form = page.locator("form").filter({ has: page.locator('textarea[name="body"]') }).first();
  const note = "320px 답글 동작 확인";
  await form.locator('textarea[name="body"]').fill(note);
  await form.getByRole("button", { name: board.submitComment, exact: true }).tap();
  await expect(page.getByText(note, { exact: true })).toBeVisible();
  expect(sent.replyTo).toBe(parent.id);
});

test("a member can remove a draft photo and withdraw their own post", async ({ page, context, baseURL }) => {
  const { sent, path } = await mock(context, baseURL!, 0, true);
  await page.goto("/community/new");
  const form = page.locator("form").filter({ has: page.locator('textarea[name="body"]') });
  await form.locator('input[type="file"]').setInputFiles({ name: "synthetic.png", mimeType: "image/png", buffer: pixel });
  const remove = form.getByRole("button", { name: photo.remove + " 1" });
  await expect(remove).toBeVisible();
  await remove.tap();
  await expect(remove).toHaveCount(0);
  await expect.poll(() => sent.removed).toBe(true);
  await page.goto(path);
  const withdraw = page.getByRole("button", { name: board.withdraw, exact: true });
  await expect(withdraw).toBeVisible();
  await withdraw.tap();
  await expect.poll(() => sent.withdrawn).toBe(true);
  await expect(withdraw).toHaveCount(0);
});

test("report runs only with the separate synthetic guest setting", async ({ page, context, baseURL }) => {
  const { sent, path } = await mock(context, baseURL!, 1, false, true);
  await page.goto(path);
  const report = page.locator("main > section, main").getByRole("button", { name: guest.report, exact: true }).first();
  await report.tap();
  const dialog = page.getByRole("dialog", { name: guest.report, exact: true });
  await expect(dialog).toBeVisible();
  await dialog.locator('select[name="reason"]').selectOption("spam");
  await dialog.locator('button[type="submit"]').tap();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(guest.received, { exact: true })).toBeVisible();
  expect(sent.report).toBe("spam");
});

test("stage two displays a share preview and hides the stale card after export returns 404", async ({ page, context, baseURL }) => {
  const { current, sent } = await mock(context, baseURL!, 2);
  await page.goto("/community/" + current.shared!.post.id);
  await expect(page.getByRole("heading", { name: share.preview, exact: true })).toBeVisible();
  const copyLink = page.getByRole("button", { name: share.copy, exact: true });
  await copyLink.tap();
  await expect.poll(() => sent.cardUnavailable).toBe(true);
  await expect(copyLink).toHaveCount(0);
});

test("stage three loads the poll with the published server result", async ({ page, context, baseURL }) => {
  const { current } = await mock(context, baseURL!, 3, true);
  await page.goto("/community/" + current.voted!.post.id);
  const result = page.getByRole("region", { name: poll.poll, exact: true });
  await expect(result.getByText(poll.participants + " 1", { exact: true })).toBeVisible();
  await expect(result.getByText(poll.voted, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
