-- =============================================================================
-- 0021_smart_notifications_and_personal_rank.sql
-- Enhances existing public.notification_campaigns & public.notifications with:
--   - Automatic expiry (default 24h, presets, custom duration)
--   - Scheduled auto-publish & expired cleanup functions (+ pg_cron if enabled)
--   - Types, priorities, multi-student & admin-only targeting
--   - Tightened RLS + student tamper-protection trigger
-- Also adds public-safe get_my_leaderboard_position() RPC reusing the exact
-- same ranking & override rules as get_leaderboard() (0014).
-- Additive & idempotent: never deletes or resets existing student records.
-- Target Supabase Project: ihsfuvirywtocqfuqqal
-- =============================================================================

-- 1. Enhance notification_campaigns
ALTER TABLE public.notification_campaigns
  ADD COLUMN IF NOT EXISTS notification_type TEXT NOT NULL DEFAULT 'announcement',
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS target_user_ids UUID[] NOT NULL DEFAULT '{}'::UUID[],
  ADD COLUMN IF NOT EXISTS expiry_preset TEXT NOT NULL DEFAULT '24h',
  ADD COLUMN IF NOT EXISTS expiry_duration_hours INTEGER NOT NULL DEFAULT 24,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

-- Backfill expires_at for legacy sent campaigns safely if null (does not touch active ones unexpectedly)
UPDATE public.notification_campaigns
SET expiry_duration_hours = GREATEST(1, COALESCE(expiry_duration_hours, 24))
WHERE expiry_duration_hours IS NULL OR expiry_duration_hours <= 0;

-- Update CHECK constraints safely to allow new scopes/statuses/priorities
ALTER TABLE public.notification_campaigns DROP CONSTRAINT IF EXISTS notification_campaigns_target_scope_check;
ALTER TABLE public.notification_campaigns
  ADD CONSTRAINT notification_campaigns_target_scope_check
  CHECK (target_scope IN ('all', 'course', 'batch', 'user', 'selected_users', 'admin_only'));

ALTER TABLE public.notification_campaigns DROP CONSTRAINT IF EXISTS notification_campaigns_status_check;
ALTER TABLE public.notification_campaigns
  ADD CONSTRAINT notification_campaigns_status_check
  CHECK (status IN ('draft', 'scheduled', 'sent', 'failed', 'expired', 'inactive'));

ALTER TABLE public.notification_campaigns DROP CONSTRAINT IF EXISTS notification_campaigns_priority_check;
ALTER TABLE public.notification_campaigns
  ADD CONSTRAINT notification_campaigns_priority_check
  CHECK (priority IN ('normal', 'important', 'urgent'));

ALTER TABLE public.notification_campaigns DROP CONSTRAINT IF EXISTS notification_campaigns_expiry_hours_check;
ALTER TABLE public.notification_campaigns
  ADD CONSTRAINT notification_campaigns_expiry_hours_check
  CHECK (expiry_duration_hours > 0 AND expiry_duration_hours <= 8760);

