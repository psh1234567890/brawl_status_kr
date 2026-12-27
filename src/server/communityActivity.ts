import "server-only";
import { db } from "../db";
import type { Locale } from "../i18n/config";
import { CommunityError, redactCommunityText } from "../utils/community";
import { bookmarkedPosts, listCommunityPosts } from "./community";
import { memberId, ownProfile } from "./communityMembers";
import { visibleAuthor } from "./communityVisibility";

// Only direct replies count. Never project the text of another user's content.
const events = `WITH events AS (
  SELECT c.id, c.post_id, c.created_at, 'reply' AS kind
  FROM public.community_profiles me
  JOIN public.community_posts p ON p.author_id=me.user_id
  JOIN public.community_comments c ON c.post_id=p.id AND c.reply_to IS NULL
  WHERE me.user_id=$1 AND p.locale=$2 AND p.status='published' AND c.status='published'
    AND c.created_at>=me.reply_since AND c.author_id IS DISTINCT FROM me.user_id
    ${visibleAuthorForEvent("c.author_id")}
  UNION ALL
  SELECT c.id, c.post_id, c.created_at, 'reply'
  FROM public.community_profiles me
  JOIN public.community_comments root ON root.author_id=me.user_id
  JOIN public.community_comments c ON c.reply_to=root.id AND c.post_id=root.post_id
  JOIN public.community_posts p ON p.id=c.post_id
  WHERE me.user_id=$1 AND p.locale=$2 AND p.status='published' AND root.status='published'
    AND c.status='published' AND c.created_at>=me.reply_since AND c.author_id IS DISTINCT FROM me.user_id
    ${visibleAuthorForEvent("p.author_id")}${visibleAuthorForEvent("c.author_id")}
  UNION ALL
  SELECT p.id, p.id, p.pinned_at, 'notice'
  FROM public.community_posts p JOIN public.community_profiles me ON me.user_id=$1
  WHERE p.locale=$2 AND p.pinned AND p.status='published' AND p.pinned_at>=me.notice_since
    ${visibleAuthorForEvent("p.author_id")}
)`;

function visibleAuthorForEvent(author: string) {
  return ` AND NOT EXISTS (SELECT FROM public.community_blocks b WHERE
    (b.user_id=$1 AND b.blocked_id=${author}) OR (b.user_id=${author} AND b.blocked_id=$1))`;
}

export async function markRead(userId: string, locale: Locale, id: unknown) {
  const result = await db.$client.query(`${events}, eligible AS (SELECT * FROM events WHERE id=$3),
    recorded AS (INSERT INTO public.community_notification_reads(user_id,event_id,comment_id,notice_id)
      SELECT $1,id,CASE WHEN kind='reply' THEN id END,CASE WHEN kind='notice' THEN id END FROM eligible
      ON CONFLICT DO NOTHING)
    SELECT id FROM eligible`,[userId,locale,memberId(id)]);
  if (!result.rowCount) throw new CommunityError(404,"NOT_FOUND");
  return { read:true };
}

async function notifications(userId: string, locale: Locale, page: number) {
  const { rows:[row] } = await db.$client.query(`${events}, inbox AS (
    SELECT e.id,e.post_id AS "postId",'published' AS "postStatus",e.kind,e.created_at AS "createdAt",
      r.event_id IS NOT NULL AS read FROM events e LEFT JOIN public.community_notification_reads r
      ON r.user_id=$1 AND r.event_id=e.id)
    SELECT coalesce((SELECT json_agg(i) FROM (SELECT * FROM inbox ORDER BY "createdAt" DESC,id DESC LIMIT 21 OFFSET $3) i),'[]') AS items,
      (SELECT count(*)::int FROM inbox WHERE NOT read) AS unread,
      coalesce((SELECT reply_since IS NOT NULL FROM public.community_profiles WHERE user_id=$1),true) AS reply,
      EXISTS(SELECT FROM public.community_profiles WHERE user_id=$1 AND notice_since IS NOT NULL) AS notice`,
    [userId,locale,(page-1)*20]);
  return { items:row.items.slice(0,20), hasMore:row.items.length>20 && page<999, unreadCount:row.unread,
    preferences:{reply:row.reply,notice:row.notice} };
}

export async function activity(userId: string, locale: Locale, tab: string, page: number) {
  if (tab === "profile") return ownProfile(userId);
  if (tab === "notifications") return notifications(userId,locale,page);
  if (tab === "posts" || tab === "bookmarks") {
    if (tab === "bookmarks" && process.env.COMMUNITY_ENGAGEMENT_ENABLED !== "1") return {items:[],hasMore:false};
    const {posts,hasMore} = tab === "posts" ? await listCommunityPosts(locale,page,userId,undefined,true)
      : await bookmarkedPosts(userId,locale,page);
    return { items:posts,hasMore:hasMore && page<999 };
  }
  const offset = (page-1)*20;
  if (tab === "comments") {
    const { rows } = await db.$client.query(`SELECT c.id,c.post_id AS "postId",p.status AS "postStatus",
      c.body,c.status,c.created_at AS "createdAt" FROM public.community_comments c
      JOIN public.community_posts p ON p.id=c.post_id WHERE c.author_id=$1 AND p.locale=$2 AND p.status='published'
      ${visibleAuthor("$1","p.author_id")} ORDER BY c.created_at DESC,c.id DESC LIMIT 21 OFFSET $3`,[userId,locale,offset]);
    return {items:rows.slice(0,20).map(row => ({...row,body:redactCommunityText(row.body)})),hasMore:rows.length>20 && page<999};
  }
  if (tab === "blocked") {
    const {rows} = await db.$client.query(`SELECT a.public_id AS "publicId",coalesce(a.nickname,a.alias) AS nickname
      FROM public.community_blocks b JOIN public.community_profiles a ON b.blocked_id=a.user_id
      WHERE b.user_id=$1 ORDER BY b.created_at DESC,b.blocked_id DESC LIMIT 21 OFFSET $2`,[userId,offset]);
    return {items:rows.slice(0,20),hasMore:rows.length>20 && page<999};
  }
  throw new CommunityError(400,"INVALID_BODY");
}
