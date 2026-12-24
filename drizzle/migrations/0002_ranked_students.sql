CREATE INDEX students_points_idx ON public.students (points, index_number) WHERE points IS NOT NULL;

CREATE FUNCTION public.ranked_students(_gender text, _region text, _centre text, _limit integer, _offset integer)
RETURNS TABLE (
  pos bigint, index_number text, gender text, centre_number text, school_name text, region text,
  division text, points integer, subjects jsonb, total_count bigint
)
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT rank() OVER (ORDER BY st.points) AS pos,
         st.index_number, st.gender, st.centre_number, s.name, s.region,
         st.division, st.points, st.subjects, count(*) OVER () AS total_count
  FROM public.students st
  JOIN public.schools s ON s.centre_number = st.centre_number
  WHERE st.points IS NOT NULL
    AND (coalesce(_gender, '') = '' OR st.gender = _gender)
    AND (coalesce(_region, '') = '' OR s.region = _region)
    AND (coalesce(_centre, '') = '' OR st.centre_number = _centre)
  ORDER BY st.points, st.index_number
  LIMIT _limit OFFSET _offset;
$$;
REVOKE EXECUTE ON FUNCTION public.ranked_students FROM public;
GRANT EXECUTE ON FUNCTION public.ranked_students TO anon, authenticated, service_role;