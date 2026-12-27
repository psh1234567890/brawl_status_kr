import { parseCatalogLink } from "../../../../server/communityCatalog";
import { isLocale } from "../../../../i18n/config";
import { getAuthenticatedAccount } from "../../../../server/account";
import { communityViewer, communityError, communityJson, communityMutation } from "../../../../server/communityHttp";
import { createCommunityPost, listCommunityPosts } from "../../../../server/community";
import { communityPage, validateCommunityPost } from "../../../../utils/community";
import { checkCommunityImageDrafts } from "../../../../server/communityImages";

import { listingFilters, postCategory } from "../../../../utils/communityFilters";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const language = params.get("locale") ?? "ko";
    const locale = isLocale(language) ? language : "ko";
    const owner = params.get("mine") === "1" ? (await getAuthenticatedAccount(request)).userId : undefined;
    const filters = listingFilters(params);
    if ((filters.sort === "recommended" || filters.category === "popular") && process.env.COMMUNITY_ENGAGEMENT_ENABLED !== "1") return communityJson({ error: "INVALID_BODY" }, 400);
    return communityJson(await listCommunityPosts(locale, communityPage(params.get("page")), owner, filters, params.get("summary") === "1", undefined, owner ?? await communityViewer(request)));
  } catch (error) { return communityError(error); }
}
export function POST(request: Request) {
  return communityMutation(request, {
    action: "post",
    keys: ["title", "body", "evidenceUrls", "imageIds", "locale", "acceptRules", "confirmIntent", "category", "catalog", "gameCard", "poll"],
    parse: body => ({ ...validateCommunityPost(body), catalog: parseCatalogLink(body.catalog),
      category: postCategory(body.category), gameCard: body.gameCard, poll: body.poll }),
    check: checkCommunityImageDrafts,
  }, createCommunityPost);
}
