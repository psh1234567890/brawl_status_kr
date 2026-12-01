import { sql } from "drizzle-orm";
import { db } from "../db";

export type BattleStorageLayout = "legacy" | "legacy-jsonb" | "compact-v1";
export type BattleStorageMode = BattleStorageLayout | "auto";
type BattleTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Production reads the committed schema, while tests and legacy local builds
// retain their explicit compatibility mode.
export function getBattleStorageLayout(env: Record<string, string | undefined> = process.env): BattleStorageMode {
  const layout = env.BRAWLOOP_BATTLE_STORAGE_LAYOUT;
  if (!layout) return env.NODE_ENV === "production" ? "auto" : "legacy";
  if (layout === "legacy" || layout === "legacy-jsonb" || layout === "compact-v1" || layout === "auto") return layout;
  throw new Error("Invalid BRAWLOOP_BATTLE_STORAGE_LAYOUT");
}

export async function withDetectedBattleStorage<T>(write: boolean,
  operation: (tx: BattleTransaction, layout: BattleStorageLayout) => Promise<T>): Promise<T> {
  return db.transaction(async tx => {
    // Keep the schema stable from discovery through the final statement.
    // The migration acquires both tables in the same order.
    await tx.execute(write
      ? sql`LOCK TABLE public.battle_logs, public.battle_team_participants IN ROW EXCLUSIVE MODE`
      : sql`LOCK TABLE public.battle_logs, public.battle_team_participants IN ACCESS SHARE MODE`);
    const result = await tx.execute<{
      dictionary: boolean; log_id: boolean; participant_id: boolean;
      log_legacy: boolean; participant_legacy: boolean; raw_json: boolean; jsonb: boolean;
    }>(sql`
      SELECT to_regclass('public.battle_identities') IS NOT NULL AS dictionary,
        EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='public.battle_logs'::regclass
          AND attname='battle_id' AND NOT attisdropped) AS log_id,
        EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='public.battle_team_participants'::regclass
          AND attname='battle_id' AND NOT attisdropped) AS participant_id,
        EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='public.battle_logs'::regclass
          AND attname='battle_fingerprint' AND NOT attisdropped) AS log_legacy,
        EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='public.battle_team_participants'::regclass
          AND attname='battle_fingerprint' AND NOT attisdropped) AS participant_legacy,
        EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='public.battle_logs'::regclass
          AND attname='battle_detail' AND atttypid='text'::regtype AND NOT attisdropped) AS raw_json,
        EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='public.battle_logs'::regclass
          AND attname='battle_detail_json' AND atttypid='jsonb'::regtype AND NOT attisdropped) AS jsonb
    `);
    const row = result.rows[0];
    if (row?.dictionary && row.log_id && row.participant_id && !row.log_legacy && !row.participant_legacy && !row.raw_json && row.jsonb) {
      return operation(tx, "compact-v1");
    }
    if (row?.jsonb && !row.dictionary && !row.log_id && !row.participant_id && row.log_legacy && row.participant_legacy) {
      return operation(tx, row.raw_json ? "legacy" : "legacy-jsonb");
    }
    throw new Error("Unknown or partially migrated battle schema");
  });
}
