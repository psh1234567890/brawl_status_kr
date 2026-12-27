import "server-only";
import { parsePoll, participationEnabled, pollFields, pollView, type PollColumns } from "./communityPoll";
import { memberAlias, visibleAuthor } from "./communityVisibility";
import { gameLabels } from "./communityGameLabels";
import { prepareGameCard, savedGameCard } from "./communityGameCard";
import { catalogInsert, type CatalogLink } from "./communityCatalog";
import { randomBytes, randomUUID } from "node:crypto";
import { db } from "../db";
import type { Locale } from "../i18n/config";
import { COMMUNITY_RULES_VERSION, CommunityError, redactCommunityText, type CommunityEntry, type CommunityKind, type CommunityStatus } from "../utils/community";
import type { validateCommunityComment, validateCommunityPost } from "../utils/community";
import { attachCommunityImages } from "./communityImages";
import type { CommunityImage } from "../utils/community";

import { listingFilters, type Category } from "../utils/communityFilters";
import { actionFields, actionView, totalVotes, type ActionRow } from "./communityActions";
import { invalidateRankings, rankedPosts, type Period } from "./communityRanking";
import { checkPublicText } from "../utils/communitySafety";
import type { PoolClient } from "pg";

type Row = PollColumns & {
  public_id?: string;
  game_card?: (number | null)[];
  recommendation_count?: number; category?: Category; pinned?: boolean; reply_to?: string; report_flags: number;
  id: string; post_id?: string; title?: string; body: string; evidence_urls: string[];
  alias: string; locale: Locale; status: CommunityStatus; created_at: Date;
  author_id: string | null; kind?: "opinion" | "correction"; review_revision: number;
  moderation_note: string; comment_count?: number;
  parent_body?: string; parent_evidence_urls?: string[]; parent_status?: CommunityStatus;
  images?: CommunityImage[]; parent_images?: CommunityImage[];
};
function dto(row: Row, viewer?: string): CommunityEntry {
  const title = redactCommunityText(row.title ?? "");
  const body = redactCommunityText(row.body);
  return { id: row.id, postId: row.post_id ?? row.id, title, body, evidenceUrls: row.evidence_urls, images: row.images ?? [],
    ...(row.public_id && process.env.COMMUNITY_MEMBERS_ENABLED === "1" ? { publicId: row.public_id } : {}),
    alias: row.alias, locale: row.locale, status: row.status, createdAt: row.created_at.toISOString(),
    authorType: row.author_id === null ? "guest" : "member", category: row.category ?? "free",
    pinned: !!row.pinned, replyTo: row.reply_to ?? null,
    isOwner: !!viewer && row.author_id === viewer, kind: row.kind ?? null, revision: row.review_revision,
    moderationNote: viewer && row.author_id === viewer ? redactCommunityText(row.moderation_note) : "",
    commentCount: Number(row.comment_count ?? 0), filtered: title !== (row.title ?? "") || body !== row.body };
}
// Return only same-origin image IDs and dimensions. Object paths remain private.
const imageSelect = (column: "post_id" | "comment_id", parent: string) => `(SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'width', i.width, 'height', i.height) ORDER BY i.created_at, i.id), '[]'::jsonb) FROM public.community_images i WHERE i.${column} = ${parent}.id AND i.ready)`;
const postFrom = "FROM public.community_posts p LEFT JOIN public.community_profiles a ON a.user_id = p.author_id";
const postFields = () => `p.id, p.title, p.category, p.pinned, p.status, p.created_at, p.author_id,
  a.public_id, ${memberAlias("p.guest_alias")} AS alias, ${imageSelect("post_id", "p")} AS images,
  (SELECT count(*)::int FROM public.community_comments c WHERE c.post_id = p.id AND c.status = 'published') AS comment_count`;
const postColumns = () => `${postFields()}, p.locale, p.body, p.evidence_urls, p.report_flags, p.review_revision, p.moderation_note`;
const postSelect = () => `SELECT ${postColumns()} ${postFrom}`;
function postSummary(row: Row) {
  return { id: row.id, title: redactCommunityText(row.title ?? ""), alias: row.alias, createdAt: row.created_at.toISOString(),
    authorType: row.author_id === null ? "guest" : "member", category: row.category, pinned: row.pinned,
    status: row.status, commentCount: Number(row.comment_count), images: row.images ?? [],
    ...(row.recommendation_count === undefined ? {} : { recommendationCount: row.recommendation_count }) };
}

