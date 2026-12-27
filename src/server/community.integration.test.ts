import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const database = vi.hoisted(() => ({ pool: null as unknown as pg.Pool }));
vi.mock("../db", () => ({ db: { get $client() { return database.pool; } } }));
vi.mock("./communityImageStore", () => ({
  putCommunityImageObject: vi.fn().mockResolvedValue(undefined),
  getCommunityImageObject: vi.fn(async () => new ReadableStream({ start(c) { c.enqueue(new Uint8Array([1])); c.close(); } })),
  deleteCommunityImageObject: vi.fn().mockResolvedValue(undefined),
}));
import { createCommunityComment, createCommunityPost, listCommunityPosts, moderateCommunityContent, readCommunityPost, readCommunityQueue, withdrawCommunityContent } from "./community";
import { popularPosts, bookmarkedPosts } from "./community";
import { vote } from "./communityPoll";
import { pinPost, readPostActions, setPostAction } from "./communityActions";
import { cleanupCommunityImages } from "./accountMaintenance";
import { readCommunityImage, removeCommunityImage, saveCommunityImage } from "./communityImages";
import { deleteCommunityImageObject } from "./communityImageStore";

const configuredUrl = process.env.COMMUNITY_TEST_DATABASE_URL;
describe("community PostgreSQL visibility and deletion", () => {
  (configuredUrl ? it : it.skip)("publishes immediately, preserves moderation privacy and cascades account deletion", async () => {
    const base = new URL(configuredUrl!);
    if (!["localhost", "127.0.0.1", "[::1]"].includes(base.hostname) || !base.pathname.endsWith("_test")) throw new Error("Community integration requires an isolated loopback test database.");
    const suffix = randomUUID().replace(/-/g, "");
    const name = `community_${suffix}_test`;
    const reader = `community_reader_${suffix}`;
    const admin = new pg.Client({ connectionString: base.toString() });
    const target = new URL(base); target.pathname = "/" + name;
    let created = false;
    let roleCreated = false;
    const closedClients: Promise<void>[] = [];
    try {
      await admin.connect();
      await admin.query(`CREATE DATABASE "${name}"`); created = true;
      const env: NodeJS.ProcessEnv = { ...process.env, ACCOUNT_MIGRATION_DATABASE_URL: target.toString() };
      delete env.VERCEL; delete env.VERCEL_ENV;
      const migration = spawnSync(process.execPath, ["scripts/migrate-accounts.mjs"], { env, encoding: "utf8", windowsHide: true, timeout: 60_000 });
      if (migration.status !== 0) throw new Error("Disposable community migration failed: " + migration.stderr);
      database.pool = new pg.Pool({ connectionString: target.toString(), max: 2 });
      database.pool.on("connect", client => {
        closedClients.push(new Promise<void>(resolve => client.once("end", resolve)));
      });
      const [owner, respondent, moderator] = [randomUUID(), randomUUID(), randomUUID()];
      for (const id of [owner, respondent, moderator]) await database.pool.query("INSERT INTO public.auth_users (id, name, email) VALUES ($1, 'Private test nickname', $2)", [id, id + "@example.invalid"]);

      const photo = await saveCommunityImage(owner, { bytes: Buffer.from([1]), width: 10, height: 10 });
      await expect(readCommunityImage(photo.id)).rejects.toMatchObject({ status: 404 });
      await expect(readCommunityImage(photo.id, respondent)).rejects.toMatchObject({ status: 404 });
      expect((await readCommunityImage(photo.id, owner)).byte_size).toBe(1);
      vi.stubEnv("COMMUNITY_SHARING_ENABLED", "1");
      const input = { gameCard: { kind: "profile", trophies: 0 }, title: "Synthetic match report", body: "A synthetic test context with fuck in the raw submission.", locale: "en" as const, evidenceUrls: [], imageIds: [photo.id] };
      await expect(createCommunityPost(respondent, input)).rejects.toMatchObject({ code: "IMAGE_EXPIRED" });
      expect((await database.pool.query("SELECT count(*)::int AS n FROM public.community_posts")).rows[0].n).toBe(0);
      vi.stubEnv("COMMUNITY_PARTICIPATION_ENABLED","1");
      const post = await createCommunityPost(owner, { ...input, poll: {
        options:[{label:"Left"},{label:"Right"}],maxChoices:1,endsAt:new Date(Date.now()+60000).toISOString(),
      } });
      await vote(respondent, post.id, [0]);
      expect((await readCommunityPost(post.id, owner)).poll).toMatchObject({participants:1,counts:[1,0],selected:[]});
      expect((await readCommunityQueue("published",1)).posts[0].rawBody).toContain("2. Right");
      vi.stubEnv("COMMUNITY_MEMBERS_ENABLED","1");
      await database.pool.query("INSERT INTO community_blocks(user_id,blocked_id) VALUES ($1,$2)",[owner,respondent]);
      await expect(vote(respondent,post.id,[0])).rejects.toMatchObject({status:404});
      await database.pool.query("DELETE FROM community_blocks WHERE user_id=$1",[owner]);
      vi.stubEnv("COMMUNITY_MEMBERS_ENABLED","0");
      expect(post.status).toBe("published");
      const snapshot = (await readCommunityPost(post.id)).post;
      expect(snapshot.gameCard).toEqual({ kind: "profile", trophies: 0, capturedAt: snapshot.createdAt });
      expect((await listCommunityPosts("en",1)).posts[0]).not.toHaveProperty("gameCard");
      expect((await database.pool.query("SELECT game_card FROM community_posts WHERE id=$1",[post.id])).rows[0].game_card)
        .toEqual([1,0,null]);
      vi.stubEnv("COMMUNITY_SHARING_ENABLED","0");
      expect((await readCommunityPost(post.id)).post).not.toHaveProperty("gameCard");
      await expect(createCommunityPost(owner,input)).rejects.toMatchObject({ code: "FORBIDDEN" });
      vi.stubEnv("COMMUNITY_SHARING_ENABLED","1");
      expect((await listCommunityPosts("en", 1)).posts[0].id).toBe(post.id);
      expect((await readCommunityPost(post.id)).post.status).toBe("published");
      expect((await readCommunityImage(photo.id)).width).toBe(10);
      await expect(database.pool.query("UPDATE community_posts SET game_card=ARRAY[5,1,2] WHERE id=$1",[post.id]))
        .rejects.toMatchObject({ code:"23514" });
      // Older pending submissions keep their visibility and can still be reviewed.
      await database.pool.query("UPDATE public.community_posts SET status = 'pending' WHERE id = $1", [post.id]);
      await expect(createCommunityPost(owner, input)).rejects.toMatchObject({ code: "IMAGE_EXPIRED" });
      await expect(removeCommunityImage(photo.id, owner)).rejects.toMatchObject({ status: 404 });
      await expect(readCommunityImage(photo.id)).rejects.toMatchObject({ status: 404 });
      expect((await readCommunityImage(photo.id, moderator, true)).width).toBe(10);
      expect((await listCommunityPosts("en", 1)).posts).toEqual([]);
      await expect(readCommunityPost(post.id)).rejects.toMatchObject({ status: 404 });
      await expect(readCommunityPost(post.id, respondent)).rejects.toMatchObject({ status: 404 });
      await expect(vote(respondent,post.id,[0])).rejects.toMatchObject({status:404});
      expect((await readCommunityPost(post.id, owner)).poll).toBeUndefined();
      expect((await readCommunityPost(post.id, owner)).post).not.toHaveProperty("gameCard");
      expect((await readCommunityPost(post.id, owner)).post).toMatchObject({ status: "pending", isOwner: true });
      await moderateCommunityContent(moderator, "post", post.id, 0, "published", "Synthetic evidence reviewed");
      expect((await readCommunityPost(post.id, respondent)).poll?.selected).toEqual([0]);
      const published = (await readCommunityPost(post.id)).post;
      expect(published).toMatchObject({ status: "published", isOwner: false, filtered: true });
      expect(published.images).toEqual([photo]);
      expect((await readCommunityImage(photo.id)).width).toBe(10);
      expect(published.alias).toMatch(/^Loop-[A-F0-9]{12}$/);
      for (const secret of [owner, "Private test nickname", "@example.invalid", "fuck", "Synthetic evidence reviewed"]) expect(JSON.stringify(published)).not.toContain(secret);

      const correctionPhoto = await saveCommunityImage(respondent, { bytes: Buffer.from([1]), width: 12, height: 12 });
      const comment = await createCommunityComment(respondent, post.id, { kind: "correction", body: "The synthetic clip omits the preceding action.", evidenceUrls: [], imageIds: [correctionPhoto.id] });
      expect(comment.status).toBe("published");
      expect((await readCommunityPost(post.id)).comments[0].id).toBe(comment.id);
      expect((await readCommunityImage(correctionPhoto.id)).width).toBe(12);
      await database.pool.query("UPDATE public.community_comments SET status = 'pending' WHERE id = $1", [comment.id]);
      await expect(readCommunityImage(correctionPhoto.id, owner)).rejects.toMatchObject({ status: 404 });
      expect((await readCommunityPost(post.id)).comments).toEqual([]);
      expect((await readCommunityPost(post.id, owner)).comments).toEqual([]);
      expect((await readCommunityPost(post.id, respondent)).comments[0]).toMatchObject({ status: "pending", isOwner: true, kind: "correction" });
      expect((await readCommunityQueue("pending", 1)).comments[0]).toMatchObject({ id: comment.id, parentBody: input.body, parentStatus: "published", parentEvidenceUrls: input.evidenceUrls });
      await moderateCommunityContent(moderator, "comment", comment.id, 0, "published", "Correction reviewed");
      expect((await readCommunityPost(post.id)).post.commentCount).toBe(1);
      expect((await readCommunityPost(post.id)).comments[0].kind).toBe("correction");
      expect((await readCommunityImage(correctionPhoto.id)).width).toBe(12);
      await expect(withdrawCommunityContent("post", post.id, respondent)).rejects.toMatchObject({ status: 404 });

      await moderateCommunityContent(moderator, "post", post.id, 1, "hidden", "Review reopened");
      await expect(readCommunityImage(photo.id)).rejects.toMatchObject({ status: 404 });
      await expect(readCommunityImage(correctionPhoto.id)).rejects.toMatchObject({ status: 404 });
      await expect(readCommunityPost(post.id)).rejects.toMatchObject({ status: 404 });
      await expect(createCommunityComment(respondent, post.id, { kind: "opinion", body: "Not public", evidenceUrls: [], imageIds: [] })).rejects.toMatchObject({ status: 404 });
      await expect(moderateCommunityContent(moderator, "comment", comment.id, 1, "published", "Retry")).rejects.toMatchObject({ code: "PARENT_NOT_PUBLISHED" });
      await moderateCommunityContent(moderator, "post", post.id, 2, "published", "Review completed");
      await withdrawCommunityContent("comment", comment.id, respondent);
      await expect(readCommunityImage(correctionPhoto.id)).rejects.toMatchObject({ status: 404 });
      await expect(moderateCommunityContent(moderator, "comment", comment.id, 1, "published", "Stale approval")).rejects.toMatchObject({ code: "REVIEW_CONFLICT" });
      expect((await readCommunityPost(post.id)).comments).toEqual([]);
      await withdrawCommunityContent("post", post.id, owner);
      await expect(readCommunityImage(photo.id)).rejects.toMatchObject({ status: 404 });
      await expect(moderateCommunityContent(moderator, "post", post.id, 3, "published", "Stale approval")).rejects.toMatchObject({ code: "REVIEW_CONFLICT" });

      // Exercise the actual PostgreSQL constraints at both former length boundaries.
      const short = await createCommunityPost(owner, { title: "한", body: "글", locale: "en", evidenceUrls: ["https://youtu.be/abcdefghijk"], imageIds: [] });
      expect((await readCommunityPost(short.id)).post).toMatchObject({ title: "한", body: "글", status: "published" });
      const long = await createCommunityPost(owner, { title: "t".repeat(120), body: "글".repeat(4500), locale: "en", evidenceUrls: ["https://youtu.be/abcdefghijk"], imageIds: [] });
      await createCommunityComment(respondent, long.id, { kind: "opinion", body: "네", evidenceUrls: [], imageIds: [] });
      await createCommunityComment(respondent, long.id, { kind: "correction", body: "c".repeat(2500), evidenceUrls: [], imageIds: [] });
      expect((await readCommunityPost(long.id)).post.body).toHaveLength(4500);
      expect((await readCommunityPost(long.id)).comments).toHaveLength(2);

      // Public summaries cannot include private profile data or moderation details.
      await database.pool.query("UPDATE community_posts SET pinned=true,category='guide' WHERE id=$1", [short.id]);
      const filters = { category: "all", sort: "byComments", field: "title", query: "" } as const;
      const summary = (await listCommunityPosts("en", 1, undefined, filters, true)).posts;
      expect(summary.map(row => row.id)).toEqual([short.id, long.id]);
      expect(summary[0]).not.toHaveProperty("body");
      expect(summary[0]).not.toHaveProperty("author_id");
      expect((await listCommunityPosts("ko", 1)).posts).toEqual([]);
      expect((await listCommunityPosts("en", 1, respondent)).posts).toEqual([]);
      expect((await listCommunityPosts("en", 1, owner, { ...filters, category: "guide" })).posts[0].id).toBe(short.id);
      expect((await listCommunityPosts("en", 1, undefined, { ...filters, query: "%_" })).posts).toEqual([]);
      expect((await listCommunityPosts("en", 1, undefined, { ...filters, field: "author", query: published.alias })).posts).toHaveLength(2);
      const guestId = randomUUID();
      await database.pool.query(`INSERT INTO community_comments
        (id,post_id,guest_alias,guest_hash,kind,body,evidence_urls,status,report_flags)
        VALUES ($1,$2,'Guest #12345678',repeat('x',161),'opinion','test','[]','published',5)`, [guestId, long.id]);
      const guest = (await readCommunityPost(long.id)).comments.find(c => c.id === guestId);
      expect(guest).toMatchObject({ authorType: "guest", isOwner: false, moderationNote: "" });
      expect(guest).not.toHaveProperty("reportFlags");
      expect((await readCommunityQueue("published", 1)).comments[0]).toMatchObject({ id: guestId, reportFlags: 5 });
      await expect(withdrawCommunityContent("comment", guestId, owner)).rejects.toMatchObject({ status: 404 });
      await moderateCommunityContent(moderator, "comment", guestId, 0, "hidden", "Synthetic reason");
      expect((await readCommunityPost(long.id)).comments).toHaveLength(2);
      expect((await database.pool.query("SELECT reason,report_flags FROM community_moderation_log WHERE comment_id=$1",[guestId])).rows)
        .toEqual([{ reason: "Synthetic reason", report_flags: 5 }]);
      await moderateCommunityContent(moderator, "comment", guestId, 1, "published", "Restored");
      expect((await readCommunityPost(long.id)).comments).toHaveLength(3);

      const up = { action: "recommend", enabled: true } as const;
      const save = { action: "bookmark", enabled: true } as const;
      await expect(setPostAction(owner, long.id, up)).rejects.toMatchObject({ code: "SELF_RECOMMENDATION" });
      const votes = await Promise.all(Array.from({ length: 12 }, () => setPostAction(respondent, long.id, up)));
      expect(votes.every(vote => vote.recommendationCount === 1)).toBe(true);
      await setPostAction(moderator, long.id, up);
      await setPostAction(respondent, short.id, up);
      await setPostAction(respondent, long.id, save);
      await setPostAction(respondent, long.id, save);
      expect((await bookmarkedPosts(respondent,"en",1)).posts.map(row => row.id)).toEqual([long.id]);
      expect((await bookmarkedPosts(moderator,"en",1)).posts).toEqual([]);
      expect((await bookmarkedPosts(respondent,"ko",1)).posts).toEqual([]);
      expect(await readPostActions(long.id)).toEqual({ recommendationCount: 2, viewer: { state: "guest" } });
      expect(await readPostActions(long.id,respondent)).toMatchObject({ viewer: { isOwner:false, recommended:true, bookmarked:true } });
      expect(await readPostActions(long.id,owner)).toMatchObject({ viewer: { isOwner:true, recommended:false, bookmarked:false } });
      await database.pool.query("UPDATE community_post_actions SET created_at=now()-interval '3 days' WHERE post_id=$1 AND action='recommend'", [short.id]);
      await database.pool.query("UPDATE community_post_actions SET created_at=now()-interval '10 days' WHERE post_id=$1 AND user_id=$2 AND action='recommend'", [long.id, moderator]);
      await setPostAction(respondent, short.id, up); // repeat PUT must not move an old vote into today
      expect((await popularPosts("en","day")).posts.map(row => row.id)).toEqual([long.id]);
      expect((await popularPosts("en","week")).posts.map(row => row.recommendationCount)).toEqual([1,1]);
      expect((await popularPosts("en","month")).posts.map(row => row.recommendationCount)).toEqual([2,1]);
      expect((await popularPosts("ko","month")).posts).toEqual([]);
      // Simulate a moderation event from another worker with a different cache.
      await database.pool.query("UPDATE community_posts SET status='hidden' WHERE id=$1",[long.id]);
      expect((await popularPosts("en","month")).posts.map(row => row.id)).toEqual([short.id]);
      expect((await bookmarkedPosts(respondent,"en",1)).posts).toEqual([]);
      await expect(setPostAction(respondent,long.id,save)).rejects.toMatchObject({ status:404 });
      await expect(readPostActions(long.id,respondent)).rejects.toMatchObject({ status:404 });
      await expect(pinPost(moderator,long.id,0,true,"Test")).rejects.toMatchObject({ status:409 });
      await moderateCommunityContent(moderator,"post",long.id,0,"published","Restored");
      expect((await popularPosts("en","month")).posts[0].id).toBe(long.id);
      await pinPost(moderator,short.id,0,false,"Unpin test");
      await expect(pinPost(moderator,short.id,0,true,"Stale")).rejects.toMatchObject({ status:409 });
      expect((await listCommunityPosts("en",1,undefined,{ ...filters, sort:"recommended" },true)).posts[0].id).toBe(long.id);
      await pinPost(moderator,short.id,1,true,"Notice");
      expect((await listCommunityPosts("en",1)).posts[0]).toMatchObject({ id:short.id,pinned:true });
      await moderateCommunityContent(moderator,"post",short.id,2,"hidden","Hide notice");
      await moderateCommunityContent(moderator,"post",short.id,3,"published","Restore notice");
      expect((await readCommunityPost(short.id)).post.pinned).toBe(false);
      await setPostAction(respondent,long.id,{ ...up,enabled:false });
      expect(await setPostAction(respondent,long.id,{ ...up,enabled:false })).toEqual({ recommended:false,recommendationCount:1 });
      expect((await readPostActions(long.id,respondent)).viewer).toMatchObject({ recommended:false,bookmarked:true });
      await withdrawCommunityContent("post",short.id,owner);
      expect((await popularPosts("en","month")).posts.map(row => row.id)).toEqual([long.id]);

      const rls = await database.pool.query("SELECT relname, relrowsecurity FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname LIKE 'community_%' AND relkind = 'r'");
      expect(rls.rows).toHaveLength(12);
      expect(rls.rows.map(row => row.relname)).toEqual(expect.arrayContaining(["community_blocks","community_notification_reads","community_ballots","community_ratings","community_tiers"]));
      expect(rls.rows.every(row => row.relrowsecurity)).toBe(true);
      await admin.query(`CREATE ROLE "${reader}" NOLOGIN`); roleCreated = true;
      const client = await database.pool.connect();
      try {
        await client.query(`GRANT USAGE ON SCHEMA public TO "${reader}"`);
        await client.query(`SET ROLE "${reader}"`);
        await expect(client.query("SELECT * FROM public.community_posts")).rejects.toMatchObject({ code: "42501" });
        for (const table of ["community_blocks","community_notification_reads","community_ballots","community_ratings","community_tiers"]) {
          await expect(client.query("SELECT * FROM public." + table)).rejects.toMatchObject({code:"42501"});
        }
        await client.query("RESET ROLE");
        await client.query(`GRANT SELECT ON public.community_posts,public.community_post_actions TO "${reader}"`);
        await client.query(`SET ROLE "${reader}"`);
        expect((await client.query("SELECT * FROM public.community_posts")).rows).toEqual([]);
        expect((await client.query("SELECT * FROM public.community_post_actions")).rows).toEqual([]);
      } finally { await client.query("RESET ROLE"); client.release(); }

      await database.pool.query("DELETE FROM public.auth_users WHERE id = $1", [moderator]);
      expect((await popularPosts("en","month")).posts).toEqual([]);
      expect((await database.pool.query("SELECT actor_id FROM public.community_moderation_log")).rows.every(row => row.actor_id === null)).toBe(true);
      await database.pool.query("DELETE FROM public.auth_users WHERE id = $1", [owner]);
      for (const table of ["community_posts", "community_comments", "community_moderation_log", "community_post_actions", "community_ballots"]) expect((await database.pool.query(`SELECT count(*)::int AS n FROM public.${table}`)).rows[0].n).toBe(0);
      expect((await database.pool.query("SELECT user_id FROM public.community_profiles")).rows).toEqual([{ user_id: respondent }]);
      expect((await database.pool.query("SELECT count(*)::int AS n FROM public.community_images")).rows[0].n).toBe(0);
      const draft = await saveCommunityImage(respondent, { bytes: Buffer.from([1]), width: 10, height: 10 });
      await database.pool.query("UPDATE public.community_images SET created_at = now() - interval '25 hours' WHERE id = $1", [draft.id]);
      await expect(readCommunityImage(draft.id, respondent)).rejects.toMatchObject({ status: 404 });
      await database.pool.query("UPDATE public.community_image_objects SET created_at = now() - interval '25 hours'");
      vi.mocked(deleteCommunityImageObject).mockRejectedValueOnce(new Error("Temporary store failure"));
      expect(await cleanupCommunityImages()).toMatchObject({ expired: 1, deleted: 2, retry: 1 });
      expect(await cleanupCommunityImages()).toMatchObject({ deleted: 1, retry: 0 });
      expect((await database.pool.query("SELECT count(*)::int AS n FROM public.community_image_objects")).rows[0].n).toBe(0);
    } finally {
      vi.unstubAllEnvs();
      await database.pool?.end().catch(() => undefined);
      // Pool.end can resolve before its client sockets have finished closing.
      // Do not let DROP DATABASE terminate those connections mid-shutdown.
      await Promise.all(closedClients);
      if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
      if (roleCreated) await admin.query(`DROP ROLE "${reader}"`);
      await admin.end();
    }
  }, 90_000);
});
