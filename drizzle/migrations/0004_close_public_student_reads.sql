DROP POLICY IF EXISTS "Anyone can read students" ON public.students;
REVOKE ALL ON public.students FROM anon, authenticated;
GRANT ALL ON public.students TO service_role;