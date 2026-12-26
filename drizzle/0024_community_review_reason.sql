ALTER TABLE public.community_moderation_log
  ADD COLUMN reason text NOT NULL DEFAULT '',
  ADD COLUMN report_flags smallint NOT NULL DEFAULT 0 CHECK (report_flags BETWEEN 0 AND 15);