export async function popularPosts(locale: Locale, period: Period, viewer?: string) {
  const posts = await rankedPosts(locale, period, async (days, ids) => {
    const result = await db.$client.query<Row>(`WITH ranked AS (
      SELECT v.post_id, count(*)::int AS score
      FROM public.community_post_actions v JOIN public.community_posts target ON target.id=v.post_id
      WHERE v.action='recommend' AND target.status='published' AND target.locale=$1
        AND v.created_at >= now() - $2::int * interval '24 hours'
        ${viewer ? visibleAuthor("$3","target.author_id") : ids ? "AND v.post_id=ANY($3::uuid[])" : ""}
      GROUP BY v.post_id, target.created_at
      ORDER BY score DESC, target.created_at DESC, v.post_id DESC LIMIT 5
    )
    SELECT ${postFields()}, ranked.score AS recommendation_count
    ${postFrom} JOIN ranked ON ranked.post_id=p.id
    ORDER BY ranked.score DESC, p.created_at DESC, p.id DESC`, viewer ? [locale,days,viewer] : ids ? [locale,days,ids] : [locale,days]);
    return result.rows.map(postSummary);
  }, !!viewer);
  return { locale, period, posts };
}

export async function bookmarkedPosts(userId: string, locale: Locale, page: number, filters = listingFilters(new URLSearchParams())) {
  return listCommunityPosts(locale, page, undefined, filters, true, userId);
}

