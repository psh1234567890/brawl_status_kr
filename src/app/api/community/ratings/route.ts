import { requireExpectedUser } from "../../../../server/account";
import { participationStats } from "../../../../server/communityParticipation";
import { isLocale } from "../../../../i18n/config";
import { communityError, communityJson, communityMutation, optionalCommunityUser } from "../../../../server/communityHttp";
import { participationEnabled } from "../../../../server/communityPoll";
import { ratings, readScope, saveRating } from "../../../../server/communityRatings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!participationEnabled()) return communityJson({ error: "NOT_FOUND" }, 404);
  try {
    const params = new URL(request.url).searchParams;
    const locale = params.get("statsLocale");
    if (locale !== null && (!isLocale(locale) || params.getAll("statsLocale").length !== 1)) return communityJson({ error: "INVALID_BODY" }, 400);
    params.delete("statsLocale");
    const scope = readScope(params);
    const userId = request.headers.has("cookie") ? await optionalCommunityUser(request) : undefined;
    if (request.headers.has("x-expected-user-id")) requireExpectedUser({ expectedUserId: request.headers.get("x-expected-user-id") }, userId ?? "");
    const data = await ratings(scope, userId);
    if (!locale || !data.current) return communityJson(data);
    const stats = await participationStats(scope.modeId, locale).catch(() => []);
    return communityJson({ ...data, stats });
  } catch (error) { return communityError(error); }
}

export function PUT(request: Request) {
  if (!participationEnabled()) return communityJson({ error: "NOT_FOUND" }, 404);
  return communityMutation(request, { action: "action", keys: ["scope", "rating"] }, saveRating);
}
