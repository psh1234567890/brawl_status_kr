import { isLocale } from "../../../../i18n/config";
import { popularPosts } from "../../../../server/community";
import { periodOf } from "../../../../server/communityRanking";
import { communityViewer, communityError, communityJson } from "../../../../server/communityHttp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (process.env.COMMUNITY_ENGAGEMENT_ENABLED !== "1") return communityJson({ error: "NOT_FOUND" }, 404);
  try {
    const params = new URL(request.url).searchParams;
    const locale = params.get("locale") ?? "ko";
    if (!isLocale(locale)) return communityJson({ error: "INVALID_BODY" }, 400);
    return communityJson(await popularPosts(locale, periodOf(params.get("period")), await communityViewer(request)));
  } catch (error) { return communityError(error); }
}
