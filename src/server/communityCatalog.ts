import "server-only";
import { memberAlias, visibleAuthor } from "./communityVisibility";
import { db } from "../db";
import { isLocale } from "../i18n/config";
import { CommunityError, communityPage, redactCommunityText } from "../utils/community";
import { brawlerCatalog, mapCatalog } from "./detailCatalog";

const mapTopics = ["team", "guide", "opinion"] as const;
const brawlerTopics = ["setup", "discussion", "counter"] as const;
const max = 2147483647;
function invalid(): never { throw new CommunityError(400, "INVALID_BODY"); }
function integer(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0 || value > max) invalid();
  return value;
}
function decimal(value: unknown) {
  if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value)) invalid();
  return integer(Number(value));
}
function topic<T extends string>(list: readonly T[], value: unknown) {
  return list.find(t => t === value) ?? invalid();
}
function patch() {
  const raw = process.env.COMMUNITY_PATCH_NUMBER;
  return raw && /^[1-9]\d{0,9}$/.test(raw) && Number(raw) <= max ? Number(raw) : null;
}
export function parseCatalogLink(value: unknown) {
  if (value === undefined) return;
  if (process.env.COMMUNITY_CATALOG_ENABLED !== "1" || !value || typeof value !== "object" || Array.isArray(value)) invalid();
  const input = value as Record<string, unknown>;
  const map = "mapId" in input;
  const ids = input.brawlerIds === undefined ? [] : input.brawlerIds;
  if (!Array.isArray(ids) || ids.length > 6 || new Set(ids).size !== ids.length || (!map && !ids.length)) invalid();
  const allowed = [...(map ? ["mapId","modeId","mapTopic"] : []), "brawlerIds", ...(ids.length ? ["brawlerTopic"] : [])];
  if (Object.keys(input).some(key => !allowed.includes(key))) invalid();
  return {
    mapId: map ? integer(input.mapId) : null, modeId: map ? String(decimal(input.modeId)) : null,
    mapTopic: map ? topic(mapTopics, input.mapTopic) : null,
    brawlerIds: ids.map(integer), brawlerTopic: ids.length ? topic(brawlerTopics, input.brawlerTopic) : null,
    patchNumber: patch(),
  };
}
export type CatalogLink = ReturnType<typeof parseCatalogLink>;

// Validate against the public catalog before opening a transaction or hashing a guest password.
export async function catalogInsert(link: CatalogLink, start: number) {
  if (!link) return { columns: "", placeholders: "", values: [] };
  if (link.mapId) {
    const map = (await mapCatalog.read()).byId.get(String(link.mapId));
    if (!map?.gameMode || String(map.gameMode.id) !== link.modeId) invalid();
  }
  if (link.brawlerIds.length) {
    const catalog = await brawlerCatalog.read();
    if (link.brawlerIds.some(id => !catalog.byId.has(String(id)))) invalid();
  }
  const values = [link.mapId, link.modeId, link.mapTopic, link.brawlerIds, link.brawlerTopic, link.patchNumber];
  return { columns: ", map_id, mode_id, map_topic, brawler_ids, brawler_topic, patch_number",
    placeholders: values.map((_, i) => ", $" + (start + i)).join(""), values };
}

export function catalogQuery(params: URLSearchParams) {
  const allowed = ["locale", "tab", "page", "mapId", "modeId", "brawlerId"];
  for (const key of params.keys()) if (!allowed.includes(key) || params.getAll(key).length !== 1) invalid();
  const locale = params.get("locale") ?? "";
  if (!isLocale(locale)) invalid();
  const page = communityPage(params.get("page"));
  const tab = params.get("tab");
  if (params.has("mapId") && !params.has("brawlerId")) {
    return { locale, page, tab: topic(mapTopics, tab),
      target: { kind: "map" as const, mapId: decimal(params.get("mapId")), modeId: String(decimal(params.get("modeId"))) } };
  }
  if (params.has("mapId") || params.has("modeId")) invalid();
  return { locale, page, tab: topic(brawlerTopics, tab),
    target: { kind: "brawler" as const, brawlerId: decimal(params.get("brawlerId")) } };
}

export async function catalogPosts({ locale, target, tab, page }: ReturnType<typeof catalogQuery>, viewer?: string) {
  const args = [locale, tab, (page - 1) * 12, ...(target.kind === "map" ? [target.mapId, target.modeId] : [target.brawlerId])];
  const filter = target.kind === "map" ? "p.map_topic=$2 AND p.map_id=$4 AND p.mode_id=$5"
    : "p.brawler_topic=$2 AND p.brawler_ids @> ARRAY[$4::int]";
  const result = await db.$client.query(`SELECT p.id,p.title,p.category,p.created_at,p.patch_number,
    p.author_id IS NULL AS guest,${memberAlias("p.guest_alias")} AS alias,
    (SELECT count(*)::int FROM public.community_comments c WHERE c.post_id=p.id AND c.status='published') AS comments
    FROM public.community_posts p LEFT JOIN public.community_profiles a ON p.author_id=a.user_id
    WHERE p.status='published' AND p.locale=$1 AND ${filter}${viewer ? visibleAuthor("$" + args.push(viewer), "p.author_id") : ""}
    ORDER BY p.created_at DESC,p.id DESC LIMIT 13 OFFSET $3`,args);
  const current = patch();
  return { locale, target, tab, hasMore: result.rows.length > 12 && page < 999,
    posts: result.rows.slice(0,12).map(row => ({
      id: row.id, title: redactCommunityText(row.title), category: row.category, status: "published",
      alias: row.alias, authorType: row.guest ? "guest" : "member", createdAt: row.created_at.toISOString(),
      commentCount: row.comments, patchState: !current || !row.patch_number || row.patch_number > current
        ? "unknown" : row.patch_number === current ? "current" : "previous",
    })) };
}
