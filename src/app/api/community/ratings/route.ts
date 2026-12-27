import { communityError, communityJson, communityMutation, optionalCommunityUser } from "../../../../server/communityHttp";
import { participationEnabled } from "../../../../server/communityPoll";
import { ratings, readScope, saveRating } from "../../../../server/communityRatings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!participationEnabled()) return communityJson({ error: "NOT_FOUND" }, 404);
  try {
    const scope = readScope(new URL(request.url).searchParams);
    const userId = request.headers.has("cookie") ? await optionalCommunityUser(request) : undefined;
    return communityJson(await ratings(scope, userId));
  } catch (error) { return communityError(error); }
}

export function PUT(request: Request) {
  if (!participationEnabled()) return communityJson({ error: "NOT_FOUND" }, 404);
  return communityMutation(request, { action: "action", keys: ["scope", "rating"] }, saveRating);
}
