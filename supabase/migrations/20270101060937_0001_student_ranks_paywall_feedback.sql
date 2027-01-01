/*
# Student ranks, paywall payments, feedback, closed public student reads

1. New Tables
- `student_ranks` — per-student ranking counts (points, subject counts, rank key),
  refreshed by triggers on `students`.
- `payments` — Wanafunzi Bora paywall payments, manually reviewed.
- `feedback` — visitor feedback.
2. Functions
- `student_rank_key`, `sync_student_rank`, `sync_student_rank_region`, `top_students`.
3. Security
- RLS enabled; students table reads closed to the public key (paywall).
*/

-- Contents of 0002 + 0003 + 0004
CREATE FUNCTION public.student_rank_key(_points integer, _subjects integer, _a integer)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT _points * 10000
       + CASE WHEN coalesce(_subjects, 0) <= 0 THEN 10000
              ELSE 10000 - round(10000.0 * _a / _subjects)::integer END;
$$;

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

CREATE TABLE public.student_ranks (
  centre_number text NOT NULL,
  index_number text NOT NULL,
  gender text NOT NULL DEFAULT '',
  region text NOT NULL DEFAULT '',
  points integer NOT NULL,
  subject_count integer NOT NULL,
  a_count integer NOT NULL,
  rank_key integer NOT NULL,
  PRIMARY KEY (centre_number, index_number),
  FOREIGN KEY (centre_number, index_number)
    REFERENCES public.students (centre_number, index_number) ON DELETE CASCADE ON UPDATE CASCADE
);
GRANT ALL ON public.student_ranks TO service_role;
ALTER TABLE public.student_ranks ENABLE ROW LEVEL SECURITY;

INSERT INTO public.student_ranks (centre_number, index_number, gender, region, points, subject_count, a_count, rank_key)
SELECT st.centre_number, st.index_number, st.gender, s.region, st.points, c.n, c.a,
       public.student_rank_key(st.points, c.n, c.a)
FROM public.students st
JOIN public.schools s ON s.centre_number = st.centre_number
CROSS JOIN LATERAL (
  SELECT (count(*) FILTER (WHERE upper(btrim(e.value)) IN ('A','B','C','D','F')))::integer AS n,
         (count(*) FILTER (WHERE upper(btrim(e.value)) = 'A'))::integer AS a
  FROM jsonb_each_text(CASE WHEN jsonb_typeof(st.subjects) = 'object' THEN st.subjects ELSE '{}'::jsonb END) e
) c
WHERE st.points IS NOT NULL;

CREATE INDEX student_ranks_key_idx ON public.student_ranks (rank_key, centre_number, index_number);
CREATE INDEX student_ranks_gender_key_idx ON public.student_ranks (gender, rank_key, centre_number, index_number);
CREATE INDEX student_ranks_region_key_idx ON public.student_ranks (region, rank_key, centre_number, index_number);

CREATE FUNCTION public.sync_student_rank()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  _n integer;
  _a integer;
  _region text;
BEGIN
  IF NEW.points IS NULL THEN
    DELETE FROM public.student_ranks
    WHERE centre_number = NEW.centre_number AND index_number = NEW.index_number;
    RETURN NULL;
  END IF;
  SELECT (count(*) FILTER (WHERE upper(btrim(e.value)) IN ('A','B','C','D','F')))::integer,
         (count(*) FILTER (WHERE upper(btrim(e.value)) = 'A'))::integer
  INTO _n, _a
  FROM jsonb_each_text(CASE WHEN jsonb_typeof(NEW.subjects) = 'object' THEN NEW.subjects ELSE '{}'::jsonb END) e;
  SELECT s.region INTO _region FROM public.schools s WHERE s.centre_number = NEW.centre_number;
  INSERT INTO public.student_ranks AS r (centre_number, index_number, gender, region, points, subject_count, a_count, rank_key)
  VALUES (NEW.centre_number, NEW.index_number, NEW.gender, coalesce(_region, ''), NEW.points, _n, _a,
          public.student_rank_key(NEW.points, _n, _a))
  ON CONFLICT (centre_number, index_number) DO UPDATE SET
    gender = excluded.gender, region = excluded.region, points = excluded.points,
    subject_count = excluded.subject_count, a_count = excluded.a_count, rank_key = excluded.rank_key;
  RETURN NULL;
END;
$$;
CREATE TRIGGER students_sync_rank AFTER INSERT OR UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.sync_student_rank();

