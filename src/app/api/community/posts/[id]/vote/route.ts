import { communityJson, communityMutation } from "../../../../../../server/communityHttp";
import { participationEnabled, vote } from "../../../../../../server/communityPoll";

export const runtime = "nodejs";
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!participationEnabled()) return communityJson({ error: "NOT_FOUND" }, 404);
  const { id } = await context.params;
  return communityMutation(request, { action: "action", keys: ["selected"] },
    (userId, body) => vote(userId, id, body.selected));
}
