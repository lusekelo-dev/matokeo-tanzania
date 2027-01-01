/*
# Exams, years, districts, streams, devices

1. Modified Tables
- `schools` — adds exam_type, year, district; primary key becomes (exam_type, year, centre_number).
- `students` — adds exam_type, year.
- `student_ranks` — adds exam_type, year, full grade counts, overall GPA, stream bits.
- `payments` — adds device_id, access_code, device_switches, pages_used, method.
- `feedback` — adds read_at.
2. New Tables
- `school_subjects` — per-school subject aggregates.
3. Functions
- `student_rank_stats`, `sync_student_rank` (v2), `sync_student_rank_region` (v2),
  `import_schools` (v2), `ranked_schools_v2`, `results_options`, `top_students_v2`,
  `use_access_page`, `move_access_device`.
*/

ALTER TABLE public.schools
  ADD COLUMN exam_type text NOT NULL DEFAULT 'FTNA',
  ADD COLUMN year integer NOT NULL DEFAULT 2026,
  ADD COLUMN district text NOT NULL DEFAULT '';
ALTER TABLE public.students
  ADD COLUMN exam_type text NOT NULL DEFAULT 'FTNA',
  ADD COLUMN year integer NOT NULL DEFAULT 2026;
ALTER TABLE public.student_ranks
  ADD COLUMN exam_type text NOT NULL DEFAULT 'FTNA',
  ADD COLUMN year integer NOT NULL DEFAULT 2026,
  ADD COLUMN b_count integer NOT NULL DEFAULT 0,
  ADD COLUMN c_count integer NOT NULL DEFAULT 0,
  ADD COLUMN d_count integer NOT NULL DEFAULT 0,
  ADD COLUMN f_count integer NOT NULL DEFAULT 0,
  ADD COLUMN overall_gpa numeric(6,4),
  ADD COLUMN stream_bits integer NOT NULL DEFAULT 0;

ALTER TABLE public.payments
  ADD COLUMN device_id text,
  ADD COLUMN access_code text,
  ADD COLUMN device_switches integer NOT NULL DEFAULT 0,
  ADD COLUMN pages_used integer NOT NULL DEFAULT 0,
  ADD COLUMN method text NOT NULL DEFAULT 'manual';
CREATE UNIQUE INDEX payments_access_code_key ON public.payments (access_code) WHERE access_code IS NOT NULL;
ALTER TABLE public.feedback ADD COLUMN read_at timestamptz;

ALTER TABLE public.student_ranks DROP CONSTRAINT student_ranks_centre_number_index_number_fkey;
ALTER TABLE public.students DROP CONSTRAINT students_centre_number_fkey;
ALTER TABLE public.schools DROP CONSTRAINT schools_pkey;
ALTER TABLE public.schools ADD CONSTRAINT schools_pkey PRIMARY KEY (exam_type, year, centre_number);
ALTER TABLE public.students DROP CONSTRAINT students_centre_number_index_number_key;
ALTER TABLE public.students ADD CONSTRAINT students_exam_centre_index_key UNIQUE (exam_type, year, centre_number, index_number);
CREATE INDEX students_centre_index_idx ON public.students (centre_number, index_number);
ALTER TABLE public.students ADD CONSTRAINT students_school_fkey
  FOREIGN KEY (exam_type, year, centre_number) REFERENCES public.schools (exam_type, year, centre_number) ON DELETE CASCADE;
ALTER TABLE public.student_ranks DROP CONSTRAINT student_ranks_pkey;
ALTER TABLE public.student_ranks ADD CONSTRAINT student_ranks_pkey PRIMARY KEY (exam_type, year, centre_number, index_number);
ALTER TABLE public.student_ranks ADD CONSTRAINT student_ranks_student_fkey
  FOREIGN KEY (exam_type, year, centre_number, index_number)
  REFERENCES public.students (exam_type, year, centre_number, index_number) ON UPDATE CASCADE ON DELETE CASCADE;
