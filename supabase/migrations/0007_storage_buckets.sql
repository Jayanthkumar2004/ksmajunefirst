-- =============================================================================
-- 0007_storage_buckets.sql
-- Storage buckets, MIME/size restrictions, and RLS storage policies
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('profile-images', 'profile-images', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('course-thumbnails', 'course-thumbnails', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('learning-materials', 'learning-materials', FALSE, 52428800, ARRAY['application/pdf', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'image/jpeg', 'image/png', 'image/webp', 'text/plain', 'text/markdown']),
  ('assignment-files', 'assignment-files', FALSE, 26214400, ARRAY['application/pdf', 'application/zip', 'text/plain', 'image/jpeg', 'image/png', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('submission-files', 'submission-files', FALSE, 26214400, ARRAY['application/pdf', 'application/zip', 'text/plain', 'image/jpeg', 'image/png', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('certificates', 'certificates', FALSE, 10485760, ARRAY['application/pdf', 'image/png'])
ON CONFLICT (id) DO NOTHING;

-- Profile images: public read, user uploads into their own folder {uid}/...
CREATE POLICY "profile_images_public_read" ON storage.objects FOR SELECT
  USING (bucket_id = 'profile-images');
CREATE POLICY "profile_images_owner_write" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'profile-images' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "profile_images_owner_update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'profile-images' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Course thumbnails: public read, admin/instructor write
CREATE POLICY "course_thumbs_public_read" ON storage.objects FOR SELECT
  USING (bucket_id = 'course-thumbnails');
CREATE POLICY "course_thumbs_staff_write" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'course-thumbnails' AND (public.is_admin() OR public.has_role('instructor')))
  WITH CHECK (bucket_id = 'course-thumbnails' AND (public.is_admin() OR public.has_role('instructor')));

-- Learning materials: authenticated read (use signed URLs in app), staff write
CREATE POLICY "learning_materials_auth_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'learning-materials');
CREATE POLICY "learning_materials_staff_write" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'learning-materials' AND (public.is_admin() OR public.has_role('instructor')))
  WITH CHECK (bucket_id = 'learning-materials' AND (public.is_admin() OR public.has_role('instructor')));

-- Assignment reference files
CREATE POLICY "assignment_files_auth_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'assignment-files');
CREATE POLICY "assignment_files_staff_write" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'assignment-files' AND (public.is_admin() OR public.has_role('instructor')))
  WITH CHECK (bucket_id = 'assignment-files' AND (public.is_admin() OR public.has_role('instructor')));

-- Student submission files: owner folder {uid}/... + staff read
CREATE POLICY "submission_files_owner_or_staff_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'submission-files' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_staff()));
CREATE POLICY "submission_files_owner_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'submission-files' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Certificates: owner folder {uid}/... + admin write
CREATE POLICY "certificates_owner_or_admin_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'certificates' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin()));
CREATE POLICY "certificates_admin_write" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'certificates' AND public.is_admin())
  WITH CHECK (bucket_id = 'certificates' AND public.is_admin());
