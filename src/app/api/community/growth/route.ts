import { getAuthenticatedAccount, requireExpectedUser, requireOnboardedAccount } from "../../../../server/account";
import { communityError, communityJson } from "../../../../server/communityHttp";
import { enforceAccountRateLimit } from "../../../../server/accountHttp";
import { growthReport } from "../../../../server/communityGrowth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (process.env.COMMUNITY_GROWTH_ENABLED !== "1") return communityJson({ error: "NOT_FOUND" }, 404);
  try {
    const { userId } = await getAuthenticatedAccount(request);
    requireExpectedUser({ expectedUserId: request.headers.get("x-expected-user-id") }, userId);
    await requireOnboardedAccount(userId);
    const params = new URL(request.url).searchParams;
    const period = params.get("period");
    if (params.size !== 1 || (period !== "day" && period !== "week" && period !== "month")) {
      return communityJson({ error: "INVALID_BODY" }, 400);
    }
    const limited = await enforceAccountRateLimit([{
      scope: "community-growth-user-minute", subject: userId, windowSeconds: 60, maxRequests: 30,
    }]);
    if (limited) return limited;
    return communityJson(await growthReport(userId, period));
  } catch (error) { return communityError(error); }
}