export async function listCommunityPosts(locale: Locale, page: number, ownerId?: string,
  filters = listingFilters(new URLSearchParams()), summary = false, bookmarkUser?: string, viewer = bookmarkUser) {
  const args: (string | number)[] = [locale];
  const where = ["p.locale = $1", ownerId ? "p.author_id = $" + args.push(ownerId) : "p.status = 'published'"];
  if (viewer && process.env.COMMUNITY_MEMBERS_ENABLED === "1") where.push("true" + visibleAuthor("$" + args.push(viewer), "p.author_id"));
  const popular = filters.category === "popular";
  if (!popular && filters.category !== "all") where.push("p.category = $" + args.push(filters.category));
  if (filters.query) {
    const field = { title: "p.title", body: "p.body", author: memberAlias("p.guest_alias") }[filters.field];
    where.push(`strpos(lower(${field}),lower($${args.push(filters.query)})) > 0`);
  }
  const byVotes = filters.sort === "recommended";
  const votes = popular ? "weekly.score" : totalVotes;
  const count = summary && (byVotes || popular || bookmarkUser) ? `, ${votes} AS recommendation_count` : "";
  let select = summary ? `SELECT ${postFields()}${count} ${postFrom}` : postSelect();
  if (popular) select += ` JOIN (
    SELECT post_id, count(*)::int AS score FROM public.community_post_actions
    WHERE action='recommend' AND created_at >= now() - interval '168 hours' GROUP BY post_id
  ) weekly ON weekly.post_id=p.id`;
  if (bookmarkUser) {
    select += " JOIN public.community_post_actions saved ON saved.post_id=p.id AND saved.action='bookmark'";
    where.push("saved.user_id=$" + args.push(bookmarkUser));
  }
  const order = byVotes ? (summary ? "recommendation_count DESC," : votes + " DESC,")
    : filters.sort === "byComments" ? "comment_count DESC," : "";
  const latest = bookmarkUser ? "saved.created_at" : "p.created_at";
  const result = await db.$client.query<Row>(`${select} WHERE ${where.join(" AND ")}
    ORDER BY p.pinned DESC, ${order} ${latest} DESC, p.id DESC LIMIT 21 OFFSET $${args.push((page - 1) * 20)}`, args);
  const posts = result.rows.slice(0, 20).map(row => summary ? postSummary(row) : dto(row, ownerId));
  return { posts, hasMore: result.rows.length > 20 };
}
export async function readCommunityPost(id: string, viewer?: string, page = 1) {
  const enabled = process.env.COMMUNITY_ENGAGEMENT_ENABLED === "1";
  const sharing = process.env.COMMUNITY_SHARING_ENABLED === "1";
  const select = `SELECT ${postColumns()}${enabled ? ", " + actionFields : ""}${sharing ? ", p.game_card" : ""}${participationEnabled() ? ", " + pollFields : ""} ${postFrom}`;
  const result = await db.$client.query<Row & ActionRow>(`${select} WHERE p.id = $1 AND (p.status = 'published' OR p.author_id = $2::uuid)${visibleAuthor('$2','p.author_id')}`, [id, viewer ?? null]);
  if (!result.rows[0]) throw new CommunityError(404, "NOT_FOUND");
  const comments = await db.$client.query<Row>(`SELECT c.id, c.author_id, c.post_id, c.body, c.kind, c.status, c.created_at, c.review_revision, c.reply_to, c.report_flags, c.moderation_note, c.evidence_urls, a.public_id, ${memberAlias("c.guest_alias")} AS alias, p.locale, ${imageSelect("comment_id", "c")} AS images FROM public.community_comments c LEFT JOIN public.community_profiles a ON a.user_id = c.author_id JOIN public.community_posts p ON p.id = c.post_id WHERE c.post_id = $1 AND (c.status = 'published' OR c.author_id = $2::uuid)${visibleAuthor("$2","c.author_id")} ORDER BY c.created_at DESC, c.id DESC LIMIT 51 OFFSET $3`, [id, viewer ?? null, (page - 1) * 50]);
  const row = result.rows[0];
  const post = dto(row, viewer);
  if (row.status === "published" && row.game_card && row.author_id) post.gameCard = savedGameCard(row.game_card, row.created_at);
  if (post.gameCard) post.gameCardLabels = await gameLabels(post.gameCard, post.locale);
  const poll = pollView(row);
  return { post, ...(poll ? { poll } : {}),
    ...(enabled && result.rows[0].status === "published" ? { engagement: actionView(result.rows[0],viewer) } : {}),
    comments: comments.rows.slice(0, 50).map(row => dto(row, viewer)), hasMoreComments: comments.rows.length > 50 };
}
export async function createCommunityPost(userId: string, input: ReturnType<typeof validateCommunityPost> & { category?: Category; catalog?: CatalogLink; gameCard?: unknown; poll?: unknown }) {
  const poll = parsePoll(input.poll, input.imageIds);
  const packed = await prepareGameCard(input.gameCard);
  const link = await catalogInsert(input.catalog, 8);
  const cardColumn = packed ? ", game_card" : "";
  const cardValue = packed ? ", $" + (8 + link.values.length) + "::int[]" : "";
  const pollColumn = poll ? ", poll" : "";
  const pollValue = poll ? ", $" + (8 + link.values.length + (packed ? 1 : 0)) + "::jsonb" : "";
  if (input.category === "team") checkPublicText(input.title, input.body);
  const client = await db.$client.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO public.community_profiles (user_id, alias, rules_version) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO UPDATE SET rules_version = EXCLUDED.rules_version, accepted_at = now()", [userId, "Loop-" + randomBytes(6).toString("hex").toUpperCase(), COMMUNITY_RULES_VERSION]);
    const id = randomUUID();
    await client.query(`INSERT INTO public.community_posts (id, author_id, locale, title, body, evidence_urls, status, category${link.columns}${cardColumn}${pollColumn}) VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'published', $7${link.placeholders}${cardValue}${pollValue})`, [id, userId, input.locale, input.title, input.body, JSON.stringify(input.evidenceUrls), input.category ?? "free", ...link.values, ...(packed ? [packed] : []), ...(poll ? [JSON.stringify(poll)] : [])]);
    await attachCommunityImages(client, userId, input.imageIds, "post", id);
    await client.query("COMMIT");
    return { id, status: "published" as const };
  } catch (error) { await client.query("ROLLBACK").catch(() => undefined); throw error; }
  finally { client.release(); }
}
export async function lockCommentParent(client: PoolClient, postId: string, replyTo?: string, viewer?: string) {
  const check = viewer && process.env.COMMUNITY_MEMBERS_ENABLED === "1";
  const parent = await client.query(`SELECT category FROM public.community_posts p WHERE id = $1 AND status = 'published'${check ? visibleAuthor("$2","p.author_id",true) : ""} FOR SHARE`, check ? [postId,viewer] : [postId]);
  if (!parent.rowCount) throw new CommunityError(404, "NOT_FOUND");
  if (replyTo) {
    const root = await client.query(`SELECT id FROM public.community_comments c WHERE post_id = $1 AND id = $2 AND reply_to IS NULL AND status = 'published'${check ? visibleAuthor("$3","c.author_id",true) : ""} FOR SHARE`, check ? [postId,replyTo,viewer] : [postId,replyTo]);
    if (!root.rowCount) throw new CommunityError(404, "NOT_FOUND");
  }
  return parent.rows[0].category;
}
export async function createCommunityComment(userId: string, postId: string, input: ReturnType<typeof validateCommunityComment>) {
  const client = await db.$client.connect();
  try {
    await client.query("BEGIN");
    if (await lockCommentParent(client, postId, input.replyTo, userId) === "team") checkPublicText(input.body);
    await client.query("INSERT INTO public.community_profiles (user_id, alias, rules_version) VALUES ($1, $2, $3) ON CONFLICT (user_id) DO UPDATE SET rules_version = EXCLUDED.rules_version, accepted_at = now()", [userId, "Loop-" + randomBytes(6).toString("hex").toUpperCase(), COMMUNITY_RULES_VERSION]);
    const id = randomUUID();
    await client.query("INSERT INTO public.community_comments (id, post_id, author_id, kind, body, evidence_urls, status, reply_to) VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'published', $7)", [id, postId, userId, input.kind, input.body, JSON.stringify(input.evidenceUrls), input.replyTo ?? null]);
    await attachCommunityImages(client, userId, input.imageIds, "comment", id);
    await client.query("COMMIT");
    return { id, status: "published" as const };
  } catch (error) { await client.query("ROLLBACK").catch(() => undefined); throw error; }
  finally { client.release(); }
}
export async function withdrawCommunityContent(kind: CommunityKind, id: string, userId: string) {
  const table = kind === "post" ? "community_posts" : "community_comments";
  const result = await db.$client.query(`UPDATE public.${table} SET status = 'withdrawn', review_revision = review_revision + 1 WHERE id = $1 AND author_id = $2 AND status <> 'withdrawn' RETURNING id`, [id, userId]);
  if (!result.rowCount) throw new CommunityError(404, "NOT_FOUND");
  if (kind === "post") invalidateRankings();
}
export async function readCommunityQueue(status: "pending" | "published" | "hidden" | "rejected", page: number) {
  const [posts, comments] = await Promise.all([
    db.$client.query<Row>(`SELECT ${postColumns()}${participationEnabled() ? ", p.poll" : ""} ${postFrom} WHERE p.status = $1 ORDER BY (p.report_flags <> 0) DESC, p.created_at, p.id LIMIT 21 OFFSET $2`, [status, (page - 1) * 20]),
    db.$client.query<Row>(`SELECT c.id, c.author_id, c.post_id, c.body, c.kind, c.status, c.created_at, c.review_revision, c.reply_to, c.report_flags, c.moderation_note, c.evidence_urls, a.public_id, ${memberAlias("c.guest_alias")} AS alias, p.locale, p.title, ${imageSelect("comment_id", "c")} AS images, ${imageSelect("post_id", "p")} AS parent_images, p.body AS parent_body, p.evidence_urls AS parent_evidence_urls, p.status AS parent_status FROM public.community_comments c LEFT JOIN public.community_profiles a ON a.user_id = c.author_id JOIN public.community_posts p ON p.id = c.post_id WHERE c.status = $1 ORDER BY (c.report_flags <> 0) DESC, c.created_at, c.id LIMIT 21 OFFSET $2`, [status, (page - 1) * 20]),
  ]);
  const entry = (row: Row) => ({ ...dto(row), reportFlags: row.report_flags, rawTitle: row.title ?? "", rawBody: row.poll ? [row.body, ...row.poll.options.map((o,i) => (i+1) + ". " + o.label)].join("\n") : row.body, moderationNote: row.moderation_note,
    ...(row.parent_status ? { parentBody: row.parent_body, parentEvidenceUrls: row.parent_evidence_urls, parentImages: row.parent_images ?? [], parentStatus: row.parent_status } : {}) });
  return { posts: posts.rows.slice(0, 20).map(entry), comments: comments.rows.slice(0, 20).map(entry), hasMore: posts.rows.length > 20 || comments.rows.length > 20 };
}
export async function moderateCommunityContent(actorId: string, kind: CommunityKind, id: string, revision: number, status: "published" | "rejected" | "hidden", note: string) {
  const client = await db.$client.connect();
  const table = kind === "post" ? "community_posts" : "community_comments";
  try {
    await client.query("BEGIN");
    if (kind === "comment" && status === "published") {
      const parent = await client.query("SELECT p.id FROM public.community_posts p JOIN public.community_comments c ON c.post_id = p.id WHERE c.id = $1 AND p.status = 'published' FOR SHARE OF p", [id]);
      if (!parent.rowCount) throw new CommunityError(409, "PARENT_NOT_PUBLISHED");
    }
    const before = await client.query(`SELECT report_flags FROM public.${table} WHERE id = $1 FOR UPDATE`, [id]);
    const updated = await client.query(`UPDATE public.${table} SET status = $3, ${kind === "post" && status !== "published" ? "pinned = false," : ""} report_flags = 0, moderation_note = $4, reviewed_at = now(), review_revision = review_revision + 1 WHERE id = $1 AND review_revision = $2 AND status <> 'withdrawn' RETURNING id`, [id, revision, status, note]);
    if (!updated.rowCount) throw new CommunityError(409, "REVIEW_CONFLICT");
    await client.query("INSERT INTO public.community_moderation_log (id, post_id, comment_id, actor_id, decision, reason, report_flags) VALUES ($1, $2, $3, $4, $5, $6, $7)", [randomUUID(), kind === "post" ? id : null, kind === "comment" ? id : null, actorId, status, note, before.rows[0].report_flags]);
    await client.query("COMMIT");
    if (kind === "post") invalidateRankings();
  } catch (error) { await client.query("ROLLBACK").catch(() => undefined); throw error; }
  finally { client.release(); }
}