CREATE INDEX schools_exam_gpa_idx ON public.schools (exam_type, year, gpa, centre_number);
CREATE INDEX schools_exam_region_district_idx ON public.schools (exam_type, year, region, district);

CREATE TABLE public.school_subjects (
  exam_type text NOT NULL,
  year integer NOT NULL,
  centre_number text NOT NULL,
  subject text NOT NULL,
  sat integer NOT NULL DEFAULT 0,
  a integer NOT NULL DEFAULT 0,
  b integer NOT NULL DEFAULT 0,
  c integer NOT NULL DEFAULT 0,
  d integer NOT NULL DEFAULT 0,
  f integer NOT NULL DEFAULT 0,
  gpa numeric(6,4) NOT NULL,
  PRIMARY KEY (exam_type, year, centre_number, subject),
  FOREIGN KEY (exam_type, year, centre_number) REFERENCES public.schools (exam_type, year, centre_number) ON DELETE CASCADE
);
CREATE INDEX school_subjects_rank_idx ON public.school_subjects (exam_type, year, subject, gpa, centre_number);
GRANT SELECT ON public.school_subjects TO anon, authenticated;
GRANT ALL ON public.school_subjects TO service_role;
ALTER TABLE public.school_subjects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read school subject results" ON public.school_subjects FOR SELECT TO anon, authenticated USING (true);

CREATE FUNCTION public.student_rank_stats(_subjects jsonb,
  OUT n integer, OUT a integer, OUT b integer, OUT c integer, OUT d integer, OUT f integer, OUT gpa numeric, OUT bits integer)
LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
  WITH g AS (
    SELECT upper(btrim(e.key)) AS k, upper(btrim(e.value)) AS v
    FROM jsonb_each_text(CASE WHEN jsonb_typeof(_subjects) = 'object' THEN _subjects ELSE '{}'::jsonb END) e
  ), t AS (
    SELECT count(*) FILTER (WHERE v IN ('A','B','C','D','F'))::integer AS n,
           count(*) FILTER (WHERE v = 'A')::integer AS a,
           count(*) FILTER (WHERE v = 'B')::integer AS b,
           count(*) FILTER (WHERE v = 'C')::integer AS c,
           count(*) FILTER (WHERE v = 'D')::integer AS d,
           count(*) FILTER (WHERE v = 'F')::integer AS f,
           coalesce(bool_or(k IN ('PHY', 'PHYSICS')), false) AS phy,
           coalesce(bool_or(k IN ('CHEM', 'CHEMISTRY')), false) AS chem,
           coalesce(bool_or(k IN ('BIO', 'BIOLOGY')), false) AS bio,
           coalesce(bool_or(k IN ('COMM', 'COMMERCE', 'B/KEEPING', 'BOOK KEEPING')), false) AS bus,
           coalesce(bool_or(k IN ('COMP SC', 'COMP APP', 'COMP STUD', 'ICS', 'PROGRAMMING')), false) AS comp
    FROM g WHERE v IN ('A','B','C','D','F')
  )
  SELECT t.n, t.a, t.b, t.c, t.d, t.f,
         CASE WHEN t.n = 0 THEN NULL ELSE round((t.a + 2*t.b + 3*t.c + 4*t.d + 5*t.f)::numeric / t.n, 4) END,
         CASE WHEN t.phy AND t.chem AND t.bio THEN 1 WHEN t.chem AND t.bio THEN 2 ELSE 0 END
         + CASE WHEN t.bus THEN 4 ELSE 0 END
         + CASE WHEN t.comp THEN 8 ELSE 0 END
         + CASE WHEN NOT (t.chem AND t.bio) AND NOT t.bus AND NOT t.comp THEN 16 ELSE 0 END
  FROM t;
$$;

CREATE OR REPLACE FUNCTION public.sync_student_rank() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE
  x record;
  _region text;
