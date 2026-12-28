import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { AccountError, getAuthenticatedAccount, readBoundedJson } from "../../../../server/account";
import { communitySubject, guestAccess } from "../../../../server/communityAccess";
import { enforceAccountRateLimit } from "../../../../server/accountHttp";
import { communityError, communityJson } from "../../../../server/communityHttp";
import { mutateGuest, parseGuestInput } from "../../../../server/communityGuest";
import { rejectCrossSiteMutation } from "../../../../server/requestGuard";

export const runtime = "nodejs";

async function handle(request: NextRequest) {
  const access = guestAccess();
  if (!(request.method === "DELETE" ? access.withdraw : access.write)) return communityJson({ error: "NOT_FOUND" }, 404);
  if (rejectCrossSiteMutation(request)) return communityJson({ error: "CROSS_SITE_REQUEST" }, 403);
  try {
    const subject = communitySubject(request);
    if (!subject) {
      return communityJson({ error: "COMMUNITY_UNAVAILABLE" }, 503);
    }
    const throttle = await enforceAccountRateLimit([{ scope: "guest-attempt", subject, windowSeconds: 60, maxRequests: 15 }]);
    if (throttle) return throttle;
    try {
      await getAuthenticatedAccount(request);
      return communityJson({ error: "ACCOUNT_MISMATCH" }, 403);
    } catch (error) {
      if (!(error instanceof AccountError && error.code === "LOGIN_REQUIRED")) throw error;
    }
    const input = parseGuestInput(await readBoundedJson(request, 24 * 1024), request.method);
    const limited = await enforceAccountRateLimit(input.action === "create" ? [
      // A retried submission counts toward the attempt cap, not the shared hourly quota.
      { scope: "guest-repeat", stopOnDeny: true, windowSeconds: 60, maxRequests: 1,
        subject: JSON.stringify([subject, input.post ? "" : input.postId,
          input.body.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/\s+/gu, " ").trim()]) },
      { scope: input.post ? "guest-post" : "guest-comment", subject, windowSeconds: 3600, maxRequests: input.post ? 4 : 25 },
    ] : [
      { scope: "guest-verify", subject, windowSeconds: 600, maxRequests: 12 },
      { scope: "guest-verify-target", subject: input.id, windowSeconds: 600, maxRequests: 8 },
    ]);
    if (limited) return limited;
    const cookie = "community-browser";
    const prior = request.cookies.get(cookie)?.value;
    const browserId = prior && /^[a-f0-9]{48}$/.test(prior) ? prior : randomBytes(24).toString("hex");
    const response = communityJson(await mutateGuest(input, browserId), input.action === "create" ? 201 : 200);
    if (input.action === "create" && browserId !== prior) {
      response.cookies.set(cookie, browserId, { httpOnly: true, sameSite: "strict", secure: request.nextUrl.protocol === "https:", path: "/api/community/guest" });
    }
    return response;
  } catch (error) { return communityError(error); }
}
export { handle as POST, handle as PATCH, handle as DELETE };
