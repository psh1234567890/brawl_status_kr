// Fixed identifiers only; never interpolate values from a connection or manifest.
export async function inspectBattleLayout(client) {
  const { rows: [row] } = await client.query(`
    SELECT to_regclass('public.battle_identities') IS NOT NULL AS dictionary,
      EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.battle_logs')
        AND attname='battle_id' AND NOT attisdropped) AS log_id,
      EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.battle_team_participants')
        AND attname='battle_id' AND NOT attisdropped) AS participant_id,
      EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.battle_logs')
        AND attname='battle_fingerprint' AND NOT attisdropped) AS log_legacy,
      EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.battle_team_participants')
        AND attname='battle_fingerprint' AND NOT attisdropped) AS participant_legacy,
      EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.battle_logs')
        AND attname='battle_detail' AND atttypid='text'::regtype AND NOT attisdropped) AS raw_json,
      EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.battle_logs')
        AND attname='battle_detail_json' AND atttypid='jsonb'::regtype AND NOT attisdropped) AS jsonb
  `);
  if (row.dictionary && row.log_id && row.participant_id && !row.log_legacy && !row.participant_legacy && !row.raw_json && row.jsonb) {
    return { name: "compact-v1", key: "battle_id" };
  }
  if (row.jsonb && !row.dictionary && !row.log_id && !row.participant_id && row.log_legacy && row.participant_legacy) {
    return { name: row.raw_json ? "legacy" : "legacy-jsonb", key: "battle_fingerprint" };
  }
  throw new Error("Unknown or partially migrated battle schema; refuse backup/check/restore.");
}

export async function inspectBattleRows(client) {
  const layout = await inspectBattleLayout(client);
  const { rows: [counts] } = await client.query(`
    SELECT count(*)::int AS total,
      count(*) FILTER (WHERE ${layout.key} IS NULL)::int AS missing_fingerprint,
      count(*) FILTER (WHERE battle_timestamp IS NULL)::int AS missing_timestamp,
      count(*) FILTER (WHERE battle_detail_json IS NULL)::int AS missing_json
    FROM public.battle_logs
  `);
  const { rows: [participants] } = await client.query("SELECT count(*)::int AS total FROM public.battle_team_participants");
  const identities = layout.name === "compact-v1"
    ? (await client.query("SELECT count(*)::int AS total FROM public.battle_identities")).rows[0].total
    : null;
  if (layout.name === "compact-v1") {
    const { rows: [orphans] } = await client.query(`
      SELECT (SELECT count(*) FROM public.battle_logs l LEFT JOIN public.battle_identities i ON i.id=l.battle_id WHERE i.id IS NULL)
           + (SELECT count(*) FROM public.battle_team_participants p LEFT JOIN public.battle_identities i ON i.id=p.battle_id WHERE i.id IS NULL) AS total
    `);
    if (Number(orphans.total) !== 0) throw new Error("Compact battle storage has orphan rows");
  }
  return { layout: layout.name, counts, participants: participants.total, identities };
}

export async function inspectBattleIndexes(client) {
  const { rows } = await client.query(`
    SELECT tablename,indexname FROM pg_indexes WHERE schemaname='public'
      AND tablename IN ('battle_logs','battle_team_participants','battle_identities')
      ORDER BY tablename,indexname
  `);
  return rows.map(row => row.tablename + "." + row.indexname);
}
