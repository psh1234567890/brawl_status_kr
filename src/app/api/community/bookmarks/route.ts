import { isLocale } from "../../../../i18n/config";
import { bookmarkedPosts } from "../../../../server/community";
import { getAuthenticatedAccount, requireOnboardedAccount } from "../../../../server/account";
import { communityError, communityJson } from "../../../../server/communityHttp";
import { listingFilters } from "../../../../utils/communityFilters";
import { communityPage } from "../../../../utils/community";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (process.env.COMMUNITY_ENGAGEMENT_ENABLED !== "1") return communityJson({ error: "NOT_FOUND" }, 404);
  try {
    const { userId } = await getAuthenticatedAccount(request);
    await requireOnboardedAccount(userId);
    const params = new URL(request.url).searchParams;
    const locale = params.get("locale") ?? "ko";
    if (!isLocale(locale)) return communityJson({ error: "INVALID_BODY" }, 400);
    return communityJson(await bookmarkedPosts(userId, locale, communityPage(params.get("page")), listingFilters(params)));
  } catch (error) { return communityError(error); }
}
