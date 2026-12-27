import { communityViewer, communityError, communityJson } from "../../../../../server/communityHttp";
import { publicProfile } from "../../../../../server/communityMembers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request, context: {params: Promise<{id:string}>}) {
  if (process.env.COMMUNITY_MEMBERS_ENABLED !== "1") return communityJson({error:"NOT_FOUND"},404);
  try { return communityJson(await publicProfile((await context.params).id,await communityViewer(request))); }
  catch (error) { return communityError(error); }
}
