-- =============================================================================
-- 0015_opportunities.sql
-- Opportunities module (Jobs, Off-campus drives, Internships, Hackathons,
-- Coding contests, Workshops, Events, Scholarships, Training & Placement)
-- + safe additive performance indexes on high-traffic dashboard tables.
-- Never drops, truncates, or modifies existing records.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.opportunities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_ref TEXT UNIQUE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
  company_name TEXT NOT NULL CHECK (char_length(trim(company_name)) >= 2),
  category TEXT NOT NULL CHECK (
    category IN (
      'job',
      'off_campus_drive',
      'internship',
      'hackathon',
      'coding_competition',
      'coding_contest',
      'workshop',
      'technical_event',
      'scholarship',
      'training_placement'
    )
  ),
  description TEXT NOT NULL DEFAULT '',
  eligibility TEXT,
  required_skills TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  qualification TEXT,
  graduation_batch TEXT,
  location TEXT,
  work_mode TEXT NOT NULL DEFAULT 'remote' CHECK (
    work_mode IN ('remote', 'hybrid', 'on_site')
  ),
  salary_stipend TEXT,
  application_url TEXT,
  source_url TEXT,
  registration_start_date TIMESTAMPTZ,
  application_deadline TIMESTAMPTZ,
  event_date TIMESTAMPTZ,
  logo_url TEXT,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (
    status IN ('open', 'upcoming', 'closing_soon', 'pending_verification', 'expired', 'closed')
  ),
  last_verified_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast filtering, sorting, and pagination
