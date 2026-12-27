import { isLocale } from "../../../../i18n/config";
import { getAuthenticatedAccount, requireExpectedUser, requireOnboardedAccount } from "../../../../server/account";
import { communityJson, communityError } from "../../../../server/communityHttp";
import { participationEnabled } from "../../../../server/communityPoll";
import { participationOptions } from "../../../../server/communityParticipation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!participationEnabled()) return communityJson({ error: "NOT_FOUND" }, 404);
  try {
    const locale = new URL(request.url).searchParams.get("locale") ?? "ko";
    if (!isLocale(locale)) return communityJson({ error: "INVALID_BODY" }, 400);
    let owner;
    if (request.headers.has("x-expected-user-id")) {
      owner = (await getAuthenticatedAccount(request)).userId;
      requireExpectedUser({ expectedUserId: request.headers.get("x-expected-user-id") }, owner);
      await requireOnboardedAccount(owner);
    }
    return communityJson(await participationOptions(locale, owner));
  } catch (error) { return communityError(error); }
}
