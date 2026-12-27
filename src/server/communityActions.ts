import "server-only";
import { visibleAuthor } from "./communityVisibility";
import { db } from "../db";
import { CommunityError } from "../utils/community";
import { invalidateRankings } from "./communityRanking";

type Action = "recommend" | "bookmark";
type Change = { action: Action; enabled: boolean };

export function parseChange(body: Record<string, unknown>): Change {
  if (typeof body.recommended === "boolean" && !("bookmarked" in body)) {
    return { action: "recommend", enabled: body.recommended };
  }
  if (typeof body.bookmarked === "boolean" && !("recommended" in body)) {
    return { action: "bookmark", enabled: body.bookmarked };
  }
  throw new CommunityError(400, "INVALID_BODY");
}

export const totalVotes = "(SELECT count(*)::int FROM public.community_post_actions v WHERE v.post_id=p.id AND v.action='recommend')";
export const actionFields = `${totalVotes} AS total,
  ARRAY(SELECT a.action FROM public.community_post_actions a WHERE a.post_id=p.id AND a.user_id=$2::uuid) AS actions`;

export type ActionRow = { total: number; actions: string[]; author_id: string | null };
export function actionView(row: ActionRow, viewer?: string) {
  return { recommendationCount: row.total, viewer: viewer
    ? { state: "member" as const, isOwner: row.author_id === viewer,
        recommended: row.actions.includes("recommend"), bookmarked: row.actions.includes("bookmark") }
    : { state: "guest" as const } };
}

export async function readPostActions(id: string, viewer?: string) {
  const { rows } = await db.$client.query<ActionRow>(`SELECT p.author_id, ${actionFields}
    FROM public.community_posts p WHERE p.id=$1 AND p.status='published'${visibleAuthor("$2","p.author_id")}`, [id, viewer ?? null]);
  if (!rows.length) throw new CommunityError(404, "NOT_FOUND");
  return actionView(rows[0],viewer);
}

export async function setPostAction(userId: string, id: string, change: Change) {
  const client = await db.$client.connect();
  try {
    await client.query("BEGIN");
    // Serialize against moderation, withdrawal and simultaneous changes on this post.
    const { rows } = await client.query(`SELECT author_id, locale FROM public.community_posts p WHERE id=$1 AND status='published'${visibleAuthor("$2","p.author_id")} FOR UPDATE`,
      process.env.COMMUNITY_MEMBERS_ENABLED === "1" ? [id,userId] : [id]);
    if (!rows.length) throw new CommunityError(404, "NOT_FOUND");
    const recommend = change.action === "recommend";
    if (recommend && change.enabled && rows[0].author_id === userId) throw new CommunityError(403, "SELF_RECOMMENDATION");
    const mutation = await client.query(change.enabled
      ? "INSERT INTO public.community_post_actions (post_id,user_id,action) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING"
      : "DELETE FROM public.community_post_actions WHERE post_id=$1 AND user_id=$2 AND action=$3",
      [id,userId,change.action]);
    const value = recommend ? {
      recommended: change.enabled,
      recommendationCount: (await client.query("SELECT count(*)::int AS n FROM public.community_post_actions WHERE post_id=$1 AND action='recommend'", [id])).rows[0].n,
    } : { bookmarked: change.enabled };
    await client.query("COMMIT");
    if (recommend && mutation.rowCount) invalidateRankings(rows[0].locale);
    return value;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

export async function pinPost(actorId: string, id: string, revision: number, pinned: boolean, note: string) {
  // Changing a notice must not silently approve pending or withdrawn content.
  const result = await db.$client.query(`WITH changed AS (
      UPDATE public.community_posts SET pinned=$3, pinned_at=CASE WHEN $3 THEN coalesce(pinned_at,now()) END, review_revision=review_revision+1
      WHERE id=$1 AND review_revision=$2 AND status='published' RETURNING id
    )
    INSERT INTO public.community_moderation_log (id,post_id,actor_id,decision,reason)
      SELECT gen_random_uuid(),id,$4,CASE WHEN $3 THEN 'pin' ELSE 'unpin' END,$5 FROM changed`,
    [id,revision,pinned,actorId,note]);
  if (!result.rowCount) throw new CommunityError(409, "REVIEW_CONFLICT");
  return { pinned, revision: revision + 1 };
}
