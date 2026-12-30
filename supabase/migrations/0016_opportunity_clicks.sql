-- =============================================================================
-- 0016_opportunity_clicks.sql
-- Tracks member clicks (Register Now, Apply Now, Source, View Details) on
-- opportunities so admins can see total and unique member click counts.
-- Additive only: never modifies or deletes existing data.
-- =============================================================================

ALTER TABLE public.opportunities
  ADD COLUMN IF NOT EXISTS clicks_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unique_clicks_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.opportunity_clicks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  click_type TEXT NOT NULL DEFAULT 'apply' CHECK (
    click_type IN ('apply', 'register', 'source', 'details')
  ),
  clicked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_opportunity_clicks_opp_time
  ON public.opportunity_clicks (opportunity_id, clicked_at DESC);

CREATE INDEX IF NOT EXISTS idx_opportunity_clicks_opp_user
  ON public.opportunity_clicks (opportunity_id, user_id)
  WHERE user_id IS NOT NULL;

ALTER TABLE public.opportunity_clicks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "opp_clicks_admin_read" ON public.opportunity_clicks;
CREATE POLICY "opp_clicks_admin_read" ON public.opportunity_clicks FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "opp_clicks_auth_insert" ON public.opportunity_clicks;
CREATE POLICY "opp_clicks_auth_insert" ON public.opportunity_clicks FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT ON TABLE public.opportunity_clicks TO authenticated;
GRANT ALL ON TABLE public.opportunity_clicks TO service_role;

-- Atomic server-side helper to record a click and keep counters exact
CREATE OR REPLACE FUNCTION public.record_opportunity_click(
  p_opportunity_id UUID,
  p_user_id UUID,
  p_click_type TEXT DEFAULT 'apply'
)
RETURNS TABLE (clicks_count INTEGER, unique_clicks_count INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total INTEGER;
  v_unique INTEGER;
BEGIN
  INSERT INTO public.opportunity_clicks (opportunity_id, user_id, click_type)
  VALUES (p_opportunity_id, p_user_id, p_click_type);

  SELECT
    COUNT(*)::INTEGER,
    COUNT(DISTINCT user_id)::INTEGER
  INTO v_total, v_unique
  FROM public.opportunity_clicks
  WHERE opportunity_id = p_opportunity_id
    AND click_type IN ('apply', 'register');

  UPDATE public.opportunities
  SET
    clicks_count = v_total,
    unique_clicks_count = v_unique
  WHERE id = p_opportunity_id;

  RETURN QUERY SELECT v_total, v_unique;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_opportunity_click(UUID, UUID, TEXT) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
