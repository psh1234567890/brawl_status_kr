import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "../db";
import { CommunityError, isCommunityId } from "../utils/community";
import { tierNames, type CommunityRating, type MyTierList, type RatingScope, type RatingsResult,
  type RatingSummary, type TierList, type TierRows } from "../utils/communityParticipation";
import { fields, invalid } from "./communityPoll";
import { visibleAuthor } from "./communityVisibility";
import { brawlerCatalog, modeCatalog } from "./detailCatalog";

const minimum = 5;
function integer(value: unknown, min = 1, max = 2147483647) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) invalid();
  return value;
}
function decimal(value: string | null) {
  if (!value || !/^(0|[1-9]\d{0,9})$/.test(value)) invalid();
  return Number(value);
}
function currentScope(modeId: number) {
  const configured = (raw?: string) => {
    if (!raw || !/^[1-9]\d{0,9}$/.test(raw) || Number(raw) > 2147483647) {
      throw new CommunityError(503, "COMMUNITY_UNAVAILABLE");
    }
    return Number(raw);
  };
  return { season: configured(process.env.COMMUNITY_SEASON_NUMBER),
    patch: configured(process.env.COMMUNITY_PATCH_NUMBER), modeId };
}
function isCurrent(scope: RatingScope) {
  const current = currentScope(scope.modeId);
  return scope.season === current.season && scope.patch === current.patch;
}
function parseScope(value: unknown): RatingScope {
  const { season, patch, modeId } = fields(value, ["season", "patch", "modeId"]);
  return { season: integer(season), patch: integer(patch), modeId: integer(modeId, 0) };
}
export function readScope(params: URLSearchParams) {
  for (const key of params.keys()) {
    if (!["season", "patch", "modeId"].includes(key) || params.getAll(key).length !== 1) invalid();
  }
  const modeId = integer(decimal(params.get("modeId")), 0);
  if (!params.has("season") && !params.has("patch")) return currentScope(modeId);
  return parseScope({ season: decimal(params.get("season")), patch: decimal(params.get("patch")), modeId });
}
async function validateCatalog(scope: RatingScope, ids: number[]) {
  const [modes, brawlers] = await Promise.all([scope.modeId ? modeCatalog.read() : null, brawlerCatalog.read()]);
  if (modes && !modes.byId.has(String(scope.modeId))) invalid();
  if (ids.some(id => !brawlers.byId.has(String(id)))) invalid();
}

export function parseRating(value: unknown): CommunityRating {
  const data = fields(value, ["brawlerId", "gearId", "stars", "balance"]);
  const base = { brawlerId: integer(data.brawlerId), stars: integer(data.stars, 1, 5) };
  if (data.gearId === 0) return { ...base, gearId: 0, balance: integer(data.balance, -1, 1) as -1 | 0 | 1 };
  if (data.balance !== undefined) invalid();
  return { ...base, gearId: integer(data.gearId, 62000000, 62000018) };
}

export async function saveRating(userId: string, body: Record<string, unknown>) {
  const scope = parseScope(body.scope);
  if (!isCurrent(scope)) throw new CommunityError(409, "SCOPE_CHANGED");
  const rating = parseRating(body.rating);
  await validateCatalog(scope, [rating.brawlerId]);
  await db.$client.query(`INSERT INTO public.community_ratings
    (season,patch,mode_id,brawler_id,gear_id,user_id,stars,balance) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    ON CONFLICT (season,patch,mode_id,brawler_id,gear_id,user_id)
    DO UPDATE SET stars=excluded.stars, balance=excluded.balance
    WHERE (community_ratings.stars,community_ratings.balance) IS DISTINCT FROM (excluded.stars,excluded.balance)`,
    [scope.season,scope.patch,scope.modeId,rating.brawlerId,rating.gearId,userId,rating.stars,rating.balance ?? null]);
  return { saved: true };
}

type Aggregate = Pick<RatingSummary, "brawlerId" | "gearId" | "participants"> & {
  total: number; weak: number; fair: number; strong: number;
  ownStars: number | null; ownBalance: CommunityRating["balance"] | null;
};
export function summarize(row: Aggregate): RatingSummary {
  const { brawlerId, gearId, participants } = row;
  const result = { brawlerId, gearId, participants };
  if (participants < minimum) return { ...result, average: null, tier: null, balance: null };
  const mean = row.total / participants;
  // Classify the exact mean before display rounding.
  const tier = mean >= 4.5 ? "S" : mean >= 3.5 ? "A" : mean >= 2.5 ? "B" : mean >= 1.5 ? "C" : "D";
  return { ...result, average: mean, tier, balance: gearId ? null :
    { weak: row.weak, fair: row.fair, strong: row.strong } };
}