CREATE FUNCTION public.sync_student_rank_region()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  UPDATE public.student_ranks SET region = NEW.region WHERE centre_number = NEW.centre_number;
  RETURN NULL;
END;
$$;
CREATE TRIGGER schools_sync_rank_region AFTER UPDATE OF region ON public.schools
  FOR EACH ROW WHEN (OLD.region IS DISTINCT FROM NEW.region)
  EXECUTE FUNCTION public.sync_student_rank_region();

CREATE INDEX students_points_idx ON public.students (points, index_number) WHERE points IS NOT NULL;

CREATE FUNCTION public.top_students(_gender text, _region text, _centre text, _limit integer, _offset integer)
RETURNS TABLE(pos bigint, index_number text, gender text, centre_number text, school_name text, region text,
              division text, points integer, subject_count integer, a_count integer, subjects jsonb, total_count bigint)
LANGUAGE plpgsql STABLE SET search_path = ''
AS $$
DECLARE
  _w text := 'true';
  _lim integer := least(greatest(coalesce(_limit, 50), 1), 200);
  _off integer := greatest(coalesce(_offset, 0), 0);
  _total bigint;
  _minkey integer;
  _base bigint;
  _mincount bigint;
BEGIN
  IF coalesce(_centre, '') <> '' THEN _w := _w || format(' AND r.centre_number = %L', _centre); END IF;
  IF coalesce(_gender, '') <> '' THEN _w := _w || format(' AND r.gender = %L', _gender); END IF;
  IF coalesce(_region, '') <> '' THEN _w := _w || format(' AND r.region = %L', _region); END IF;

  EXECUTE 'SELECT count(*) FROM public.student_ranks r WHERE ' || _w INTO _total;
  EXECUTE format(
    'SELECT r.rank_key FROM public.student_ranks r WHERE %s ORDER BY r.rank_key, r.centre_number, r.index_number LIMIT 1 OFFSET %s',
    _w, _off) INTO _minkey;
  IF _minkey IS NULL THEN RETURN; END IF;
  EXECUTE format(
    'SELECT count(*) FILTER (WHERE r.rank_key < %1$s), count(*) FILTER (WHERE r.rank_key = %1$s) FROM public.student_ranks r WHERE %2$s AND r.rank_key <= %1$s',
    _minkey, _w) INTO _base, _mincount;

  RETURN QUERY EXECUTE format($q$
    WITH page AS (
      SELECT r.* FROM public.student_ranks r WHERE %1$s
      ORDER BY r.rank_key, r.centre_number, r.index_number LIMIT %2$s OFFSET %3$s
    )
    SELECT CASE WHEN p.rank_key = %4$s THEN %5$s::bigint + 1
                ELSE %5$s::bigint + %6$s::bigint
                     + rank() OVER (PARTITION BY (p.rank_key = %4$s) ORDER BY p.rank_key) END,
           p.index_number, p.gender, p.centre_number, s.name, p.region, st.division, p.points,
           p.subject_count, p.a_count, st.subjects, %7$s::bigint
    FROM page p
    JOIN public.students st ON st.centre_number = p.centre_number AND st.index_number = p.index_number
    JOIN public.schools s ON s.centre_number = p.centre_number
    ORDER BY p.rank_key, p.centre_number, p.index_number
  $q$, _w, _lim, _off, _minkey, _base, _mincount, _total);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.top_students(text, text, text, integer, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.top_students(text, text, text, integer, integer) TO service_role;

DROP FUNCTION public.ranked_schools(text, text, text, integer, integer);
COMMENT ON FUNCTION public.ranked_students(text, text, text, integer, integer) IS 'DEPRECATED: replaced by top_students';
REVOKE EXECUTE ON FUNCTION public.ranked_students(text, text, text, integer, integer) FROM public, anon, authenticated;

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL,
  network text NOT NULL,
  reference text NOT NULL UNIQUE,
  plan text NOT NULL,
  amount integer NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  expires_at timestamptz
);
CREATE INDEX payments_status_created_idx ON public.payments (status, created_at DESC);
GRANT ALL ON public.payments TO service_role;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feedback_created_idx ON public.feedback (created_at DESC);
GRANT ALL ON public.feedback TO service_role;
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read students" ON public.students;
REVOKE ALL ON public.students FROM anon, authenticated;
GRANT ALL ON public.students TO service_role;
