import { sql } from "drizzle-orm";
import { db } from "../db";
import type { battleLogs, battleTeamParticipants } from "../db/schema";

export type CompactLog = Omit<typeof battleLogs.$inferInsert, "battleDetail" | "id"> & { battleFingerprint: string };
export type CompactParticipant = Omit<typeof battleTeamParticipants.$inferInsert, "id">;

// Preserve the full fingerprint in a unique dictionary, rather than hashing it.
export function buildIdentityInsert(fingerprints: string[]) {
  return sql`
    INSERT INTO public.battle_identities (fingerprint)
    SELECT key FROM (
      SELECT DISTINCT value AS key FROM jsonb_array_elements_text(${JSON.stringify(fingerprints)}::jsonb)
    ) incoming
    WHERE NOT EXISTS (SELECT 1 FROM public.battle_identities existing WHERE existing.fingerprint = incoming.key)
    ORDER BY key
    ON CONFLICT (fingerprint) DO NOTHING
  `;
}

export function buildCompactLogInsert(rows: CompactLog[], key: "id" | "fingerprint" = "id") {
  const keyColumn = key === "id" ? sql`battle_id` : sql`battle_fingerprint`;
  const keyValue = key === "id" ? sql`i.id` : sql`r."battleFingerprint"`;
  const identities = key === "id" ? sql`LEFT JOIN public.battle_identities i ON i.fingerprint = r."battleFingerprint"` : sql.empty();
  return sql`
    INSERT INTO public.battle_logs (player_tag, battle_time, battle_timestamp, ${keyColumn},
      player_team_index, meta_perspective_only, mode, map, brawler_id, brawler_name,
      result, rank, trophy_change, battle_detail_json)
    SELECT r."playerTag", r."battleTime", r."battleTimestamp", ${keyValue},
      r."playerTeamIndex", r."metaPerspectiveOnly", r.mode, r.map, r."brawlerId", r."brawlerName",
      r.result, r.rank, r."trophyChange", r."battleDetailJson"
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(
      "playerTag" text, "battleTime" text, "battleTimestamp" timestamptz, "battleFingerprint" text,
      "playerTeamIndex" integer, "metaPerspectiveOnly" boolean, mode text, map text,
      "brawlerId" integer, "brawlerName" text, result text, rank integer,
      "trophyChange" integer, "battleDetailJson" jsonb)
    ${identities}
    ORDER BY r."playerTag", r."battleTime", ${keyValue}
    ON CONFLICT DO NOTHING
  `;
}

export function buildCompactParticipantInsert(rows: CompactParticipant[]) {
  // Group only identical match metadata. Preserve every participant, even
  // when different sources disagree on the map or timestamp of a match.
  type Player = Pick<CompactParticipant, "teamIndex" | "playerTag" | "brawlerId" | "brawlerName" | "result">;
  type Group = Pick<CompactParticipant, "battleTimestamp" | "mode" | "map"> & { fingerprint: string; players: Player[] };
  const groups = new Map<string, Group>();
  for (const { battleFingerprint: fingerprint, battleTimestamp, mode, map, ...player } of rows) {
    const key = JSON.stringify([fingerprint, battleTimestamp, mode, map]);
    const group = groups.get(key);
    if (group) group.players.push(player);
    else groups.set(key, { fingerprint, battleTimestamp, mode, map, players: [player] });
  }
  return sql`
    INSERT INTO public.battle_team_participants (battle_id, battle_timestamp, mode, map,
      team_index, player_tag, brawler_id, brawler_name, result)
    SELECT i.id, g."battleTimestamp", g.mode, g.map, r."teamIndex", r."playerTag",
      r."brawlerId", r."brawlerName", r.result
    FROM jsonb_to_recordset(${JSON.stringify([...groups.values()])}::jsonb) AS g(
      fingerprint text, "battleTimestamp" timestamptz, mode text, map text, players jsonb)
    LEFT JOIN public.battle_identities i ON i.fingerprint = g.fingerprint
    CROSS JOIN LATERAL jsonb_to_recordset(g.players) AS r(
      "teamIndex" integer, "playerTag" text, "brawlerId" integer, "brawlerName" text, result text)
    ORDER BY i.id, r."teamIndex", r."playerTag"
    ON CONFLICT DO NOTHING
  `;
}

export async function insertCompactBattleBatch(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], logs: CompactLog[], participants: CompactParticipant[]) {
  if (!logs.length) return;
  const fingerprints = [...new Set([...logs, ...participants].map(row => row.battleFingerprint))];
  // A missing dictionary entry fails NOT NULL; never silently skip it.
  // Commit the identity, logs and participants together, without fallback.
  await tx.execute(buildIdentityInsert(fingerprints));
  // A separate statement gets a fresh READ COMMITTED snapshot after a
  // conflicting writer commits. Both inserts only depend on the dictionary.
  const writeLogs = buildCompactLogInsert(logs);
  await tx.execute(participants.length
    ? sql`WITH saved_logs AS (${writeLogs}) ${buildCompactParticipantInsert(participants)}`
    : writeLogs);
}

export async function saveCompactBattleBatch(logs: CompactLog[], participants: CompactParticipant[]) {
  if (!logs.length) return;
  await db.transaction(tx => insertCompactBattleBatch(tx, logs, participants));
}