BEGIN
  IF NEW.points IS NULL THEN
    DELETE FROM public.student_ranks
    WHERE exam_type = NEW.exam_type AND year = NEW.year
      AND centre_number = NEW.centre_number AND index_number = NEW.index_number;
    RETURN NULL;
  END IF;
  SELECT * INTO x FROM public.student_rank_stats(NEW.subjects);
  SELECT s.region INTO _region FROM public.schools s
  WHERE s.exam_type = NEW.exam_type AND s.year = NEW.year AND s.centre_number = NEW.centre_number;
  INSERT INTO public.student_ranks AS r (exam_type, year, centre_number, index_number, gender, region, points,
    subject_count, a_count, b_count, c_count, d_count, f_count, overall_gpa, stream_bits, rank_key)
  VALUES (NEW.exam_type, NEW.year, NEW.centre_number, NEW.index_number, NEW.gender, coalesce(_region, ''), NEW.points,
    x.n, x.a, x.b, x.c, x.d, x.f, x.gpa, x.bits,
    NEW.points * 100000 + coalesce(round(x.gpa * 10000)::integer, 99999))
  ON CONFLICT (exam_type, year, centre_number, index_number) DO UPDATE SET
    gender = excluded.gender, region = excluded.region, points = excluded.points,
    subject_count = excluded.subject_count, a_count = excluded.a_count, b_count = excluded.b_count,
    c_count = excluded.c_count, d_count = excluded.d_count, f_count = excluded.f_count,
    overall_gpa = excluded.overall_gpa, stream_bits = excluded.stream_bits, rank_key = excluded.rank_key;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_student_rank_region() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
  UPDATE public.student_ranks SET region = NEW.region
  WHERE exam_type = NEW.exam_type AND year = NEW.year AND centre_number = NEW.centre_number;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.import_schools(_schools jsonb) RETURNS integer
LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE
  _school jsonb;
  _count integer := 0;
  _exam text;
  _year integer;
  _centre text;
BEGIN
  FOR _school IN SELECT * FROM jsonb_array_elements(_schools) LOOP
    _exam := coalesce(nullif(_school->>'exam_type', ''), 'FTNA');
    _year := coalesce((_school->>'year')::integer, 2026);
    _centre := _school->>'centre_number';

    INSERT INTO public.schools AS s (exam_type, year, centre_number, name, region, district, total_candidates,
      div_1, div_2, div_3, div_4, div_0, gpa, updated_at)
    VALUES (
      _exam, _year, _centre, _school->>'name', _school->>'region', coalesce(_school->>'district', ''),
      (_school->>'total_candidates')::integer, (_school->>'div_1')::integer, (_school->>'div_2')::integer,
      (_school->>'div_3')::integer, (_school->>'div_4')::integer, (_school->>'div_0')::integer,
      (_school->>'gpa')::numeric, now()
    )
    ON CONFLICT (exam_type, year, centre_number) DO UPDATE SET
      name = excluded.name, region = excluded.region,
      district = CASE WHEN excluded.district <> '' THEN excluded.district ELSE s.district END,
      total_candidates = excluded.total_candidates,
      div_1 = excluded.div_1, div_2 = excluded.div_2, div_3 = excluded.div_3, div_4 = excluded.div_4,
      div_0 = excluded.div_0, gpa = excluded.gpa, updated_at = now();

    DELETE FROM public.students WHERE exam_type = _exam AND year = _year AND centre_number = _centre;

    INSERT INTO public.students (exam_type, year, centre_number, index_number, gender, division, points, subjects)
    SELECT _exam, _year, _centre, st->>'index_number', coalesce(st->>'gender', ''),
           coalesce(st->>'division', ''), (st->>'points')::integer, coalesce(st->'subjects', '{}'::jsonb)
    FROM jsonb_array_elements(coalesce(_school->'students', '[]'::jsonb)) st;

    DELETE FROM public.school_subjects WHERE exam_type = _exam AND year = _year AND centre_number = _centre;

    INSERT INTO public.school_subjects (exam_type, year, centre_number, subject, sat, a, b, c, d, f, gpa)
    SELECT _exam, _year, _centre, x->>'code', (x->>'sat')::integer, (x->>'a')::integer, (x->>'b')::integer,
           (x->>'c')::integer, (x->>'d')::integer, (x->>'f')::integer, (x->>'gpa')::numeric
    FROM jsonb_array_elements(coalesce(_school->'subjects', '[]'::jsonb)) x;

    _count := _count + 1;
  END LOOP;
  RETURN _count;
