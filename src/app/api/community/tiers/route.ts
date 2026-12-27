import { getAuthenticatedAccount, requireExpectedUser, requireOnboardedAccount } from "../../../../server/account";
import { communityError, communityJson, communityMutation, communityViewer } from "../../../../server/communityHttp";
import { invalid, participationEnabled } from "../../../../server/communityPoll";
import { myTiers, readScope, saveTiers, sharedTiers } from "../../../../server/communityRatings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!participationEnabled()) return communityJson({ error: "NOT_FOUND" }, 404);
  try {
    const params = new URL(request.url).searchParams;
    const shareId = params.get("shareId");
    if (shareId !== null) {
      if (params.size !== 1) invalid();
      return communityJson(await sharedTiers(shareId, await communityViewer(request)));
    }
    const { userId } = await getAuthenticatedAccount(request);
    requireExpectedUser({ expectedUserId: request.headers.get("x-expected-user-id") }, userId);
    await requireOnboardedAccount(userId);
    return communityJson(await myTiers(userId, readScope(params)));
  } catch (error) { return communityError(error); }
}

export function PUT(request: Request) {
  if (!participationEnabled()) return communityJson({ error: "NOT_FOUND" }, 404);
  return communityMutation(request, { action: "action", keys: ["scope", "rows", "revision", "shared"] }, saveTiers);
}
