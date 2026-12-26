import { readBoundedJson } from "../../../../server/account";
import { enforceAccountRateLimit, getTrustedRequestSubject } from "../../../../server/accountHttp";
import { communityError, communityJson } from "../../../../server/communityHttp";
import { reportContent } from "../../../../server/communityGuest";
import { rejectCrossSiteMutation } from "../../../../server/requestGuard";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (process.env.COMMUNITY_GUEST_WRITES !== "1") return communityJson({ error: "NOT_FOUND" }, 404);
  if (rejectCrossSiteMutation(request)) return communityJson({ error: "CROSS_SITE_REQUEST" }, 403);
  try {
    const limited = await enforceAccountRateLimit([
      { scope: "community-report", subject: getTrustedRequestSubject(request), windowSeconds: 3600, maxRequests: 20 },
    ]);
    if (limited) return limited;
    return communityJson(await reportContent(await readBoundedJson(request, 1024)));
  } catch (error) { return communityError(error); }
}
