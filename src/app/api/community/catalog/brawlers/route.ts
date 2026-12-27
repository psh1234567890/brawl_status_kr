import { isLocale } from "../../../../../i18n/config";
import { communityError, communityJson } from "../../../../../server/communityHttp";
import { brawlerCatalog } from "../../../../../server/detailCatalog";
import { translateBrawlerName } from "../../../../../utils/brawlTranslations";

export async function GET(request: Request) {
  if (process.env.COMMUNITY_CATALOG_ENABLED !== "1" && process.env.COMMUNITY_MEMBERS_ENABLED !== "1") return communityJson({ error: "NOT_FOUND" }, 404);
  const locale = new URL(request.url).searchParams.get("locale") ?? "";
  if (!isLocale(locale)) return communityJson({ error: "INVALID_BODY" }, 400);
  try {
    const catalog = await brawlerCatalog.read();
    const choices = Array.from(catalog.byId.values(), item => ({ id: item.id, name: translateBrawlerName(item.name, locale) }));
    return communityJson({ choices: choices.sort((a,b) => a.name.localeCompare(b.name, locale)) });
  } catch (error) { return communityError(error); }
}