export async function ratings(scope: RatingScope, userId?: string): Promise<RatingsResult> {
  const current = isCurrent(scope);
  const { rows } = await db.$client.query<Aggregate>(`
    SELECT brawler_id AS "brawlerId", gear_id AS "gearId", count(*)::int AS participants,
      sum(stars)::float8 AS total, count(*) FILTER (WHERE balance=-1)::int AS weak,
      count(*) FILTER (WHERE balance=0)::int AS fair, count(*) FILTER (WHERE balance=1)::int AS strong,
      max(stars) FILTER (WHERE user_id=$4) AS "ownStars", max(balance) FILTER (WHERE user_id=$4) AS "ownBalance"
    FROM public.community_ratings WHERE season=$1 AND patch=$2 AND mode_id=$3
    GROUP BY brawler_id,gear_id ORDER BY brawler_id,gear_id`, [scope.season,scope.patch,scope.modeId,userId ?? null]);
  const mine: CommunityRating[] = [];
  for (const row of rows) {
    if (row.ownStars !== null) mine.push({ brawlerId: row.brawlerId, gearId: row.gearId, stars: row.ownStars,
      ...(row.ownBalance != null ? {balance: row.ownBalance} : {}) });
  }
  return { source: "community", scope, current, minimum, items: rows.map(summarize), mine };
}

export function parseTiers(value: unknown) {
  const source = fields(value, [...tierNames]);
  const ids = new Set<number>();
  const rows: TierRows = { S: [], A: [], B: [], C: [], D: [] };
  for (const key of tierNames) {
    const group = source[key];
    if (!Array.isArray(group) || ids.size + group.length > 256) invalid();
    for (const entry of group) {
      const id = integer(entry);
      if (ids.has(id)) invalid();
      ids.add(id);
      rows[key].push(id);
    }
  }
  return rows;
}

const tierFields = 'tiers AS rows, revision, share_id AS "shareId"';
export async function myTiers(userId: string, scope: RatingScope): Promise<MyTierList> {
  const { rows } = await db.$client.query(`SELECT ${tierFields} FROM public.community_tiers
    WHERE user_id=$1 AND season=$2 AND patch=$3 AND mode_id=$4`,
    [userId,scope.season,scope.patch,scope.modeId]);
  return { scope, ...(rows[0] ?? { revision:0, shareId:null, rows:{ S:[], A:[], B:[], C:[], D:[] } }) };
}

export async function sharedTiers(id: string, viewer?: string): Promise<TierList> {
  if (!isCommunityId(id)) throw new CommunityError(404, "NOT_FOUND");
  const { rows } = await db.$client.query(`
    SELECT season,patch,mode_id AS "modeId",tiers FROM public.community_tiers t WHERE share_id=$1
      ${visibleAuthor("$2","t.user_id",true)}`,
    process.env.COMMUNITY_MEMBERS_ENABLED === "1" ? [id,viewer ?? null] : [id]);
  if (!rows.length) throw new CommunityError(404, "NOT_FOUND");
  const { season, patch, modeId, tiers } = rows[0];
  return { scope:{season,patch,modeId}, rows:tiers };
}

export async function saveTiers(userId: string, body: Record<string, unknown>): Promise<MyTierList> {
  const scope = parseScope(body.scope);
  const revision = integer(body.revision, 0);
  const tiers = parseTiers(body.rows);
  const ids = Object.values(tiers).flat();
  if (typeof body.shared !== "boolean" || (body.shared && !ids.length)) invalid();
  const args = [userId, scope.season, scope.patch, scope.modeId, JSON.stringify(tiers)];
  let result;
  // Revocation must work even when the season changed or catalog data is offline.
  if (revision && !body.shared) {
    result = await db.$client.query(`UPDATE public.community_tiers SET share_id=NULL,revision=revision+1
      WHERE user_id=$1 AND season=$2 AND patch=$3 AND mode_id=$4 AND tiers=$5::jsonb
      AND revision=$6 AND share_id IS NOT NULL RETURNING ${tierFields}`, [...args,revision]);
    if (result.rowCount) return {scope,...result.rows[0]};
  }
  if (!isCurrent(scope)) throw new CommunityError(409,"SCOPE_CHANGED");
  await validateCatalog(scope, ids);
  const values = [...args, body.shared ? randomUUID() : null];
  result = revision === 0
    ? await db.$client.query(`INSERT INTO public.community_tiers(user_id,season,patch,mode_id,tiers,share_id)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING ${tierFields}`, values)
    : await db.$client.query(`UPDATE public.community_tiers SET tiers=$5,share_id=$6,revision=revision+1
        WHERE user_id=$1 AND season=$2 AND patch=$3 AND mode_id=$4 AND revision=$7
        RETURNING ${tierFields}`, [...values,revision]);
  if (!result.rowCount) throw new CommunityError(409,"REVISION_CONFLICT");
  return { scope, ...result.rows[0] };
}