-- 2. Enhance notifications (user inbox rows)
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS campaign_id UUID REFERENCES public.notification_campaigns(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_priority_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_priority_check
  CHECK (priority IN ('normal', 'important', 'urgent'));

-- 3. Performance Indexes
CREATE INDEX IF NOT EXISTS idx_notifications_active_lookup
  ON public.notifications (user_id, is_active, expires_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_expires_at
  ON public.notifications (expires_at)
  WHERE expires_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_campaign_read
  ON public.notifications (campaign_id, is_read)
  WHERE campaign_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notif_campaigns_status_sched
  ON public.notification_campaigns (status, scheduled_for, expires_at);

CREATE INDEX IF NOT EXISTS idx_notif_campaigns_type_priority
  ON public.notification_campaigns (notification_type, priority, created_at DESC);

-- 4. Prevent students from tampering with notification content, expiry, or publication timestamps
CREATE OR REPLACE FUNCTION public.prevent_student_notification_tampering()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_admin() THEN
    RETURN NEW;
  END IF;
  -- Non-admins may only update is_read and read_at on their own notification
  NEW.id := OLD.id;
  NEW.user_id := OLD.user_id;
  NEW.campaign_id := OLD.campaign_id;
  NEW.type := OLD.type;
  NEW.priority := OLD.priority;
  NEW.title := OLD.title;
  NEW.body := OLD.body;
  NEW.action_url := OLD.action_url;
  NEW.published_at := OLD.published_at;
  NEW.expires_at := OLD.expires_at;
  NEW.is_active := OLD.is_active;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_notification_student_update ON public.notifications;
CREATE TRIGGER trg_guard_notification_student_update
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.prevent_student_notification_tampering();

-- 5. Tightened Row Level Security on notifications & notification_campaigns
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_campaigns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notifications_admin_all" ON public.notifications;
CREATE POLICY "notifications_admin_all" ON public.notifications FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "notifications_own" ON public.notifications;
CREATE POLICY "notifications_own" ON public.notifications FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    AND is_active = TRUE
    AND (expires_at IS NULL OR expires_at > NOW())
    AND published_at <= NOW()
  );

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own" ON public.notifications FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid()
    AND is_active = TRUE
    AND (expires_at IS NULL OR expires_at > NOW())
  )
  WITH CHECK (
    user_id = auth.uid()
    AND is_active = TRUE
    AND (expires_at IS NULL OR expires_at > NOW())
  );

DROP POLICY IF EXISTS "notif_campaigns_admin_all" ON public.notification_campaigns;
CREATE POLICY "notif_campaigns_admin_all" ON public.notification_campaigns FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6. Scheduled Notification Auto-Publisher
CREATE OR REPLACE FUNCTION public.publish_due_scheduled_notifications()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_camp RECORD;
  v_recipients UUID[];
  v_pub_at TIMESTAMPTZ;
  v_exp_at TIMESTAMPTZ;
  v_published_count INTEGER := 0;
BEGIN
  FOR v_camp IN
    SELECT *
    FROM public.notification_campaigns
    WHERE status = 'scheduled'
      AND is_active = TRUE
      AND scheduled_for IS NOT NULL
      AND scheduled_for <= NOW()
    FOR UPDATE SKIP LOCKED
  LOOP
    v_pub_at := NOW();
    v_exp_at := v_pub_at + make_interval(hours => GREATEST(1, COALESCE(v_camp.expiry_duration_hours, 24)));
    v_recipients := ARRAY[]::UUID[];

    IF v_camp.target_scope = 'all' THEN
      SELECT ARRAY(
        SELECT DISTINCT p.id FROM public.profiles p
        WHERE p.is_active = TRUE AND COALESCE(p.status, 'active') NOT IN ('banned', 'deleted')
      ) INTO v_recipients;
    ELSIF v_camp.target_scope = 'course' AND v_camp.target_id IS NOT NULL THEN
      SELECT ARRAY(
        SELECT DISTINCT se.student_id FROM public.student_enrollments se
        WHERE se.course_id = v_camp.target_id
      ) INTO v_recipients;
    ELSIF v_camp.target_scope = 'batch' AND v_camp.target_id IS NOT NULL THEN
      SELECT ARRAY(
        SELECT DISTINCT se.student_id FROM public.student_enrollments se
        WHERE se.batch_id = v_camp.target_id
      ) INTO v_recipients;
    ELSIF v_camp.target_scope = 'user' AND v_camp.target_id IS NOT NULL THEN
      v_recipients := ARRAY[v_camp.target_id];
    ELSIF v_camp.target_scope = 'selected_users' AND COALESCE(array_length(v_camp.target_user_ids, 1), 0) > 0 THEN
      SELECT ARRAY(SELECT DISTINCT unnest(v_camp.target_user_ids)) INTO v_recipients;
    ELSIF v_camp.target_scope = 'admin_only' THEN
      SELECT ARRAY(
        SELECT DISTINCT ur.user_id FROM public.user_roles ur
        WHERE ur.role IN ('super_admin', 'admin')
      ) INTO v_recipients;
    END IF;

    IF COALESCE(array_length(v_recipients, 1), 0) > 0 THEN
      INSERT INTO public.notifications (
        user_id, campaign_id, type, priority, title, body, action_url, published_at, expires_at, is_active
      )
      SELECT
        uid,
        v_camp.id,
        COALESCE(v_camp.notification_type, 'announcement'),
        COALESCE(v_camp.priority, 'normal'),
        v_camp.title,
        v_camp.body,
        v_camp.action_url,
        v_pub_at,
        v_exp_at,
        TRUE
      FROM unnest(v_recipients) AS uid;
    END IF;

    UPDATE public.notification_campaigns
    SET status = 'sent',
        sent_at = v_pub_at,
        expires_at = v_exp_at,
        recipient_count = COALESCE(array_length(v_recipients, 1), 0)
    WHERE id = v_camp.id;

    v_published_count := v_published_count + 1;
  END LOOP;

  RETURN v_published_count;
