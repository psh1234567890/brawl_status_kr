import { readBoundedJson } from "../../../../server/account";
import { communitySubject, guestAccess } from "../../../../server/communityAccess";
import { enforceAccountRateLimit } from "../../../../server/accountHttp";
import { communityError, communityJson } from "../../../../server/communityHttp";
import { reportContent } from "../../../../server/communityGuest";
import { rejectCrossSiteMutation } from "../../../../server/requestGuard";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!guestAccess().report) return communityJson({ error: "NOT_FOUND" }, 404);
  if (rejectCrossSiteMutation(request)) return communityJson({ error: "CROSS_SITE_REQUEST" }, 403);
  try {
    const subject = communitySubject(request);
    if (!subject) return communityJson({ error: "COMMUNITY_UNAVAILABLE" }, 503);
    const limited = await enforceAccountRateLimit([
      { scope: "community-report", subject, windowSeconds: 3600, maxRequests: 20 },
    ]);
    if (limited) return limited;
    return communityJson(await reportContent(await readBoundedJson(request, 1024)));
  } catch (error) { return communityError(error); }
}