END;
$$;

CREATE FUNCTION public.ranked_schools_v2(_exam text, _year integer, _subject text, _region text, _district text,
  _size text, _search text, _letter text, _limit integer, _offset integer)
RETURNS TABLE(pos bigint, centre_number text, name text, region text, district text, total_candidates integer,
  div_1 integer, div_2 integer, div_3 integer, div_4 integer, div_0 integer, gpa numeric,
  sat integer, a integer, b integer, c integer, d integer, f integer,
  total_count bigint, sum_candidates bigint, avg_gpa numeric)
LANGUAGE sql STABLE SET search_path TO '' AS $$
  WITH base AS (
    SELECT s.centre_number, s.name, s.region, s.district, s.total_candidates,
           s.div_1, s.div_2, s.div_3, s.div_4, s.div_0,
           CASE WHEN coalesce(_subject, '') = '' THEN s.gpa ELSE ss.gpa END AS gpa,
           ss.sat, ss.a, ss.b, ss.c, ss.d, ss.f
    FROM public.schools s
    LEFT JOIN public.school_subjects ss
      ON coalesce(_subject, '') <> '' AND ss.exam_type = s.exam_type AND ss.year = s.year
     AND ss.centre_number = s.centre_number AND ss.subject = _subject
    WHERE s.exam_type = _exam AND s.year = _year
      AND (coalesce(_subject, '') = '' OR ss.centre_number IS NOT NULL)
      AND (coalesce(_region, '') = '' OR s.region = _region)
      AND (coalesce(_district, '') = '' OR s.district = _district)
      AND (coalesce(_size, '') = ''
        OR (_size = '40plus' AND s.total_candidates >= 40)
        OR (_size = 'under40' AND s.total_candidates < 40))
  ), ranked AS (
    SELECT base.*, row_number() OVER (ORDER BY base.gpa ASC NULLS LAST, base.centre_number) AS pos FROM base
  )
  SELECT r.pos, r.centre_number, r.name, r.region, r.district, r.total_candidates,
         r.div_1, r.div_2, r.div_3, r.div_4, r.div_0, r.gpa, r.sat, r.a, r.b, r.c, r.d, r.f,
         count(*) OVER (),
         (sum(CASE WHEN coalesce(_subject, '') = '' THEN r.total_candidates ELSE r.sat END) OVER ())::bigint,
         round(avg(r.gpa) OVER (), 4)
  FROM ranked r
  WHERE (coalesce(_search, '') = '' OR r.name ILIKE _search OR r.centre_number ILIKE _search)
    AND (coalesce(_letter, '') = '' OR upper(left(btrim(r.name), 1)) = upper(_letter))
  ORDER BY r.pos
  LIMIT least(greatest(coalesce(_limit, 50), 1), 200) OFFSET greatest(coalesce(_offset, 0), 0);
$$;

CREATE FUNCTION public.results_options(_exam text, _year integer) RETURNS jsonb
LANGUAGE sql STABLE SET search_path TO '' AS $$
  SELECT jsonb_build_object(
    'schools', (SELECT count(*) FROM public.schools s WHERE s.exam_type = _exam AND s.year = _year),
    'subjects', coalesce((SELECT jsonb_agg(x.subject ORDER BY x.n DESC, x.subject)
      FROM (SELECT ss.subject, sum(ss.sat) AS n FROM public.school_subjects ss
            WHERE ss.exam_type = _exam AND ss.year = _year GROUP BY ss.subject) x), '[]'::jsonb),
    'districts', coalesce((SELECT jsonb_agg(jsonb_build_object('region', y.region, 'district', y.district) ORDER BY y.region, y.district)
      FROM (SELECT DISTINCT s.region, s.district FROM public.schools s
            WHERE s.exam_type = _exam AND s.year = _year AND s.district <> '') y), '[]'::jsonb));
