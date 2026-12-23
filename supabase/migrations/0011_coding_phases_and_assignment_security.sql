-- =============================================================================
-- 0011_coding_phases_and_assignment_security.sql
-- Additive migration for:
--   1. Coding Phase Management (unlimited phases, enable/publish/order/soft-delete)
--   2. Coding Question enhancements (phase_id, sort_order, is_enabled, deleted_at)
--   3. Assignment enhancements (is_enabled, password protection hash, deleted_at)
-- Preserves all existing tables, rows, and RLS policies.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Coding Phases
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.coding_phases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  difficulty public.difficulty_level NOT NULL DEFAULT 'easy',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_coding_phases_order
  ON public.coding_phases(sort_order, created_at ASC)
  WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS trg_coding_phases_updated_at ON public.coding_phases;
CREATE TRIGGER trg_coding_phases_updated_at
  BEFORE UPDATE ON public.coding_phases
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.coding_phases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "coding_phases_read" ON public.coding_phases;
CREATE POLICY "coding_phases_read" ON public.coding_phases FOR SELECT
  USING (
    (is_published = TRUE AND is_enabled = TRUE AND deleted_at IS NULL)
    OR public.is_admin()
    OR public.has_role('instructor')
  );

DROP POLICY IF EXISTS "coding_phases_write" ON public.coding_phases;
CREATE POLICY "coding_phases_write" ON public.coding_phases FOR ALL
  USING (public.is_admin() OR public.has_role('instructor'))
  WITH CHECK (public.is_admin() OR public.has_role('instructor'));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.coding_phases TO authenticated;
GRANT ALL ON TABLE public.coding_phases TO service_role;

-- -----------------------------------------------------------------------------
-- 2. Coding Problems: phase link, ordering, enable/disable, soft delete
-- -----------------------------------------------------------------------------
ALTER TABLE public.coding_problems
  ADD COLUMN IF NOT EXISTS phase_id UUID REFERENCES public.coding_phases(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_coding_problems_phase_order
  ON public.coding_problems(phase_id, sort_order, created_at ASC)
  WHERE deleted_at IS NULL;

DROP POLICY IF EXISTS "coding_problems_read" ON public.coding_problems;
CREATE POLICY "coding_problems_read" ON public.coding_problems FOR SELECT
  USING (
    (
      is_published = TRUE
      AND is_enabled = TRUE
      AND deleted_at IS NULL
      AND (
        phase_id IS NULL
        OR EXISTS (
          SELECT 1 FROM public.coding_phases cp
          WHERE cp.id = coding_problems.phase_id
            AND cp.is_published = TRUE
            AND cp.is_enabled = TRUE
            AND cp.deleted_at IS NULL
        )
      )
    )
    OR public.is_admin()
    OR public.has_role('instructor')
  );

-- -----------------------------------------------------------------------------
-- 3. Assignments: enable/disable, salted password protection hash, soft delete
-- -----------------------------------------------------------------------------
ALTER TABLE public.assignments
  ADD COLUMN IF NOT EXISTS is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS password_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS access_password_hash TEXT,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_assignments_active_due
  ON public.assignments(due_date ASC)
  WHERE deleted_at IS NULL;

-- NOTE: Students must NEVER select access_password_hash directly via client SDK;
-- server-side queries explicitly omit it and verify passwords only inside
-- /api/assignments/[assignmentId]/unlock using timing-safe scrypt comparison.
DROP POLICY IF EXISTS "assignments_read" ON public.assignments;
CREATE POLICY "assignments_read" ON public.assignments FOR SELECT
  USING (
    public.is_instructor_for_course(course_id)
    OR (
      status = 'published'
      AND is_enabled = TRUE
      AND deleted_at IS NULL
      AND public.is_enrolled_in_course(course_id)
    )
  );

-- Allow admins/instructors to manage assignment_resources & assignment_grades
DROP POLICY IF EXISTS "assignment_resources_read" ON public.assignment_resources;
CREATE POLICY "assignment_resources_read" ON public.assignment_resources FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.id = assignment_resources.assignment_id
        AND (
          public.is_instructor_for_course(a.course_id)
          OR (
            a.status = 'published'
            AND a.is_enabled = TRUE
            AND a.deleted_at IS NULL
            AND public.is_enrolled_in_course(a.course_id)
          )
        )
    )
  );

-- Admin write policy for student_streaks (for audited admin streak adjustments)
DROP POLICY IF EXISTS "streaks_admin_write" ON public.student_streaks;
CREATE POLICY "streaks_admin_write" ON public.student_streaks FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Allow admins to manage coding_submissions reset cleanly via service role APIs
DROP POLICY IF EXISTS "coding_submissions_admin_delete" ON public.coding_submissions;
CREATE POLICY "coding_submissions_admin_delete" ON public.coding_submissions FOR DELETE
  USING (public.is_admin());

-- Reload PostgREST schema cache so new table/columns are available immediately
NOTIFY pgrst, 'reload schema';