CREATE INDEX IF NOT EXISTS idx_opportunities_public_list
  ON public.opportunities (is_published, is_enabled, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_opportunities_category
  ON public.opportunities (category);

CREATE INDEX IF NOT EXISTS idx_opportunities_work_mode
  ON public.opportunities (work_mode);

CREATE INDEX IF NOT EXISTS idx_opportunities_deadline
  ON public.opportunities (application_deadline ASC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_opportunities_event_date
  ON public.opportunities (event_date ASC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_opportunities_featured
  ON public.opportunities (is_featured DESC, created_at DESC)
  WHERE is_published = TRUE AND is_enabled = TRUE;

CREATE INDEX IF NOT EXISTS idx_opportunities_skills
  ON public.opportunities USING GIN (required_skills);

DROP TRIGGER IF EXISTS trg_opportunities_updated_at ON public.opportunities;
CREATE TRIGGER trg_opportunities_updated_at
  BEFORE UPDATE ON public.opportunities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Row Level Security
ALTER TABLE public.opportunities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "opportunities_admin_all" ON public.opportunities;
CREATE POLICY "opportunities_admin_all" ON public.opportunities FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "opportunities_student_read" ON public.opportunities;
CREATE POLICY "opportunities_student_read" ON public.opportunities FOR SELECT
  TO authenticated
  USING (is_published = TRUE AND is_enabled = TRUE);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.opportunities TO authenticated;
GRANT ALL ON TABLE public.opportunities TO service_role;

-- =============================================================================
-- Safe, idempotent seed of researched opportunities (verified 30 Dec 2026)
-- ON CONFLICT (external_ref) DO NOTHING ensures admin edits are never overwritten.
-- =============================================================================
INSERT INTO public.opportunities (
  external_ref,
  title,
  company_name,
  category,
  description,
  eligibility,
  required_skills,
  qualification,
  graduation_batch,
  location,
  work_mode,
  salary_stipend,
  application_url,
  source_url,
  registration_start_date,
  application_deadline,
  event_date,
  is_featured,
  is_verified,
  is_published,
  is_enabled,
  status,
  last_verified_at
)
VALUES
  (
    'seed-hackcelerate-27',
    'HackCelerate ''27',
    'Developer Students Club – SRM IST Ramapuram',
    'hackathon',
    '24-hour national-level offline hackathon in association with the Department of Cloud Computing and Big Data Analytics. Tracks include Web3, Healthcare, Hardware & IoT, Environment & Sustainability, Fintech, and Open Innovation. Team size: 2–4 members. Participation fee: Free.',
    'Open to college students. Team size: 2–4 members. Free registration.',
    ARRAY['Web3', 'Healthcare', 'Hardware & IoT', 'Fintech', 'Sustainability', 'Open Innovation'],
    'Undergraduate / Postgraduate Students',
    'All Batches',
    'SRM IST Ramapuram, Chennai, Tamil Nadu',
    'on_site',
    '₹1,00,000+ Prize Pool',
    'https://hackcelerate27.devfolio.co/',
    'https://hackcelerate27.devfolio.co/',
    NULL,
    '2027-01-29T00:00:00+05:30',
    '2027-01-29T09:00:00+05:30',
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    'open',
    '2026-12-30T17:00:00+05:30'
  ),
  (
    'seed-coderave-2-0',
    'CODERAVE 2.0',
    'Internwell SLIET Club',
    'hackathon',
    'National-level hybrid hackathon (Online track open to students across India; Offline track at SLIET campus). Themes: Software Development, Web Development, AI/ML, and Open Source. Registration runs 1–15 January 2027; PPT pitch round and 24-hour hackathon run 13–14 February 2027.',
    'Students across India (Online track). Teams typically 3–6 members; verify team composition rules on the official portal.',
    ARRAY['Software Development', 'Web Development', 'AI/ML', 'Open Source'],
    'Undergraduate / Postgraduate Students',
    'All Batches',
    'Online (All India) / SLIET Longowal, Punjab',
    'hybrid',
    NULL,
    'https://coderave.in/',
    'https://coderave.in/',
    '2027-01-01T00:00:00+05:30',
    '2027-01-15T23:59:00+05:30',
    '2027-02-13T17:00:00+05:30',
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    'upcoming',
    '2026-12-30T17:00:00+05:30'
  ),
  (
    'seed-novathon-2027',
    'NOVATHON 2027',
    'Kernn AI',
    'hackathon',
    'Listed as a 2-day offline hackathon in Hyderabad (27–28 February 2027, team size 3–5). Priority waitlist / registrations opening soon. Kept pending official verification before publishing to students.',
    'Pending official confirmation. Listed team size: 3–5 members.',
    ARRAY['Hackathon', 'AI', 'Software Engineering'],
    'Pending Verification',
    NULL,
    'Hyderabad, Telangana',
    'on_site',
    NULL,
    'https://novathon.kernn.ai/',
    'https://novathon.kernn.ai/',
    NULL,
    NULL,
    '2027-02-27T09:00:00+05:30',
    FALSE,
    FALSE,
    FALSE,
    TRUE,
    'pending_verification',
    NULL
  ),
  (
    'seed-proofpoint-r15075',
    'AI Research Intern (R15075)',
    'Proofpoint',
    'internship',
    'Full-time internship in Hyderabad focused on agentic AI techniques, multi-agent systems, and tool-using LLMs for production cybersecurity workflows. Verified active on Proofpoint''s Workday portal (search Requisition ID R15075 on the official Proofpoint Careers page).',
    'Currently pursuing a Bachelor''s, Master''s, or Ph.D. in Artificial Intelligence, Computer Science, Software Engineering, or related technical field.',
    ARRAY['AI', 'Machine Learning', 'LLMs', 'AI Agents', 'Software Engineering'],
    'B.Tech / M.Tech / Ph.D. (Pursuing)',
    'Current Students',
    'Hyderabad, Telangana, India',
    'on_site',
    NULL,
    'https://www.proofpoint.com/us/company/careers',
    'https://codembs.com/careers/proofpoint-ai-research-intern-hyderabad-r15075',
    NULL,
    '2027-04-01T23:59:00+05:30',
    NULL,
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    'open',
    '2026-12-30T17:00:00+05:30'
  ),
  (
    'seed-byteridge-bspl-21577',
    'Software Development Engineer – Freshers (BSPL-21577)',
    'Byteridge',
    'job',
    'Full-time fresher SDE role in Hyderabad (Hybrid). Build real-world client software using modern engineering stacks and AI-assisted development workflows. Search job code BSPL-21577 on the official Byteridge Careers portal.',
    'B.Tech 2026 batch from CSE, IT, ECE, EEE, or other engineering streams with strong core Computer Science coursework.',
    ARRAY['DSA', 'OOP', 'SQL', 'Git', 'REST APIs', 'Java', 'Python', 'React'],
    'B.Tech',
    '2026',
    'Hyderabad, Telangana, India',
    'hybrid',
    NULL,
    'https://byteridge.com/careers/',
    'https://codembs.com/careers/byteridge-software-development-engineer-freshers-hyderabad',
    NULL,
    '2027-02-28T23:59:00+05:30',
    NULL,
    TRUE,
    TRUE,
    TRUE,
    TRUE,
    'open',
    '2026-12-30T17:00:00+05:30'
  ),
  (
    'seed-infosys-se-2027',
    'Systems Engineer (2027 Batch)',
    'Infosys',
    'off_campus_drive',
    'Infosys Systems Engineer hiring track for the 2027 graduating batch. Registrations for 2027 drives are primarily coordinated via official college Training & Placement cells and Infosys Careers. Marked pending verification until a direct official registration form URL is confirmed.',
    '2027 graduates meeting official qualification and academic criteria (check college T&P cell / official careers portal).',
    ARRAY['Programming Fundamentals', 'DSA', 'OOP', 'DBMS', 'SQL'],
    'B.Tech / B.E. / M.Tech / MCA',
    '2027',
    'Across India',
    'on_site',
    NULL,
    'https://www.infosys.com/careers/',
    'https://codembs.com/careers/infosys-systems-engineer-2027-batch-registration',
    NULL,
    NULL,
    NULL,
    FALSE,
    FALSE,
    FALSE,
    TRUE,
    'pending_verification',
    NULL
  )
ON CONFLICT (external_ref) DO NOTHING;

-- =============================================================================
-- Additive performance indexes for existing high-traffic queries
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_coding_submissions_student_submitted
  ON public.coding_submissions (student_id, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_coding_submissions_student_verdict
  ON public.coding_submissions (student_id, verdict);

CREATE INDEX IF NOT EXISTS idx_exam_attempts_student_started
  ON public.exam_attempts (student_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_practice_attempts_student_started
  ON public.practice_attempts (student_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_lesson_progress_student_completed
  ON public.lesson_progress (student_id, is_completed, completed_at DESC);

CREATE INDEX IF NOT EXISTS idx_assignment_submissions_student_submitted
  ON public.assignment_submissions (student_id, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_sql_submissions_student_submitted
  ON public.sql_submissions (student_id, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_exam_results_student_released
  ON public.exam_results (student_id, is_released, calculated_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON public.notifications (user_id, created_at DESC);

NOTIFY pgrst, 'reload schema';