END;
$$;

-- 7. Automatic Permanent Cleanup of Expired Notifications (never touches active rows!)
CREATE OR REPLACE FUNCTION public.cleanup_expired_notifications()
RETURNS TABLE (deleted_notifications BIGINT, marked_expired_campaigns BIGINT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_del BIGINT := 0;
  v_exp BIGINT := 0;
BEGIN
  DELETE FROM public.notifications
  WHERE expires_at IS NOT NULL AND expires_at <= NOW();
  GET DIAGNOSTICS v_del = ROW_COUNT;

  UPDATE public.notification_campaigns
  SET status = 'expired'
  WHERE status = 'sent'
    AND expires_at IS NOT NULL
    AND expires_at <= NOW();
  GET DIAGNOSTICS v_exp = ROW_COUNT;

  RETURN QUERY SELECT v_del, v_exp;
END;
$$;

GRANT EXECUTE ON FUNCTION public.publish_due_scheduled_notifications() TO service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_notifications() TO service_role;

-- 8. Optional pg_cron jobs (safe no-op if pg_cron extension is not yet enabled in Dashboard)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname IN ('ks_publish_scheduled_notifications', 'ks_cleanup_expired_notifications');

    PERFORM cron.schedule(
      'ks_publish_scheduled_notifications',
      '* * * * *',
      $job$SELECT public.publish_due_scheduled_notifications();$job$
    );

    PERFORM cron.schedule(
      'ks_cleanup_expired_notifications',
      '*/15 * * * *',
      $job$SELECT public.cleanup_expired_notifications();$job$
    );
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    NULL;
END $$;

-- 9. Personal Global Leaderboard Rank RPC (reuses EXACT 0014 scoring & tie-breakers!)
-- Works even when student is ranked #11, #25, #50, or lower.
-- Never downloads all rows to the client; never exposes private data.
CREATE OR REPLACE FUNCTION public.get_my_leaderboard_position(
  p_user_id UUID DEFAULT auth.uid(),
  p_scope TEXT DEFAULT 'global'
)
RETURNS TABLE (
  rank BIGINT,
  student_id UUID,
  full_name TEXT,
  avatar_url TEXT,
  total_points BIGINT,
  avg_exam_percentage NUMERIC,
  accepted_coding_count BIGINT,
  completed_assignments BIGINT,
  badge_count BIGINT,
  total_students BIGINT,
  students_above BIGINT,
  students_below BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Strict privacy: students may only query their own personal rank
  IF p_user_id IS NULL OR (p_user_id <> auth.uid() AND NOT public.is_admin()) THEN
    RAISE EXCEPTION 'Unauthorized leaderboard rank request';
  END IF;

  RETURN QUERY
  WITH eligible_students AS (
    SELECT p.id, p.full_name, p.avatar_url
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'student'
    WHERE p.is_active = TRUE
  ),
  pts AS (
    SELECT
      pt.student_id,
      COALESCE(SUM(pt.points), 0) AS total_points,
      MAX(pt.created_at) AS last_point_at
    FROM public.point_transactions pt
    WHERE (
      (p_scope = 'weekly' AND pt.created_at >= NOW() - INTERVAL '7 days')
      OR (p_scope = 'monthly' AND pt.created_at >= NOW() - INTERVAL '30 days')
      OR (p_scope = 'coding' AND pt.event_type IN ('correct_coding', 'coding_bonus'))
      OR (p_scope = 'practice' AND pt.event_type = 'practice_completion')
      OR p_scope NOT IN ('weekly', 'monthly', 'coding', 'practice')
    )
    GROUP BY pt.student_id
  ),
  exam_agg AS (
    SELECT er.student_id, ROUND(AVG(er.percentage), 2) AS avg_pct
    FROM public.exam_results er
    WHERE er.is_released = TRUE
    GROUP BY er.student_id
  ),
  coding_agg AS (
    SELECT cs.student_id, COUNT(DISTINCT cs.problem_id) AS accepted_cnt
    FROM public.coding_submissions cs
    WHERE cs.verdict = 'accepted'
    GROUP BY cs.student_id
  ),
  assign_agg AS (
    SELECT s.student_id, COUNT(*) AS done_cnt
    FROM public.assignment_submissions s
    WHERE s.status = 'approved'
    GROUP BY s.student_id
  ),
  badge_agg AS (
    SELECT sa.student_id, COUNT(*) AS cnt
    FROM public.student_achievements sa
    GROUP BY sa.student_id
  ),
  combined AS (
    SELECT
      es.id AS student_id,
      es.full_name,
      es.avatar_url,
      COALESCE(lmo.points_override, COALESCE(pts.total_points, 0))::bigint AS eff_points,
      COALESCE(lmo.avg_exam_percentage_override, COALESCE(exam_agg.avg_pct, 0)) AS eff_avg_pct,
      COALESCE(lmo.coding_solved_override, COALESCE(coding_agg.accepted_cnt, 0))::bigint AS eff_coding_cnt,
      COALESCE(assign_agg.done_cnt, 0)::bigint AS completed_assignments,
      COALESCE(badge_agg.cnt, 0)::bigint AS badge_count,
      COALESCE(pts.last_point_at, NOW()) AS last_point_at
    FROM eligible_students es
    LEFT JOIN pts ON pts.student_id = es.id
    LEFT JOIN exam_agg ON exam_agg.student_id = es.id
    LEFT JOIN coding_agg ON coding_agg.student_id = es.id
    LEFT JOIN assign_agg ON assign_agg.student_id = es.id
    LEFT JOIN badge_agg ON badge_agg.student_id = es.id
    LEFT JOIN public.leaderboard_metric_overrides lmo ON lmo.student_id = es.id
  ),
  ranked AS (
    SELECT
      ROW_NUMBER() OVER (
        ORDER BY
          c.eff_points DESC,
          c.eff_avg_pct DESC,
          c.eff_coding_cnt DESC,
          c.last_point_at ASC
      ) AS rank,
      c.student_id,
      c.full_name,
      c.avatar_url,
      c.eff_points AS total_points,
      c.eff_avg_pct AS avg_exam_percentage,
      c.eff_coding_cnt AS accepted_coding_count,
      c.completed_assignments,
      c.badge_count,
      COUNT(*) OVER () AS total_students
    FROM combined c
  )
  SELECT
    r.rank,
    r.student_id,
    r.full_name,
    r.avatar_url,
    r.total_points,
    r.avg_exam_percentage,
    r.accepted_coding_count,
    r.completed_assignments,
    r.badge_count,
    r.total_students,
    GREATEST(0, r.rank - 1) AS students_above,
    GREATEST(0, r.total_students - r.rank) AS students_below
  FROM ranked r
  WHERE r.student_id = p_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_leaderboard_position(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_leaderboard_position(UUID, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
