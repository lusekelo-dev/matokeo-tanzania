CREATE OR REPLACE FUNCTION public.ranked_schools(_region text, _size text, _search text, _limit integer, _offset integer)
RETURNS TABLE (
  pos bigint, centre_number text, name text, region text, total_candidates integer,
  div_1 integer, div_2 integer, div_3 integer, div_4 integer, div_0 integer,
  gpa numeric, total_count bigint
)
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  WITH ranked AS (
    SELECT s.*, row_number() OVER (ORDER BY s.gpa ASC NULLS LAST, s.centre_number) AS pos
    FROM public.schools s
    WHERE (coalesce(_region, '') = '' OR s.region = _region)
      AND (coalesce(_size, '') = ''
        OR (_size = '40plus' AND s.total_candidates >= 40)
        OR (_size = 'under40' AND s.total_candidates < 40))
  )
  SELECT r.pos, r.centre_number, r.name, r.region, r.total_candidates,
         r.div_1, r.div_2, r.div_3, r.div_4, r.div_0, r.gpa, count(*) OVER () AS total_count
  FROM ranked r
  WHERE coalesce(_search, '') = '' OR r.name ILIKE _search OR r.centre_number ILIKE _search
  ORDER BY r.pos
  LIMIT _limit OFFSET _offset;
$$;