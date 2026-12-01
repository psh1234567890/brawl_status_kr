-- Run through the staged compaction operator. VACUUM FULL must run separately.
DO $target$
BEGIN
  IF NOT (current_database() ~ '_test$' AND inet_server_addr() IS NULL)
    AND current_setting('brawloop.compaction_phase', true) IS DISTINCT FROM 'drop-duplicate-json'
  THEN
    RAISE EXCEPTION 'Run through the staged compaction operator';
  END IF;
END $target$;

SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '90s';
LOCK TABLE public.battle_logs IN ACCESS EXCLUSIVE MODE;

DO $check$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.battle_logs
    WHERE battle_fingerprint IS NULL OR battle_detail_json IS NULL OR
      CASE WHEN pg_input_is_valid(battle_detail, 'jsonb')
        THEN battle_detail::jsonb IS DISTINCT FROM battle_detail_json
        ELSE true
      END
  ) THEN
    RAISE EXCEPTION 'Battle detail cannot be represented losslessly by the existing JSONB';
  END IF;
END $check$;

ALTER TABLE public.battle_logs
  ALTER COLUMN battle_detail_json SET NOT NULL,
  DROP COLUMN battle_detail RESTRICT;
