import type { BrowserContext } from "@playwright/test";
import { emptyProductCounts } from "../../src/utils/productFunnel";
import type { Locale } from "../../src/i18n/config";
import { pixel } from "./pixel";

export const postId = "11111111-1111-4111-8111-000000000001";
export const photoId = "11111111-1111-4111-8111-000000000002";
export const memberIds = ["11111111-1111-4111-8111-000000000003", "11111111-1111-4111-8111-000000000004"];
export const playerTag = "PPPP999";
export const playerName = "WWWWWWWWWWWWWWW";
export const title = "Fixture Map Strategy ".repeat(6).trim();
const timestamp = "2026-12-26T05:00:00.000Z";

const player = {
  tag: "#" + playerTag, name: playerName, trophies: 12345, highestTrophies: 13000, expLevel: 50,
  "3vs3Victories": 100, soloVictories: 20, duoVictories: 30, icon: { id: 28000000 },
  brawlers: [{ id: 16000000, name: "SHELLY", power: 11, trophies: 1250, highestTrophies: 1300, gadgets: [], starPowers: [], gears: [] }],
};

const flags = { communityGuestEnabled: true, communityEngagementEnabled: true, communityCatalogEnabled: true,
  communitySharingEnabled: true, communityMembersEnabled: true };
const post = {
  id: postId, postId, title, body: "Synthetic guide content for the regression test.", alias: "ㅇㅇ #a1b2c3d4",
  authorType: "guest", category: "guide", pinned: false, status: "published", createdAt: timestamp,
  commentCount: 0, filtered: false, evidenceUrls: [], images: [], isOwner: false, kind: null,
  revision: 0, moderationNote: "", recommendationCount: 8,
};

export async function mockCommunityRegression(context: BrowserContext, baseURL: string, locale: Locale) {
  const origin = new URL(baseURL).origin;
  const view = { member: -1, list: "ready" as "ready" | "empty" | "error", photo: false, hidden: false };
  await context.addCookies([{ name: "brawl-locale", value: locale, url: baseURL }]);
  await context.route(url => url.origin !== origin, route => route.request().resourceType() === "image"
    ? route.fulfill({ contentType: "image/png", body: pixel })
    : route.abort());
  await context.route(url => url.origin === origin && url.pathname.startsWith("/api/"), route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const entry = { ...post, locale, images: view.photo ? [{ id: photoId, width: 640, height: 480 }] : [] };
    const memberId = memberIds[view.member];
    const isMember = !!memberId;
    const json = (data: unknown, status = 200) => route.fulfill({ status, json: data });
    if (path === "/api/account") return json(isMember ? {
      ...flags, state: "account", syncEnabled: false, account: { id: memberId, nickname: "Synthetic account " + view.member,
        defaultPlayerTag: playerTag, profileRevision: 1, onboardingComplete: true,
        onboardingCompletedAt: timestamp, policyReady: true },
    } : { ...flags, state: "guest" });
    if (path === "/api/account/dashboard") return json({
      defaultPlayerTag: playerTag, rankings: [],
      player: { tag: playerTag, name: playerName, trophies: 12345, highestTrophies: 13000, victories3v3: 100, brawlerCount: 1 },
    });
    if (path === "/api/account/minigame-bests") return json({ records: [] });
    if (path === "/api/player") return json(player);
    if (path === "/api/player/summary") return json({ stats: { totalGames: 0, brawlers: [] } });
    if (path === "/api/player/matches") return json({
      storageStatus: "saved",
      items: [{ battleTime: "20261226T050000.000Z", event: { mode: "gemGrab", map: "Hard Rock Mine" },
        battle: { result: "victory", type: "normal", duration: 100, trophyChange: 8,
          teams: [[{ tag: player.tag, name: playerName, brawler: player.brawlers[0] }], [
            { tag: "#QQQQ999", name: "Fixture Opponent", brawler: { id: 16000001, name: "COLT", power: 9, trophies: 500 } },
          ]] } }],
    });
    if (path === "/api/events") return json({ active: [], upcoming: [], fetchedAt: new Date().toISOString() });
    if (path === "/api/community/popular") return json({ locale, period: url.searchParams.get("period"), posts: view.hidden ? [] : [entry] });
    if (path === "/api/community/posts") {
      if (view.list === "error") return json({ error: "COMMUNITY_UNAVAILABLE" }, 503);
      return json({ posts: view.hidden || view.list === "empty" ? [] : [entry], hasMore: false });
    }
    if (path === "/api/community/posts/" + postId) {
      if (view.hidden) return json({ error: "NOT_FOUND" }, 404);
      return json({ post: entry, comments: [], hasMoreComments: false,
        engagement: { recommendationCount: 8, viewer: isMember
          ? { state: "member", isOwner: false, recommended: false, bookmarked: false } : { state: "guest" } } });
    }
    if (path === "/api/community/images/" + photoId) return json({ error: "NOT_FOUND" }, 404);
    if (path === "/api/community/catalog") {
      const target = url.searchParams.has("brawlerId")
        ? { kind: "brawler", brawlerId: Number(url.searchParams.get("brawlerId")) }
        : { kind: "map", mapId: Number(url.searchParams.get("mapId")), modeId: url.searchParams.get("modeId") };
      return json({ locale, target, tab: url.searchParams.get("tab"), posts: view.hidden ? [] : [{ ...entry, patchState: "previous" }], hasMore: false });
    }
    if (path === "/api/community/catalog/brawlers") return json({ choices: [{ id: 16000000, name: "Shelly" }] });
    if (path === "/api/community/me" && isMember) {
      return json(url.searchParams.get("tab") === "profile" || !url.searchParams.has("tab") ? {
        revision: 1, draft: { nickname: "Fixture member " + view.member, avatarId: null, favoriteBrawlerId: null,
          bio: "Private draft " + view.member, playerTag: "" },
        visibility: { bio: false, avatar: false, favoriteBrawler: false, playerTag: false },
      } : { items: [], unreadCount: 0, preferences: { reply: true, notice: false }, hasMore: false });
    }
    if (path === "/api/admin/usage") {
      const total = { visits: 10, searches: 8, successfulSearches: 7, gameEnds: 1 };
      const counts = { ...emptyProductCounts(), sessions: 10, active: 8, searches: 4, followups: 1, meta: 1, save: 1 };
      return json({ automatedToday: 17, automatedLast7Days: 48, automatedAllTime: 60, automationFirstSeen: timestamp,
        today: total, last7Days: total, allTime: total, daily: [], byGame: {}, byGameToday: {}, byGameAllTime: {},
        recentHours: [], recentSearchTags: [], trackingStartedAt: timestamp, sampledAt: timestamp,
        productFunnel: { today: counts, last7Days: counts, allTime: counts, trackingStartedAt: timestamp } });
    }
    if (path.startsWith("/api/usage/") || path === "/api/player/skins") return route.fulfill({ status: 204 });
    return json({ error: "NOT_FOUND" }, 404);
  });
  return view;
}
