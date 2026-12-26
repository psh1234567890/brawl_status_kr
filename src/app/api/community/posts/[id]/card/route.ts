import { db } from "../../../../../../db";
import { communityError, communityJson } from "../../../../../../server/communityHttp";
import { savedGameCard } from "../../../../../../server/communityGameCard";
import { isCommunityId } from "../../../../../../utils/community";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Recheck publication before exporting an already open post. Never use author
// privileges, and do not load the post body, comments or participant details.
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const missing = () => communityJson({ error: "NOT_FOUND" }, 404);
  if (!isCommunityId(id) || process.env.COMMUNITY_SHARING_ENABLED !== "1") return missing();
  try {
    const { rows } = await db.$client.query(
      "SELECT game_card, created_at FROM public.community_posts WHERE id=$1 AND status='published' AND author_id IS NOT NULL AND game_card IS NOT NULL",
      [id]);
    const gameCard = rows[0] && savedGameCard(rows[0].game_card, rows[0].created_at);
    return gameCard ? communityJson({ gameCard }) : missing();
  } catch (error) { return communityError(error); }
}
