import { isLocale } from "../../../../i18n/config";
import { getAuthenticatedAccount, requireExpectedUser, requireOnboardedAccount } from "../../../../server/account";
import { communityError, communityJson, communityMutation } from "../../../../server/communityHttp";
import { parseProfile, saveProfile, setBlock, setPreferences } from "../../../../server/communityMembers";
import { activity, markRead } from "../../../../server/communityActivity";
import { communityPage } from "../../../../utils/community";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const missing = () => communityJson({error:"NOT_FOUND"},404);
export async function GET(request: Request) {
  if (process.env.COMMUNITY_MEMBERS_ENABLED !== "1") return missing();
  try {
    const {userId} = await getAuthenticatedAccount(request);
    requireExpectedUser({expectedUserId:request.headers.get("x-expected-user-id")},userId);
    await requireOnboardedAccount(userId);
    const params = new URL(request.url).searchParams;
    const locale = params.get("locale") ?? "ko";
    if (!isLocale(locale)) return communityJson({error:"INVALID_BODY"},400);
    return communityJson(await activity(userId,locale,params.get("tab") ?? "profile",communityPage(params.get("page"))));
  } catch (error) { return communityError(error); }
}

export function POST(request: Request) {
  if (process.env.COMMUNITY_MEMBERS_ENABLED !== "1") return missing();
  const params = new URL(request.url).searchParams;
  switch (params.get("action")) {
    case "profile": return communityMutation(request,{action:"action",keys:["revision","draft","visibility"],parse:parseProfile},saveProfile);
    case "block": return communityMutation(request,{action:"action",keys:["publicId","blocked"]},setBlock);
    case "preferences": return communityMutation(request,{action:"action",keys:["notice","reply"]},setPreferences);
    case "read": {
      const locale = params.get("locale") ?? "ko";
      if (!isLocale(locale)) return communityJson({error:"INVALID_BODY"},400);
      return communityMutation(request,{action:"action",keys:["id"]},(userId,body) => markRead(userId,locale,body.id));
    }
    default: return missing();
  }
}
