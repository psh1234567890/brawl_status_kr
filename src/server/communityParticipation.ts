import "server-only";
import { db } from "../db";
import { numberLocales, type Locale } from "../i18n/config";
import { translateBrawlerName, translateGearName, translateModeName } from "../utils/brawlTranslations";
import type { RatingScope } from "../utils/communityParticipation";
import { readScope } from "./communityRatings";
import { brawlerCatalog, modeCatalog } from "./detailCatalog";
import { assertMetaSnapshotFresh, META_WINDOW_DAYS, MINIMUM_META_PLAYS } from "./metaStats";

const gears = ["Speed", "Health", "Damage", "Vision", "Shield", "Reload Speed", "Super Charge",
  "Thicc Head", "Talk to the Hand", "Enduring Toxins", "Sticky Spikes", "Lingering Smoke", "Exhausting Storm",
  "Sticky Oil", "Pet Power", "Quadruplets", "Super Turret", "Gadget Cooldown", "Bat Storm"];

export async function participationOptions(locale: Locale, owner?: string) {
  const current = readScope(new URLSearchParams("modeId=0"));
  const [brawlers, modes, history] = await Promise.all([
    brawlerCatalog.read().catch(() => null), modeCatalog.read().catch(() => null),
    db.$client.query<RatingScope>(`
      SELECT DISTINCT season,patch,mode_id AS "modeId" FROM public.community_ratings
      WHERE (season,patch) <> ($1,$2)
      UNION SELECT season,patch,mode_id FROM public.community_tiers WHERE user_id=$3
      ORDER BY season DESC, patch DESC, "modeId"`, [current.season, current.patch, owner ?? null]),
  ]);
  return { current, history: history.rows,
    modes: Array.from(modes?.byId.values() ?? [], m => ({ id: m.id, name: translateModeName(m.name, locale) })),
    brawlers: Array.from(brawlers?.byId.values() ?? [], b => ({ id: b.id, name: translateBrawlerName(b.name, locale) })),
    gears: gears.map((name, i) => ({ id: 62000000 + i, name: translateGearName(62000000 + i, name, locale) })) };
}

// Optional independent sample, never substituted for ratings or for historical scopes.
export async function participationStats(modeId: number, locale: Locale) {
  const mode = modeId ? (await modeCatalog.read()).byId.get(String(modeId)) : null;
  const key = mode?.scHash || mode?.hash || mode?.name;
  if (modeId && !key) return [];
  const { rows } = await db.$client.query<{ brawlerId: number; samples: number; wins: number; refreshed: string }>(`
    SELECT brawler_id AS "brawlerId", sum(plays)::int AS samples, sum(wins)::int AS wins,
      min(refreshed_at)::text AS refreshed FROM analytics_private.meta_brawler_quality_snapshot
    WHERE plays >= $1 AND brawler_id IS NOT NULL AND
      ($2::text IS NULL OR regexp_replace(lower(mode),'[^a-z0-9]','','g') = $2)
    GROUP BY brawler_id`, [MINIMUM_META_PLAYS, key?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? null]);
  const format = new Intl.DateTimeFormat(numberLocales[locale], { timeZone: "Asia/Seoul", dateStyle: "medium" });
  return rows.map(row => {
    assertMetaSnapshotFresh(row.refreshed);
    const end = Date.parse(row.refreshed);
    const winRate = 100 * row.wins / row.samples;
    // Fixed bands describe observed win rate only. Never infer a tier from a handful of plays.
    const tier = row.samples < 20 ? null : winRate >= 60 ? "S" : winRate >= 55 ? "A"
      : winRate >= 50 ? "B" : winRate >= 45 ? "C" : "D";
    return { brawlerId: row.brawlerId, modeId, samples: row.samples, winRate, tier,
      period: format.formatRange(end - META_WINDOW_DAYS * 86400000, end) };
  });
}