$$;

CREATE FUNCTION public.top_students_v2(_exam text, _year integer, _stream text, _region text, _centre text,
  _limit integer, _offset integer)
RETURNS TABLE(pos bigint, tied boolean, index_number text, centre_number text, school_name text, region text,
  division text, points integer, overall_gpa numeric, subject_count integer, a_count integer, b_count integer,
  c_count integer, d_count integer, f_count integer, subjects jsonb, total_count bigint)
LANGUAGE plpgsql STABLE SET search_path TO '' AS $$
DECLARE
  _w text := format('r.exam_type = %L AND r.year = %s', _exam, coalesce(_year, 0));
  _bit integer := CASE _stream WHEN 'pure' THEN 1 WHEN 'applied' THEN 2 WHEN 'business' THEN 4
                               WHEN 'computer' THEN 8 WHEN 'arts' THEN 16 ELSE 0 END;
  _lim integer := least(greatest(coalesce(_limit, 50), 1), 200);
  _off integer := greatest(coalesce(_offset, 0), 0);
  _total bigint;
  _minkey integer;
  _base bigint;
  _mincount bigint;
BEGIN
  IF coalesce(_centre, '') <> '' THEN _w := _w || format(' AND r.centre_number = %L', _centre); END IF;
  IF coalesce(_region, '') <> '' THEN _w := _w || format(' AND r.region = %L', _region); END IF;
  IF _bit <> 0 THEN _w := _w || format(' AND (r.stream_bits & %s) <> 0', _bit); END IF;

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
           EXISTS (SELECT 1 FROM public.student_ranks r WHERE %1$s AND r.rank_key = p.rank_key
                   AND (r.centre_number <> p.centre_number OR r.index_number <> p.index_number)),
           p.index_number, p.centre_number, s.name, p.region, st.division, p.points, p.overall_gpa,
           p.subject_count, p.a_count, p.b_count, p.c_count, p.d_count, p.f_count, st.subjects, %7$s::bigint
    FROM page p
    JOIN public.students st ON st.exam_type = p.exam_type AND st.year = p.year
      AND st.centre_number = p.centre_number AND st.index_number = p.index_number
    JOIN public.schools s ON s.exam_type = p.exam_type AND s.year = p.year AND s.centre_number = p.centre_number
    ORDER BY p.rank_key, p.centre_number, p.index_number
  $q$, _w, _lim, _off, _minkey, _base, _mincount, _total);
END;
$$;

CREATE FUNCTION public.use_access_page(_id uuid, _limit integer) RETURNS boolean
LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE _ok boolean;
BEGIN
  UPDATE public.payments SET pages_used = pages_used + 1
  WHERE id = _id AND (_limit IS NULL OR pages_used < _limit) RETURNING true INTO _ok;
  RETURN coalesce(_ok, false);
END;
$$;

CREATE FUNCTION public.move_access_device(_id uuid, _device text) RETURNS boolean
LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE _ok boolean;
BEGIN
  UPDATE public.payments SET device_id = _device, device_switches = device_switches + 1
  WHERE id = _id AND device_switches < 2 AND device_id IS DISTINCT FROM _device RETURNING true INTO _ok;
  RETURN coalesce(_ok, false);
END;
$$;

REVOKE ALL ON FUNCTION public.student_rank_stats(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.top_students_v2(text, integer, text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.use_access_page(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.move_access_device(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_rank_stats(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.top_students_v2(text, integer, text, text, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.use_access_page(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.move_access_device(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.ranked_schools_v2(text, integer, text, text, text, text, text, text, integer, integer) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.results_options(text, integer) TO anon, authenticated, service_role;
