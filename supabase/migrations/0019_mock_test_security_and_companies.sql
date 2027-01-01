-- =============================================================================
-- 0019_mock_test_security_and_companies.sql
-- Adds configurable companies, optional hashed password protection, and
-- optional/mandatory fullscreen settings to the Mock Test Center.
-- Run AFTER 0018_mock_test_center.sql in project ihsfuvirywtocqfuqqal.
-- Additive only: never deletes or alters existing records.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.mock_test_companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE CHECK (char_length(trim(name)) >= 2),
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  logo_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.mock_test_companies (name, slug, description, sort_order) VALUES
  ('TCS', 'tcs', 'TCS NQT & National Qualifier placement assessments.', 1),
  ('Infosys', 'infosys', 'Infosys Systems Engineer, DSE & SP mock tests.', 2),
  ('Wipro', 'wipro', 'Wipro NLTH / Elite fresher placement mocks.', 3),
  ('Capgemini', 'capgemini', 'Capgemini Exceller pseudocode & coding tests.', 4),
  ('Accenture', 'accenture', 'Accenture ASE cognitive, technical & coding mocks.', 5),
  ('Cognizant', 'cognizant', 'Cognizant GenC / GenC Next placement assessments.', 6),
  ('Tech Mahindra', 'tech-mahindra', 'Tech Mahindra aptitude, essay & technical mocks.', 7)
ON CONFLICT (slug) DO NOTHING;

ALTER TABLE public.mock_tests
  ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES public.mock_test_companies(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS password_protected BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS access_password_hash TEXT,
  ADD COLUMN IF NOT EXISTS fullscreen_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS fullscreen_mandatory BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_mock_tests_company_id ON public.mock_tests (company_id) WHERE company_id IS NOT NULL;

ALTER TABLE public.mock_test_companies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mt_companies_admin_all" ON public.mock_test_companies;
CREATE POLICY "mt_companies_admin_all" ON public.mock_test_companies FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "mt_companies_read" ON public.mock_test_companies;
CREATE POLICY "mt_companies_read" ON public.mock_test_companies FOR SELECT
  TO authenticated USING (is_active = TRUE);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.mock_test_companies TO authenticated;
GRANT ALL ON TABLE public.mock_test_companies TO service_role;

NOTIFY pgrst, 'reload schema';
