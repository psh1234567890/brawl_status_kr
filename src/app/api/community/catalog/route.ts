import { communityViewer, communityError, communityJson } from "../../../../server/communityHttp";
import { catalogPosts, catalogQuery } from "../../../../server/communityCatalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (process.env.COMMUNITY_CATALOG_ENABLED !== "1") return communityJson({ error: "NOT_FOUND" }, 404);
  try {
    return communityJson(await catalogPosts(catalogQuery(new URL(request.url).searchParams), await communityViewer(request)));
  } catch (error) { return communityError(error); }
}
