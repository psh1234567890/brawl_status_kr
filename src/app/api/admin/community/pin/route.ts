import { communityJson, communityMutation } from "../../../../../server/communityHttp";
import { pinPost } from "../../../../../server/communityActions";
import { CommunityError, isCommunityId } from "../../../../../utils/community";

export const runtime = "nodejs";
export async function PUT(request: Request) {
  if (process.env.COMMUNITY_ENGAGEMENT_ENABLED !== "1") return communityJson({ error: "NOT_FOUND" }, 404);
  return communityMutation(request, { action: "moderate", keys: ["id","revision","pinned","note"] }, async (actor, body) => {
    if (typeof body.id !== "string" || !isCommunityId(body.id) || typeof body.pinned !== "boolean" ||
      !Number.isSafeInteger(body.revision) || Number(body.revision) < 0 ||
      typeof body.note !== "string" || body.note.trim().length < 2 || body.note.length > 1000) {
      throw new CommunityError(400, "INVALID_BODY");
    }
    return pinPost(actor, body.id, Number(body.revision), body.pinned, body.note.trim());
  });
}
