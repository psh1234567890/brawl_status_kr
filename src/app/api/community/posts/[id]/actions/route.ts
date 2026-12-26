import { AccountError, getAuthenticatedAccount, requireOnboardedAccount } from "../../../../../../server/account";
import { parseChange, readPostActions, setPostAction } from "../../../../../../server/communityActions";
import { communityError, communityJson, communityMutation } from "../../../../../../server/communityHttp";
import { isCommunityId } from "../../../../../../utils/community";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  const { id } = await context.params;
  if (process.env.COMMUNITY_ENGAGEMENT_ENABLED !== "1" || !isCommunityId(id)) return communityJson({ error: "NOT_FOUND" }, 404);
  try {
    let viewer: string | undefined;
    try {
      viewer = (await getAuthenticatedAccount(request)).userId;
      await requireOnboardedAccount(viewer);
    } catch (error) {
      if (!(error instanceof AccountError && error.code === "LOGIN_REQUIRED")) throw error;
    }
    return communityJson(await readPostActions(id, viewer));
  } catch (error) { return communityError(error); }
}

export async function PUT(request: Request, context: Context) {
  const { id } = await context.params;
  if (process.env.COMMUNITY_ENGAGEMENT_ENABLED !== "1" || !isCommunityId(id)) return communityJson({ error: "NOT_FOUND" }, 404);
  return communityMutation(request, { action: "action", keys: ["recommended","bookmarked"], parse: parseChange },
    (userId, change) => setPostAction(userId, id, change));
}
