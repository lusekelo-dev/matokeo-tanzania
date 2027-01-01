/*
# Create schools, students, rankings, payments, feedback tables

1. New Tables
- `schools` — one row per school per exam and year: centre number, name, region,
  candidate counts, division counts and GPA.
- `students` — one row per student: index number, gender, division, points and subject grades.
- `student_ranks` — precomputed ranking table for the Wanafunzi Bora list.
- `payments` — Wanafunzi Bora paywall payments with manual review.
- `feedback` — visitor feedback messages.
- `sign_in_attempts` — rate limiting for the admin password.
2. Security
- RLS enabled on all tables; public read on schools/students (closed in a later
  migration), service_role writes everything.
*/

-- Contents of 0000_create_schools_students_rankings.sql
CREATE TABLE public.schools (
  centre_number text PRIMARY KEY,
  name text NOT NULL,
  region text NOT NULL,
  total_candidates integer NOT NULL DEFAULT 0,
  div_1 integer NOT NULL DEFAULT 0,
  div_2 integer NOT NULL DEFAULT 0,
  div_3 integer NOT NULL DEFAULT 0,
  div_4 integer NOT NULL DEFAULT 0,
  div_0 integer NOT NULL DEFAULT 0,
  gpa numeric(6,4),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX schools_region_idx ON public.schools (region);
CREATE INDEX schools_gpa_idx ON public.schools (gpa, centre_number);
GRANT SELECT ON public.schools TO anon, authenticated;
GRANT ALL ON public.schools TO service_role;
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read schools" ON public.schools FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  centre_number text NOT NULL REFERENCES public.schools(centre_number) ON DELETE CASCADE,
  index_number text NOT NULL,
  gender text NOT NULL DEFAULT '',
  division text NOT NULL DEFAULT '',
  points integer,
  subjects jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (centre_number, index_number)
);
GRANT SELECT ON public.students TO anon, authenticated;
GRANT ALL ON public.students TO service_role;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read students" ON public.students FOR SELECT TO anon, authenticated USING (true);

CREATE FUNCTION public.ranked_schools(_region text, _size text, _search text, _limit integer, _offset integer)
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
    WHERE (_region IS NULL OR s.region = _region)
      AND (_size IS NULL
        OR (_size = '40plus' AND s.total_candidates >= 40)
        OR (_size = 'under40' AND s.total_candidates < 40))
  )
  SELECT r.pos, r.centre_number, r.name, r.region, r.total_candidates,
         r.div_1, r.div_2, r.div_3, r.div_4, r.div_0, r.gpa, count(*) OVER () AS total_count
  FROM ranked r
  WHERE _search IS NULL OR r.name ILIKE _search OR r.centre_number ILIKE _search
  ORDER BY r.pos
  LIMIT _limit OFFSET _offset;
$$;
REVOKE EXECUTE ON FUNCTION public.ranked_schools FROM public;
GRANT EXECUTE ON FUNCTION public.ranked_schools TO anon, authenticated, service_role;

CREATE FUNCTION public.import_schools(_schools jsonb)
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  _school jsonb;
  _count integer := 0;
BEGIN
  FOR _school IN SELECT * FROM jsonb_array_elements(_schools) LOOP
    INSERT INTO public.schools AS s (centre_number, name, region, total_candidates, div_1, div_2, div_3, div_4, div_0, gpa, updated_at)
    VALUES (
      _school->>'centre_number', _school->>'name', _school->>'region',
      (_school->>'total_candidates')::integer, (_school->>'div_1')::integer, (_school->>'div_2')::integer,
      (_school->>'div_3')::integer, (_school->>'div_4')::integer, (_school->>'div_0')::integer,
      (_school->>'gpa')::numeric, now()
    )
    ON CONFLICT (centre_number) DO UPDATE SET
      name = excluded.name, region = excluded.region, total_candidates = excluded.total_candidates,
      div_1 = excluded.div_1, div_2 = excluded.div_2, div_3 = excluded.div_3, div_4 = excluded.div_4,
      div_0 = excluded.div_0, gpa = excluded.gpa, updated_at = now();

    DELETE FROM public.students WHERE centre_number = _school->>'centre_number';

    INSERT INTO public.students (centre_number, index_number, gender, division, points, subjects)
    SELECT _school->>'centre_number', st->>'index_number', coalesce(st->>'gender', ''),
           coalesce(st->>'division', ''), (st->>'points')::integer, coalesce(st->'subjects', '{}'::jsonb)
    FROM jsonb_array_elements(coalesce(_school->'students', '[]'::jsonb)) st;

    _count := _count + 1;
  END LOOP;
  RETURN _count;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.import_schools FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_schools TO service_role;

CREATE TABLE public.sign_in_attempts (
  key text PRIMARY KEY,
  attempts int NOT NULL,
  window_start timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.sign_in_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sign_in_attempts FROM anon, authenticated;
GRANT ALL ON public.sign_in_attempts TO service_role;

CREATE FUNCTION public.take_sign_in_attempt(_key text, _limit int, _window interval)
RETURNS boolean
LANGUAGE sql
SET search_path = ''
AS $$
  INSERT INTO public.sign_in_attempts AS a (key, attempts) VALUES (_key, 1)
  ON CONFLICT (key) DO UPDATE SET
    attempts = CASE WHEN a.window_start < now() - _window THEN 1 ELSE a.attempts + 1 END,
    window_start = CASE WHEN a.window_start < now() - _window THEN now() ELSE a.window_start END
  RETURNING a.attempts <= _limit;
$$;
REVOKE EXECUTE ON FUNCTION public.take_sign_in_attempt FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.take_sign_in_attempt TO service_role;

CREATE FUNCTION public.return_sign_in_attempt(_key text)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  UPDATE public.sign_in_attempts SET attempts = greatest(attempts - 1, 0) WHERE key = _key;
$$;
REVOKE EXECUTE ON FUNCTION public.return_sign_in_attempt FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.return_sign_in_attempt TO service_role;

INSERT INTO public.schools (centre_number,name,region,total_candidates,div_1,div_2,div_3,div_4,div_0,gpa) VALUES
('S0239','St. Francis Girls','Mbeya',20,20,0,0,0,0,1.221),
('S5555','Kemebos','Kagera',20,20,0,0,0,0,1.2043),
('S0140','Mzumbe','Morogoro',20,19,1,0,0,0,1.4336),
('S1601','Tengeru Boys','Arusha',20,17,3,0,0,0,1.6337),
('S0189','Feza Boys','Dar es Salaam',20,20,0,0,0,0,1.2949),
('S0248','Marian Girls','Pwani',20,19,1,0,0,0,1.4183),
('S0147','Ilboru','Arusha',20,16,4,0,0,0,1.6417),
('S0104','Kibaha','Pwani',20,16,3,1,0,0,1.7317),
('S0153','Tabora Boys','Tabora',20,17,3,0,0,0,1.6891),
('S0217','Msalato Girls','Dodoma',20,13,5,2,0,0,1.9412),
('S0206','Jangwani Girls','Dar es Salaam',20,9,6,3,1,0,2.3012),
('S0201','Ashira Girls','Kilimanjaro',20,8,5,6,0,0,2.37),
('S0345','Loleza Girls','Mbeya',20,2,6,8,3,0,2.9527),
('S0138','Nsumba','Mwanza',20,1,3,8,7,0,3.4106),
('S0330','Bukoba','Kagera',20,0,2,3,13,1,3.884);

INSERT INTO public.students (centre_number,index_number,gender,division,points,subjects) VALUES
('S0239','S0239/0001','F','I',8,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"B","ENGL":"A","BIO":"A","B/MATH":"B","LIT ENG":"A"}'),
('S0239','S0239/0002','F','I',7,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","PHY":"A","CHEM":"B","E/D":"A"}'),
('S0239','S0239/0003','F','I',12,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"A","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"A"}'),
('S0239','S0239/0004','F','I',7,'{"CIV":"A","HIST":"A","GEO":"B","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","LIT ENG":"A"}'),
('S0239','S0239/0005','F','I',10,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"A","PHY":"B","CHEM":"A","E/D":"B"}'),
('S0239','S0239/0006','F','I',12,'{"CIV":"C","HIST":"A","GEO":"B","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"B","LIT ENG":"B"}'),
('S0239','S0239/0007','F','I',9,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"B","ENGL":"B","BIO":"A","B/MATH":"B","PHY":"A","CHEM":"A"}'),
('S0239','S0239/0008','F','I',12,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"C","B/MATH":"A","PHY":"C","CHEM":"B","E/D":"A"}'),
('S0239','S0239/0009','F','I',8,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"A","PHY":"B","CHEM":"A","E/D":"A"}'),
('S0239','S0239/0010','F','I',11,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"B","ENGL":"A","BIO":"B","B/MATH":"A","PHY":"B","CHEM":"B","E/D":"B"}'),
('S0239','S0239/0011','F','I',9,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"A","LIT ENG":"B"}'),
('S0239','S0239/0012','F','I',7,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"A","ENGL":"A","BIO":"B","B/MATH":"A","LIT ENG":"A"}'),
('S0239','S0239/0013','F','I',7,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"B","ENGL":"A","BIO":"A","B/MATH":"B","PHY":"A","CHEM":"A","E/D":"A"}'),
('S0239','S0239/0014','F','I',7,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"A","ENGL":"A","BIO":"B","B/MATH":"A","PHY":"A","CHEM":"B"}'),
('S0239','S0239/0015','F','I',7,'{"CIV":"B","HIST":"A","GEO":"A","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"A","B/KEEPING":"A","COMM":"A"}'),
('S0239','S0239/0016','F','I',7,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"A","ENGL":"A","BIO":"B","B/MATH":"A","PHY":"A","CHEM":"B","E/D":"A"}'),
('S0239','S0239/0017','F','I',11,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"B","ENGL":"A","BIO":"B","B/MATH":"B","PHY":"A","CHEM":"B"}'),
('S0239','S0239/0018','F','I',12,'{"CIV":"B","HIST":"A","GEO":"B","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0239','S0239/0019','F','I',7,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","LIT ENG":"B"}'),
('S0239','S0239/0020','F','I',7,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","PHY":"A","CHEM":"A"}'),
('S5555','S5555/0001','F','I',8,'{"CIV":"A","HIST":"B","GEO":"B","KISW":"B","ENGL":"A","BIO":"A","B/MATH":"A","PHY":"A","CHEM":"A","E/D":"B"}'),
('S5555','S5555/0002','M','I',7,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","PHY":"A","CHEM":"A","E/D":"A"}'),
('S5555','S5555/0003','M','I',15,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"C","ENGL":"B","BIO":"C","B/MATH":"C","LIT ENG":"B"}'),
('S5555','S5555/0004','F','I',7,'{"CIV":"A","HIST":"B","GEO":"B","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"B","PHY":"A","CHEM":"A","E/D":"A"}'),
('S5555','S5555/0005','M','I',14,'{"CIV":"C","HIST":"C","GEO":"B","KISW":"B","ENGL":"B","BIO":"A","B/MATH":"B","LIT ENG":"B"}'),
('S5555','S5555/0006','F','I',10,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"A","PHY":"A","CHEM":"A","E/D":"C"}'),
('S5555','S5555/0007','M','I',7,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","PHY":"B","CHEM":"A"}'),
('S5555','S5555/0008','F','I',10,'{"CIV":"A","HIST":"B","GEO":"B","KISW":"B","ENGL":"A","BIO":"A","B/MATH":"B","PHY":"B","CHEM":"B","E/D":"A"}'),
('S5555','S5555/0009','M','I',8,'{"CIV":"A","HIST":"A","GEO":"B","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"A","PHY":"B","CHEM":"B","E/D":"A"}'),
('S5555','S5555/0010','F','I',10,'{"CIV":"B","HIST":"A","GEO":"B","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"B","PHY":"A","CHEM":"B","E/D":"B"}'),
('S5555','S5555/0011','M','I',7,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","B/KEEPING":"A","COMM":"A"}'),
('S5555','S5555/0012','M','I',7,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"A","B/KEEPING":"A","COMM":"A"}'),
('S5555','S5555/0013','F','I',8,'{"CIV":"A","HIST":"A","GEO":"B","KISW":"A","ENGL":"A","BIO":"B","B/MATH":"A","PHY":"A","CHEM":"B"}'),
('S5555','S5555/0014','F','I',13,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"B"}'),
('S5555','S5555/0015','M','I',9,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"A","PHY":"B","CHEM":"A","E/D":"A"}'),
('S5555','S5555/0016','F','I',7,'{"CIV":"B","HIST":"A","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","PHY":"A","CHEM":"A"}'),
('S5555','S5555/0017','F','I',7,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","PHY":"A","CHEM":"A","E/D":"A"}'),
('S5555','S5555/0018','M','I',7,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"B","LIT ENG":"A"}'),
('S5555','S5555/0019','F','I',10,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"A","LIT ENG":"A"}'),
('S5555','S5555/0020','M','I',7,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"B","ENGL":"A","BIO":"A","B/MATH":"A","PHY":"B","CHEM":"A","E/D":"A"}'),
('S0140','S0140/0001','M','I',10,'{"CIV":"A","HIST":"B","GEO":"B","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"B","PHY":"A","CHEM":"B","E/D":"C"}'),
('S0140','S0140/0002','M','I',13,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"C","LIT ENG":"B"}'),
('S0140','S0140/0003','M','I',11,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"A","BIO":"A","B/MATH":"A","B/KEEPING":"B","COMM":"B"}'),
('S0140','S0140/0004','M','I',16,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"C","ENGL":"B","BIO":"C","B/MATH":"B","PHY":"C","CHEM":"C","E/D":"C"}'),
('S0140','S0140/0005','M','I',12,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"A","BIO":"B","B/MATH":"A","PHY":"B","CHEM":"B","E/D":"B"}'),
('S0140','S0140/0006','M','I',13,'{"CIV":"A","HIST":"B","GEO":"B","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"B"}'),
('S0140','S0140/0007','M','I',11,'{"CIV":"B","HIST":"B","GEO":"C","KISW":"B","ENGL":"A","BIO":"C","B/MATH":"B","PHY":"A","CHEM":"A","E/D":"B"}'),
('S0140','S0140/0008','M','I',8,'{"CIV":"B","HIST":"A","GEO":"A","KISW":"B","ENGL":"A","BIO":"A","B/MATH":"B","PHY":"B","CHEM":"A","E/D":"A"}'),
('S0140','S0140/0009','M','I',11,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"B","ENGL":"B","BIO":"A","B/MATH":"B","PHY":"B","CHEM":"B"}'),
('S0140','S0140/0010','M','I',7,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"B","ENGL":"A","BIO":"B","B/MATH":"B","PHY":"A","CHEM":"A","E/D":"A"}'),
('S0140','S0140/0011','M','I',17,'{"CIV":"C","HIST":"C","GEO":"B","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"C","B/KEEPING":"B","COMM":"C"}'),
('S0140','S0140/0012','M','I',12,'{"CIV":"A","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"A","LIT ENG":"B"}'),
('S0140','S0140/0013','M','I',7,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","PHY":"A","CHEM":"A","E/D":"A"}'),
('S0140','S0140/0014','M','I',11,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"B","B/KEEPING":"A","COMM":"A"}'),
('S0140','S0140/0015','M','II',20,'{"CIV":"C","HIST":"C","GEO":"B","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"C","B/KEEPING":"C","COMM":"C"}'),
('S0140','S0140/0016','M','I',8,'{"CIV":"B","HIST":"A","GEO":"A","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"A","LIT ENG":"A"}'),
('S0140','S0140/0017','M','I',14,'{"CIV":"B","HIST":"C","GEO":"B","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"B","PHY":"C","CHEM":"B","E/D":"B"}'),
('S0140','S0140/0018','M','I',12,'{"CIV":"A","HIST":"C","GEO":"B","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"A","PHY":"B","CHEM":"B","E/D":"C"}'),
('S0140','S0140/0019','M','I',12,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0140','S0140/0020','M','I',7,'{"CIV":"B","HIST":"A","GEO":"B","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","PHY":"A","CHEM":"A"}'),
('S1601','S1601/0001','M','I',9,'{"CIV":"A","HIST":"B","GEO":"B","KISW":"B","ENGL":"A","BIO":"A","B/MATH":"B","PHY":"A","CHEM":"A","E/D":"B"}'),
('S1601','S1601/0002','M','I',14,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"C","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"C"}'),
('S1601','S1601/0003','M','I',13,'{"CIV":"A","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"C"}'),
('S1601','S1601/0004','M','II',18,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"C","LIT ENG":"B"}'),
('S1601','S1601/0005','M','II',18,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"C","PHY":"C","CHEM":"C"}'),
('S1601','S1601/0006','M','I',16,'{"CIV":"B","HIST":"B","GEO":"C","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"C"}'),
('S1601','S1601/0007','M','I',11,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"B","ENGL":"B","BIO":"A","B/MATH":"A","LIT ENG":"B"}'),
('S1601','S1601/0008','M','I',13,'{"CIV":"B","HIST":"C","GEO":"C","KISW":"B","ENGL":"A","BIO":"C","B/MATH":"B","PHY":"B","CHEM":"B","E/D":"B"}'),
('S1601','S1601/0009','M','I',10,'{"CIV":"A","HIST":"B","GEO":"B","KISW":"B","ENGL":"A","BIO":"A","B/MATH":"B","B/KEEPING":"B","COMM":"A"}'),
('S1601','S1601/0010','M','I',16,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"A","LIT ENG":"C"}'),
('S1601','S1601/0011','M','I',16,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"B","ENGL":"C","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"C","E/D":"B"}'),
('S1601','S1601/0012','M','I',17,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","B/KEEPING":"C","COMM":"B"}'),
('S1601','S1601/0013','M','I',15,'{"CIV":"B","HIST":"C","GEO":"B","KISW":"B","ENGL":"B","BIO":"C","B/MATH":"B","PHY":"B","CHEM":"C","E/D":"C"}'),
('S1601','S1601/0014','M','II',18,'{"CIV":"B","HIST":"C","GEO":"C","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"C","B/KEEPING":"B","COMM":"B"}'),
('S1601','S1601/0015','M','I',15,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","LIT ENG":"B"}'),
('S1601','S1601/0016','M','I',10,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"A","ENGL":"A","BIO":"B","B/MATH":"A","LIT ENG":"B"}'),
('S1601','S1601/0017','M','I',11,'{"CIV":"A","HIST":"B","GEO":"B","KISW":"B","ENGL":"A","BIO":"A","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S1601','S1601/0018','M','I',9,'{"CIV":"A","HIST":"B","GEO":"B","KISW":"B","ENGL":"A","BIO":"A","B/MATH":"A","B/KEEPING":"A","COMM":"B"}'),
('S1601','S1601/0019','M','I',15,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","B/KEEPING":"C","COMM":"B"}'),
('S1601','S1601/0020','M','I',12,'{"CIV":"B","HIST":"A","GEO":"B","KISW":"B","ENGL":"B","BIO":"A","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0189','S0189/0001','M','I',11,'{"CIV":"B","HIST":"A","GEO":"B","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"A","LIT ENG":"B"}'),
('S0189','S0189/0002','M','I',9,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"A","B/MATH":"A","PHY":"A","CHEM":"A","E/D":"A"}'),
('S0189','S0189/0003','M','I',7,'{"CIV":"B","HIST":"A","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","B/KEEPING":"A","COMM":"A"}'),
('S0189','S0189/0004','M','I',11,'{"CIV":"B","HIST":"A","GEO":"B","KISW":"A","ENGL":"C","BIO":"A","B/MATH":"B","LIT ENG":"B"}'),
('S0189','S0189/0005','M','I',7,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","PHY":"A","CHEM":"A"}'),
('S0189','S0189/0006','M','I',11,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"A","B/MATH":"A","PHY":"B","CHEM":"B","E/D":"B"}'),
('S0189','S0189/0007','M','I',11,'{"CIV":"B","HIST":"B","GEO":"C","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"A","PHY":"A","CHEM":"A"}'),
('S0189','S0189/0008','M','I',9,'{"CIV":"B","HIST":"A","GEO":"B","KISW":"B","ENGL":"B","BIO":"A","B/MATH":"B","B/KEEPING":"A","COMM":"A"}'),
('S0189','S0189/0009','M','I',11,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0189','S0189/0010','M','I',8,'{"CIV":"B","HIST":"A","GEO":"B","KISW":"B","ENGL":"A","BIO":"A","B/MATH":"A","PHY":"A","CHEM":"B"}'),
('S0189','S0189/0011','M','I',17,'{"CIV":"C","HIST":"B","GEO":"C","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"C","LIT ENG":"C"}'),
('S0189','S0189/0012','M','I',13,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"B","PHY":"C","CHEM":"B","E/D":"B"}'),
('S0189','S0189/0013','M','I',11,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"B","LIT ENG":"B"}'),
('S0189','S0189/0014','M','I',11,'{"CIV":"B","HIST":"A","GEO":"A","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"B","LIT ENG":"A"}'),
('S0189','S0189/0015','M','I',9,'{"CIV":"A","HIST":"A","GEO":"B","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"A","PHY":"B","CHEM":"B"}'),
('S0189','S0189/0016','M','I',7,'{"CIV":"B","HIST":"A","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","LIT ENG":"A"}'),
('S0189','S0189/0017','M','I',11,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"A"}'),
('S0189','S0189/0018','M','I',8,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"B","E/D":"A"}'),
('S0189','S0189/0019','M','I',11,'{"CIV":"A","HIST":"A","GEO":"B","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0189','S0189/0020','M','I',11,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"B","B/KEEPING":"A","COMM":"B"}'),
('S0248','S0248/0001','F','I',11,'{"CIV":"B","HIST":"A","GEO":"C","KISW":"A","ENGL":"A","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0248','S0248/0002','F','I',12,'{"CIV":"A","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"A","PHY":"B","CHEM":"B"}'),
('S0248','S0248/0003','F','I',7,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","LIT ENG":"A"}'),
('S0248','S0248/0004','F','I',11,'{"CIV":"A","HIST":"A","GEO":"B","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"A","B/KEEPING":"B","COMM":"B"}'),
('S0248','S0248/0005','F','I',7,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","B/KEEPING":"B","COMM":"A"}'),
('S0248','S0248/0006','F','I',9,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"B","LIT ENG":"A"}'),
('S0248','S0248/0007','F','I',10,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"B","ENGL":"A","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0248','S0248/0008','F','I',12,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"A","ENGL":"B","BIO":"C","B/MATH":"B","B/KEEPING":"B","COMM":"A"}'),
('S0248','S0248/0009','F','I',12,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"B","ENGL":"B","BIO":"A","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0248','S0248/0010','F','II',18,'{"CIV":"B","HIST":"C","GEO":"B","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"B","B/KEEPING":"C","COMM":"C"}'),
('S0248','S0248/0011','F','I',9,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"B","PHY":"A","CHEM":"B"}'),
('S0248','S0248/0012','F','I',16,'{"CIV":"B","HIST":"B","GEO":"C","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","B/KEEPING":"C","COMM":"B"}'),
('S0248','S0248/0013','F','I',13,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"C","ENGL":"B","BIO":"A","B/MATH":"C","B/KEEPING":"C","COMM":"B"}'),
('S0248','S0248/0014','F','I',11,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"A","PHY":"A","CHEM":"A","E/D":"B"}'),
('S0248','S0248/0015','F','I',11,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"B","PHY":"A","CHEM":"B"}'),
('S0248','S0248/0016','F','I',15,'{"CIV":"C","HIST":"B","GEO":"C","KISW":"B","ENGL":"B","BIO":"C","B/MATH":"B","PHY":"B","CHEM":"C","E/D":"B"}'),
('S0248','S0248/0017','F','I',17,'{"CIV":"C","HIST":"C","GEO":"B","KISW":"B","ENGL":"C","BIO":"C","B/MATH":"B","LIT ENG":"B"}'),
('S0248','S0248/0018','F','I',7,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","LIT ENG":"A"}'),
('S0248','S0248/0019','F','I',7,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"A","B/KEEPING":"A","COMM":"A"}'),
('S0248','S0248/0020','F','I',14,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"C","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"C"}'),
('S0147','S0147/0001','M','II',18,'{"CIV":"C","HIST":"B","GEO":"C","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"C","B/KEEPING":"B","COMM":"C"}'),
('S0147','S0147/0002','M','I',8,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"A","PHY":"A","CHEM":"B","E/D":"A"}'),
('S0147','S0147/0003','M','I',16,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"C","ENGL":"B","BIO":"C","B/MATH":"B","LIT ENG":"B"}'),
('S0147','S0147/0004','M','I',8,'{"CIV":"A","HIST":"A","GEO":"A","KISW":"B","ENGL":"A","BIO":"A","B/MATH":"A","LIT ENG":"B"}'),
('S0147','S0147/0005','M','I',14,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"B","E/D":"B"}'),
('S0147','S0147/0006','M','I',14,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0147','S0147/0007','M','I',9,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"A","ENGL":"A","BIO":"B","B/MATH":"B","PHY":"A","CHEM":"A","E/D":"B"}'),
('S0147','S0147/0008','M','I',13,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"B","PHY":"B","CHEM":"B"}'),
('S0147','S0147/0009','M','II',18,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"B","ENGL":"C","BIO":"C","B/MATH":"B","LIT ENG":"C"}'),
('S0147','S0147/0010','M','II',20,'{"CIV":"D","HIST":"D","GEO":"C","KISW":"C","ENGL":"B","BIO":"D","B/MATH":"B","B/KEEPING":"C","COMM":"C"}'),
('S0147','S0147/0011','M','I',16,'{"CIV":"B","HIST":"C","GEO":"B","KISW":"C","ENGL":"B","BIO":"C","B/MATH":"C","PHY":"B","CHEM":"B"}'),
('S0147','S0147/0012','M','II',19,'{"CIV":"C","HIST":"C","GEO":"B","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"C","B/KEEPING":"B","COMM":"C"}'),
('S0147','S0147/0013','M','I',16,'{"CIV":"B","HIST":"C","GEO":"B","KISW":"C","ENGL":"B","BIO":"C","B/MATH":"C","B/KEEPING":"C","COMM":"B"}'),
('S0147','S0147/0014','M','I',9,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"A","LIT ENG":"B"}'),
('S0147','S0147/0015','M','I',10,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"A","LIT ENG":"A"}'),
('S0147','S0147/0016','M','I',11,'{"CIV":"B","HIST":"A","GEO":"B","KISW":"B","ENGL":"A","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0147','S0147/0017','M','I',9,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0147','S0147/0018','M','I',16,'{"CIV":"B","HIST":"B","GEO":"C","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","PHY":"C","CHEM":"B","E/D":"C"}'),
('S0147','S0147/0019','M','I',12,'{"CIV":"C","HIST":"C","GEO":"B","KISW":"B","ENGL":"A","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"B","E/D":"B"}'),
('S0147','S0147/0020','M','I',15,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"B"}'),
('S0104','S0104/0001','M','II',18,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"B","LIT ENG":"C"}'),
('S0104','S0104/0002','M','I',12,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"C","B/KEEPING":"A","COMM":"B"}'),
('S0104','S0104/0003','M','I',13,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"A","ENGL":"B","BIO":"C","B/MATH":"B","PHY":"B","CHEM":"B"}'),
('S0104','S0104/0004','M','I',14,'{"CIV":"B","HIST":"C","GEO":"B","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0104','S0104/0005','M','I',12,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"C","ENGL":"A","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"A"}'),
('S0104','S0104/0006','M','I',15,'{"CIV":"C","HIST":"B","GEO":"C","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"C","B/KEEPING":"B","COMM":"B"}'),
('S0104','S0104/0007','M','I',14,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"B","PHY":"C","CHEM":"B","E/D":"B"}'),
('S0104','S0104/0008','M','I',13,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"B","LIT ENG":"B"}'),
('S0104','S0104/0009','M','I',10,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"A","ENGL":"B","BIO":"C","B/MATH":"C","PHY":"A","CHEM":"B","E/D":"B"}'),
('S0104','S0104/0010','M','I',16,'{"CIV":"B","HIST":"C","GEO":"C","KISW":"B","ENGL":"C","BIO":"B","B/MATH":"B","LIT ENG":"C"}'),
('S0104','S0104/0011','M','I',13,'{"CIV":"B","HIST":"C","GEO":"B","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"B","PHY":"C","CHEM":"C","E/D":"B"}'),
('S0104','S0104/0012','M','III',23,'{"CIV":"C","HIST":"C","GEO":"D","KISW":"D","ENGL":"D","BIO":"B","B/MATH":"D","PHY":"D","CHEM":"C"}'),
('S0104','S0104/0013','M','II',19,'{"CIV":"D","HIST":"D","GEO":"B","KISW":"C","ENGL":"B","BIO":"C","B/MATH":"C","LIT ENG":"B"}'),
('S0104','S0104/0014','M','I',17,'{"CIV":"B","HIST":"C","GEO":"C","KISW":"B","ENGL":"B","BIO":"C","B/MATH":"C","B/KEEPING":"C","COMM":"C"}'),
('S0104','S0104/0015','M','I',8,'{"CIV":"A","HIST":"B","GEO":"A","KISW":"A","ENGL":"A","BIO":"A","B/MATH":"B","PHY":"A","CHEM":"B","E/D":"B"}'),
('S0104','S0104/0016','M','II',18,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"B","ENGL":"C","BIO":"C","B/MATH":"C","PHY":"C","CHEM":"B"}'),
('S0104','S0104/0017','M','I',11,'{"CIV":"B","HIST":"C","GEO":"B","KISW":"C","ENGL":"A","BIO":"B","B/MATH":"B","PHY":"A","CHEM":"A"}'),
('S0104','S0104/0018','M','I',16,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"C","LIT ENG":"B"}'),
('S0104','S0104/0019','M','I',12,'{"CIV":"B","HIST":"A","GEO":"B","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0104','S0104/0020','M','I',14,'{"CIV":"A","HIST":"C","GEO":"C","KISW":"A","ENGL":"B","BIO":"C","B/MATH":"B","LIT ENG":"B"}'),
('S0153','S0153/0001','M','I',16,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","LIT ENG":"B"}'),
('S0153','S0153/0002','M','I',13,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"B","ENGL":"A","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"B"}'),
('S0153','S0153/0003','M','II',18,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"B","E/D":"C"}'),
('S0153','S0153/0004','M','I',15,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0153','S0153/0005','M','II',21,'{"CIV":"D","HIST":"D","GEO":"C","KISW":"C","ENGL":"C","BIO":"D","B/MATH":"C","PHY":"C","CHEM":"C","E/D":"C"}'),
('S0153','S0153/0006','M','I',13,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"A","ENGL":"C","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"B"}'),
('S0153','S0153/0007','M','II',18,'{"CIV":"B","HIST":"C","GEO":"C","KISW":"B","ENGL":"C","BIO":"B","B/MATH":"D","PHY":"B","CHEM":"B","E/D":"C"}'),
('S0153','S0153/0008','M','I',13,'{"CIV":"C","HIST":"A","GEO":"B","KISW":"B","ENGL":"B","BIO":"C","B/MATH":"B","PHY":"B","CHEM":"C","E/D":"B"}'),
('S0153','S0153/0009','M','I',12,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"B","ENGL":"A","BIO":"C","B/MATH":"B","PHY":"B","CHEM":"A"}'),
('S0153','S0153/0010','M','I',11,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"B","LIT ENG":"A"}'),
('S0153','S0153/0011','M','I',17,'{"CIV":"B","HIST":"B","GEO":"C","KISW":"B","ENGL":"B","BIO":"C","B/MATH":"C","LIT ENG":"C"}'),
('S0153','S0153/0012','M','I',15,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"C","PHY":"B","CHEM":"B","E/D":"B"}'),
('S0153','S0153/0013','M','I',9,'{"CIV":"B","HIST":"A","GEO":"A","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"A","LIT ENG":"B"}'),
('S0153','S0153/0014','M','I',17,'{"CIV":"B","HIST":"C","GEO":"C","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"C","PHY":"B","CHEM":"C","E/D":"B"}'),
('S0153','S0153/0015','M','I',10,'{"CIV":"B","HIST":"B","GEO":"A","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"A","PHY":"B","CHEM":"B"}'),
('S0153','S0153/0016','M','I',14,'{"CIV":"B","HIST":"C","GEO":"A","KISW":"B","ENGL":"C","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"C","E/D":"B"}'),
('S0153','S0153/0017','M','I',16,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"B","E/D":"C"}'),
('S0153','S0153/0018','M','I',10,'{"CIV":"A","HIST":"B","GEO":"B","KISW":"B","ENGL":"A","BIO":"A","B/MATH":"A","PHY":"B","CHEM":"B","E/D":"B"}'),
('S0153','S0153/0019','M','I',14,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0153','S0153/0020','M','I',11,'{"CIV":"B","HIST":"A","GEO":"C","KISW":"A","ENGL":"A","BIO":"C","B/MATH":"A","LIT ENG":"B"}'),
('S0217','S0217/0001','F','I',17,'{"CIV":"C","HIST":"B","GEO":"C","KISW":"B","ENGL":"B","BIO":"C","B/MATH":"B","B/KEEPING":"C","COMM":"C"}'),
('S0217','S0217/0002','F','III',23,'{"CIV":"C","HIST":"C","GEO":"D","KISW":"C","ENGL":"D","BIO":"D","B/MATH":"C","PHY":"D","CHEM":"C"}'),
('S0217','S0217/0003','F','I',12,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"A","ENGL":"B","BIO":"A","B/MATH":"B","PHY":"B","CHEM":"B","E/D":"B"}'),
('S0217','S0217/0004','F','I',16,'{"CIV":"B","HIST":"C","GEO":"C","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"C","B/KEEPING":"B","COMM":"C"}'),
('S0217','S0217/0005','F','I',12,'{"CIV":"B","HIST":"A","GEO":"B","KISW":"B","ENGL":"A","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"B"}'),
('S0217','S0217/0006','F','I',13,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"A","PHY":"B","CHEM":"B","E/D":"B"}'),
('S0217','S0217/0007','F','I',14,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"C","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"C"}'),
('S0217','S0217/0008','F','I',16,'{"CIV":"C","HIST":"B","GEO":"C","KISW":"B","ENGL":"C","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"A"}'),
('S0217','S0217/0009','F','I',13,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"A","B/MATH":"B","B/KEEPING":"B","COMM":"C"}'),
('S0217','S0217/0010','F','II',20,'{"CIV":"B","HIST":"C","GEO":"C","KISW":"C","ENGL":"D","BIO":"C","B/MATH":"C","PHY":"C","CHEM":"C","E/D":"D"}'),
('S0217','S0217/0011','F','II',20,'{"CIV":"B","HIST":"C","GEO":"C","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"C","PHY":"C","CHEM":"C","E/D":"C"}'),
('S0217','S0217/0012','F','II',19,'{"CIV":"B","HIST":"C","GEO":"C","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"C","LIT ENG":"C"}'),
('S0217','S0217/0013','F','I',17,'{"CIV":"C","HIST":"B","GEO":"C","KISW":"B","ENGL":"C","BIO":"B","B/MATH":"C","PHY":"B","CHEM":"C","E/D":"B"}'),
('S0217','S0217/0014','F','III',22,'{"CIV":"D","HIST":"C","GEO":"D","KISW":"C","ENGL":"D","BIO":"C","B/MATH":"C","PHY":"C","CHEM":"C"}'),
('S0217','S0217/0015','F','I',13,'{"CIV":"B","HIST":"B","GEO":"C","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"B","PHY":"A","CHEM":"B","E/D":"B"}'),
('S0217','S0217/0016','F','II',18,'{"CIV":"B","HIST":"C","GEO":"C","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"C","PHY":"C","CHEM":"C"}'),
('S0217','S0217/0017','F','I',14,'{"CIV":"B","HIST":"B","GEO":"C","KISW":"B","ENGL":"C","BIO":"B","B/MATH":"C","B/KEEPING":"B","COMM":"B"}'),
('S0217','S0217/0018','F','I',11,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"A","BIO":"B","B/MATH":"A","B/KEEPING":"C","COMM":"A"}'),
('S0217','S0217/0019','F','I',10,'{"CIV":"B","HIST":"A","GEO":"B","KISW":"B","ENGL":"B","BIO":"A","B/MATH":"A","B/KEEPING":"B","COMM":"A"}'),
('S0217','S0217/0020','F','II',21,'{"CIV":"C","HIST":"C","GEO":"D","KISW":"C","ENGL":"C","BIO":"D","B/MATH":"C","B/KEEPING":"C","COMM":"C"}'),
('S0206','S0206/0001','F','IV',26,'{"CIV":"C","HIST":"D","GEO":"C","KISW":"D","ENGL":"D","BIO":"D","B/MATH":"D","PHY":"D","CHEM":"D"}'),
('S0206','S0206/0002','F','I',15,'{"CIV":"C","HIST":"C","GEO":"B","KISW":"B","ENGL":"B","BIO":"C","B/MATH":"C","PHY":"B","CHEM":"B","E/D":"B"}'),
('S0206','S0206/0003','F','II',21,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"C","PHY":"C","CHEM":"C","E/D":"C"}'),
('S0206','S0206/0004','F','I',16,'{"CIV":"B","HIST":"B","GEO":"C","KISW":"C","ENGL":"B","BIO":"C","B/MATH":"B","LIT ENG":"B"}'),
('S0206','S0206/0005','F','I',16,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"C","ENGL":"B","BIO":"C","B/MATH":"C","LIT ENG":"B"}'),
('S0206','S0206/0006','F','I',16,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"C","B/MATH":"C","PHY":"C","CHEM":"B","E/D":"B"}'),
('S0206','S0206/0007','F','II',21,'{"CIV":"C","HIST":"D","GEO":"D","KISW":"C","ENGL":"D","BIO":"B","B/MATH":"C","PHY":"C","CHEM":"C"}'),
('S0206','S0206/0008','F','I',17,'{"CIV":"B","HIST":"B","GEO":"C","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"C","PHY":"C","CHEM":"B","E/D":"B"}'),
('S0206','S0206/0009','F','I',16,'{"CIV":"C","HIST":"B","GEO":"C","KISW":"C","ENGL":"B","BIO":"C","B/MATH":"C","B/KEEPING":"C","COMM":"C"}'),
('S0206','S0206/0010','F','III',22,'{"CIV":"C","HIST":"D","GEO":"C","KISW":"C","ENGL":"D","BIO":"C","B/MATH":"D","LIT ENG":"C"}'),
('S0206','S0206/0011','F','III',22,'{"CIV":"C","HIST":"C","GEO":"D","KISW":"C","ENGL":"D","BIO":"C","B/MATH":"F","PHY":"C","CHEM":"C"}'),
('S0206','S0206/0012','F','I',16,'{"CIV":"B","HIST":"B","GEO":"C","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"B","PHY":"C","CHEM":"C","E/D":"B"}'),
('S0206','S0206/0013','F','II',18,'{"CIV":"C","HIST":"C","GEO":"D","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","PHY":"D","CHEM":"C","E/D":"B"}'),
('S0206','S0206/0014','F','II',19,'{"CIV":"C","HIST":"B","GEO":"C","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"C"}'),
('S0206','S0206/0015','F','I',17,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"C","ENGL":"B","BIO":"C","B/MATH":"C","B/KEEPING":"B","COMM":"C"}'),
('S0206','S0206/0016','F','I',14,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"C","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0206','S0206/0017','F','ABS',NULL,'{"CIV":"ABS","HIST":"ABS","GEO":"ABS","KISW":"ABS","ENGL":"ABS","BIO":"ABS","B/MATH":"ABS","PHY":"ABS","CHEM":"ABS","E/D":"ABS"}'),
('S0206','S0206/0018','F','II',20,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"D","ENGL":"B","BIO":"C","B/MATH":"C","PHY":"C","CHEM":"C"}'),
('S0206','S0206/0019','F','III',22,'{"CIV":"C","HIST":"C","GEO":"D","KISW":"D","ENGL":"C","BIO":"D","B/MATH":"D","PHY":"C","CHEM":"C"}'),
('S0206','S0206/0020','F','II',20,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"B","LIT ENG":"C"}'),
('S0201','S0201/0001','F','I',15,'{"CIV":"B","HIST":"C","GEO":"B","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","B/KEEPING":"B","COMM":"B"}'),
('S0201','S0201/0002','F','I',14,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"B","PHY":"B","CHEM":"B","E/D":"B"}'),
('S0201','S0201/0003','F','III',25,'{"CIV":"D","HIST":"D","GEO":"D","KISW":"D","ENGL":"D","BIO":"C","B/MATH":"D","PHY":"C","CHEM":"C","E/D":"D"}'),
('S0201','S0201/0004','F','I',16,'{"CIV":"B","HIST":"C","GEO":"B","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"C","PHY":"C","CHEM":"C","E/D":"B"}'),
('S0201','S0201/0005','F','III',25,'{"CIV":"D","HIST":"D","GEO":"C","KISW":"D","ENGL":"D","BIO":"C","B/MATH":"C","LIT ENG":"D"}'),
('S0201','S0201/0006','F','II',18,'{"CIV":"B","HIST":"B","GEO":"C","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"C","LIT ENG":"B"}'),
('S0201','S0201/0007','F','I',16,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"B","LIT ENG":"B"}'),
('S0201','S0201/0008','F','II',21,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"C","PHY":"C","CHEM":"D"}'),
('S0201','S0201/0009','F','I',16,'{"CIV":"B","HIST":"B","GEO":"C","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","PHY":"C","CHEM":"C"}'),
('S0201','S0201/0010','F','II',20,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"C","ENGL":"B","BIO":"C","B/MATH":"C","PHY":"D","CHEM":"C","E/D":"C"}'),
('S0201','S0201/0011','F','I',16,'{"CIV":"B","HIST":"C","GEO":"C","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"C","PHY":"C","CHEM":"B","E/D":"B"}'),
('S0201','S0201/0012','F','III',24,'{"CIV":"D","HIST":"C","GEO":"D","KISW":"C","ENGL":"D","BIO":"D","B/MATH":"D","PHY":"C","CHEM":"C"}'),
('S0201','S0201/0013','F','II',19,'{"CIV":"C","HIST":"C","GEO":"D","KISW":"C","ENGL":"C","BIO":"B","B/MATH":"B","LIT ENG":"C"}'),
('S0201','S0201/0014','F','II',21,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"C","LIT ENG":"C"}'),
('S0201','S0201/0015','F','III',24,'{"CIV":"D","HIST":"D","GEO":"D","KISW":"D","ENGL":"C","BIO":"C","B/MATH":"C","LIT ENG":"D"}'),
('S0201','S0201/0016','F','I',11,'{"CIV":"B","HIST":"C","GEO":"A","KISW":"A","ENGL":"B","BIO":"B","B/MATH":"C","PHY":"C","CHEM":"C","E/D":"A"}'),
('S0201','S0201/0017','F','ABS',NULL,'{"CIV":"ABS","HIST":"ABS","GEO":"ABS","KISW":"ABS","ENGL":"ABS","BIO":"ABS","B/MATH":"ABS","PHY":"ABS","CHEM":"ABS"}'),
('S0201','S0201/0018','F','I',16,'{"CIV":"C","HIST":"C","GEO":"B","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"B","LIT ENG":"C"}'),
('S0201','S0201/0019','F','III',24,'{"CIV":"C","HIST":"C","GEO":"D","KISW":"C","ENGL":"D","BIO":"D","B/MATH":"C","LIT ENG":"D"}'),
('S0201','S0201/0020','F','III',23,'{"CIV":"C","HIST":"C","GEO":"D","KISW":"D","ENGL":"D","BIO":"D","B/MATH":"C","LIT ENG":"C"}'),
('S0345','S0345/0001','F','III',25,'{"CIV":"C","HIST":"D","GEO":"C","KISW":"C","ENGL":"D","BIO":"D","B/MATH":"D","B/KEEPING":"D","COMM":"D"}'),
('S0345','S0345/0002','F','II',19,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"C","ENGL":"B","BIO":"C","B/MATH":"B","PHY":"C","CHEM":"C","E/D":"C"}'),
('S0345','S0345/0003','F','I',15,'{"CIV":"C","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"B","B/KEEPING":"C","COMM":"C"}'),
('S0345','S0345/0004','F','II',18,'{"CIV":"C","HIST":"C","GEO":"B","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"B","LIT ENG":"B"}'),
('S0345','S0345/0005','F','III',24,'{"CIV":"D","HIST":"D","GEO":"D","KISW":"D","ENGL":"D","BIO":"C","B/MATH":"D","PHY":"D","CHEM":"C"}'),
('S0345','S0345/0006','F','II',21,'{"CIV":"C","HIST":"D","GEO":"D","KISW":"D","ENGL":"D","BIO":"C","B/MATH":"D","B/KEEPING":"D","COMM":"C"}'),
('S0345','S0345/0007','F','IV',26,'{"CIV":"D","HIST":"D","GEO":"D","KISW":"D","ENGL":"D","BIO":"C","B/MATH":"F","B/KEEPING":"D","COMM":"C"}'),
('S0345','S0345/0008','F','III',25,'{"CIV":"D","HIST":"C","GEO":"D","KISW":"D","ENGL":"F","BIO":"D","B/MATH":"C","B/KEEPING":"F","COMM":"F"}'),
('S0345','S0345/0009','F','III',22,'{"CIV":"D","HIST":"C","GEO":"D","KISW":"C","ENGL":"C","BIO":"D","B/MATH":"C","PHY":"D","CHEM":"C","E/D":"C"}'),
('S0345','S0345/0010','F','IV',26,'{"CIV":"D","HIST":"C","GEO":"C","KISW":"D","ENGL":"D","BIO":"D","B/MATH":"D","PHY":"D","CHEM":"D"}'),
('S0345','S0345/0011','F','III',25,'{"CIV":"D","HIST":"D","GEO":"D","KISW":"D","ENGL":"C","BIO":"C","B/MATH":"D","PHY":"C","CHEM":"D"}'),
('S0345','S0345/0012','F','I',14,'{"CIV":"B","HIST":"B","GEO":"B","KISW":"B","ENGL":"B","BIO":"B","B/MATH":"C","B/KEEPING":"B","COMM":"B"}'),
('S0345','S0345/0013','F','III',23,'{"CIV":"D","HIST":"D","GEO":"D","KISW":"D","ENGL":"D","BIO":"D","B/MATH":"D","PHY":"C","CHEM":"C"}'),
('S0345','S0345/0014','F','II',21,'{"CIV":"D","HIST":"C","GEO":"D","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"C","PHY":"D","CHEM":"C"}'),
('S0345','S0345/0015','F','III',24,'{"CIV":"D","HIST":"D","GEO":"D","KISW":"D","ENGL":"D","BIO":"C","B/MATH":"C","LIT ENG":"D"}'),
('S0345','S0345/0016','F','II',18,'{"CIV":"B","HIST":"C","GEO":"C","KISW":"B","ENGL":"C","BIO":"C","B/MATH":"B","LIT ENG":"B"}'),
('S0345','S0345/0017','F','ABS',NULL,'{"CIV":"ABS","HIST":"ABS","GEO":"ABS","KISW":"ABS","ENGL":"ABS","BIO":"ABS","B/MATH":"ABS","PHY":"ABS","CHEM":"ABS","E/D":"ABS"}'),
('S0345','S0345/0018','F','III',25,'{"CIV":"D","HIST":"D","GEO":"D","KISW":"D","ENGL":"D","BIO":"D","B/MATH":"C","LIT ENG":"C"}'),
('S0345','S0345/0019','F','IV',27,'{"CIV":"D","HIST":"D","GEO":"F","KISW":"C","ENGL":"F","BIO":"C","B/MATH":"D","LIT ENG":"D"}'),
('S0345','S0345/0020','F','II',19,'{"CIV":"B","HIST":"C","GEO":"C","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"C","LIT ENG":"B"}'),
('S0138','S0138/0001','M','III',23,'{"CIV":"C","HIST":"D","GEO":"C","KISW":"D","ENGL":"D","BIO":"D","B/MATH":"C","PHY":"C","CHEM":"C"}'),
('S0138','S0138/0002','M','II',21,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"C","PHY":"C","CHEM":"C","E/D":"C"}'),
('S0138','S0138/0003','M','IV',31,'{"CIV":"F","HIST":"D","GEO":"D","KISW":"F","ENGL":"F","BIO":"F","B/MATH":"D","B/KEEPING":"F","COMM":"D"}'),
('S0138','S0138/0004','M','III',25,'{"CIV":"D","HIST":"D","GEO":"C","KISW":"C","ENGL":"D","BIO":"D","B/MATH":"D","PHY":"C","CHEM":"D","E/D":"D"}'),
('S0138','S0138/0005','M','IV',29,'{"CIV":"D","HIST":"F","GEO":"F","KISW":"D","ENGL":"D","BIO":"F","B/MATH":"D","PHY":"D","CHEM":"D"}'),
('S0138','S0138/0006','M','III',23,'{"CIV":"D","HIST":"C","GEO":"C","KISW":"D","ENGL":"D","BIO":"C","B/MATH":"C","B/KEEPING":"D","COMM":"C"}'),
('S0138','S0138/0007','M','IV',28,'{"CIV":"F","HIST":"D","GEO":"D","KISW":"F","ENGL":"D","BIO":"D","B/MATH":"D","PHY":"D","CHEM":"F","E/D":"D"}'),
('S0138','S0138/0008','M','III',22,'{"CIV":"D","HIST":"D","GEO":"C","KISW":"D","ENGL":"C","BIO":"C","B/MATH":"D","PHY":"C","CHEM":"C","E/D":"C"}'),
('S0138','S0138/0009','M','IV',28,'{"CIV":"D","HIST":"F","GEO":"D","KISW":"D","ENGL":"D","BIO":"F","B/MATH":"D","PHY":"D","CHEM":"D","E/D":"D"}'),
('S0138','S0138/0010','M','IV',29,'{"CIV":"F","HIST":"F","GEO":"D","KISW":"D","ENGL":"F","BIO":"F","B/MATH":"F","PHY":"D","CHEM":"D","E/D":"F"}'),
('S0138','S0138/0011','M','IV',31,'{"CIV":"F","HIST":"F","GEO":"F","KISW":"F","ENGL":"F","BIO":"F","B/MATH":"D","B/KEEPING":"F","COMM":"D"}'),
('S0138','S0138/0012','M','I',17,'{"CIV":"B","HIST":"D","GEO":"C","KISW":"C","ENGL":"B","BIO":"B","B/MATH":"B","LIT ENG":"C"}'),
('S0138','S0138/0013','M','II',20,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"B","ENGL":"C","BIO":"D","B/MATH":"D","B/KEEPING":"C","COMM":"C"}'),
('S0138','S0138/0014','M','IV',26,'{"CIV":"D","HIST":"D","GEO":"D","KISW":"D","ENGL":"D","BIO":"D","B/MATH":"C","B/KEEPING":"D","COMM":"C"}'),
('S0138','S0138/0015','M','III',25,'{"CIV":"D","HIST":"D","GEO":"C","KISW":"D","ENGL":"D","BIO":"D","B/MATH":"D","PHY":"D","CHEM":"C","E/D":"D"}'),
('S0138','S0138/0016','M','III',24,'{"CIV":"D","HIST":"C","GEO":"C","KISW":"D","ENGL":"C","BIO":"D","B/MATH":"D","B/KEEPING":"D","COMM":"D"}'),
('S0138','S0138/0017','M','ABS',NULL,'{"CIV":"ABS","HIST":"ABS","GEO":"ABS","KISW":"ABS","ENGL":"ABS","BIO":"ABS","B/MATH":"ABS","PHY":"ABS","CHEM":"ABS"}'),
('S0138','S0138/0018','M','III',23,'{"CIV":"D","HIST":"C","GEO":"D","KISW":"C","ENGL":"C","BIO":"F","B/MATH":"C","LIT ENG":"C"}'),
('S0138','S0138/0019','M','III',24,'{"CIV":"D","HIST":"C","GEO":"C","KISW":"D","ENGL":"C","BIO":"C","B/MATH":"D","B/KEEPING":"D","COMM":"D"}'),
('S0138','S0138/0020','M','II',20,'{"CIV":"D","HIST":"C","GEO":"C","KISW":"C","ENGL":"B","BIO":"C","B/MATH":"C","LIT ENG":"B"}'),
('S0330','S0330/0001','M','III',22,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"D","ENGL":"C","BIO":"D","B/MATH":"C","PHY":"C","CHEM":"D"}'),
('S0330','S0330/0002','F','0',34,'{"CIV":"F","HIST":"F","GEO":"F","KISW":"F","ENGL":"F","BIO":"F","B/MATH":"F","PHY":"F","CHEM":"D"}'),
('S0330','S0330/0003','F','IV',31,'{"CIV":"D","HIST":"D","GEO":"F","KISW":"F","ENGL":"D","BIO":"F","B/MATH":"D","PHY":"F","CHEM":"F"}'),
('S0330','S0330/0004','M','IV',30,'{"CIV":"F","HIST":"D","GEO":"F","KISW":"D","ENGL":"F","BIO":"F","B/MATH":"D","B/KEEPING":"D","COMM":"D"}'),
('S0330','S0330/0005','M','II',21,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"C","PHY":"D","CHEM":"C","E/D":"C"}'),
('S0330','S0330/0006','F','IV',28,'{"CIV":"D","HIST":"D","GEO":"D","KISW":"D","ENGL":"D","BIO":"D","B/MATH":"D","LIT ENG":"D"}'),
('S0330','S0330/0007','F','III',24,'{"CIV":"C","HIST":"D","GEO":"C","KISW":"C","ENGL":"D","BIO":"C","B/MATH":"C","PHY":"D","CHEM":"D"}'),
('S0330','S0330/0008','F','IV',33,'{"CIV":"D","HIST":"F","GEO":"F","KISW":"F","ENGL":"D","BIO":"F","B/MATH":"F","PHY":"F","CHEM":"F"}'),
('S0330','S0330/0009','M','IV',27,'{"CIV":"D","HIST":"C","GEO":"F","KISW":"D","ENGL":"D","BIO":"F","B/MATH":"D","PHY":"F","CHEM":"F","E/D":"D"}'),
('S0330','S0330/0010','F','IV',31,'{"CIV":"F","HIST":"D","GEO":"F","KISW":"F","ENGL":"F","BIO":"D","B/MATH":"D","B/KEEPING":"F","COMM":"F"}'),
('S0330','S0330/0011','F','IV',30,'{"CIV":"F","HIST":"D","GEO":"D","KISW":"F","ENGL":"D","BIO":"D","B/MATH":"D","LIT ENG":"F"}'),
('S0330','S0330/0012','M','III',23,'{"CIV":"C","HIST":"C","GEO":"D","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"D","B/KEEPING":"D","COMM":"D"}'),
('S0330','S0330/0013','M','IV',27,'{"CIV":"F","HIST":"D","GEO":"F","KISW":"F","ENGL":"D","BIO":"C","B/MATH":"C","LIT ENG":"D"}'),
('S0330','S0330/0014','M','IV',29,'{"CIV":"F","HIST":"D","GEO":"F","KISW":"F","ENGL":"F","BIO":"D","B/MATH":"D","B/KEEPING":"F","COMM":"D"}'),
('S0330','S0330/0015','F','IV',27,'{"CIV":"D","HIST":"C","GEO":"F","KISW":"F","ENGL":"F","BIO":"F","B/MATH":"F","LIT ENG":"F"}'),
('S0330','S0330/0016','M','IV',30,'{"CIV":"F","HIST":"D","GEO":"F","KISW":"F","ENGL":"F","BIO":"F","B/MATH":"F","PHY":"F","CHEM":"F"}'),
('S0330','S0330/0017','F','ABS',NULL,'{"CIV":"ABS","HIST":"ABS","GEO":"ABS","KISW":"ABS","ENGL":"ABS","BIO":"ABS","B/MATH":"ABS","PHY":"ABS","CHEM":"ABS"}'),
('S0330','S0330/0018','F','IV',26,'{"CIV":"D","HIST":"D","GEO":"D","KISW":"F","ENGL":"C","BIO":"D","B/MATH":"C","LIT ENG":"D"}'),
('S0330','S0330/0019','F','II',21,'{"CIV":"C","HIST":"C","GEO":"C","KISW":"C","ENGL":"C","BIO":"C","B/MATH":"C","LIT ENG":"B"}'),
('S0330','S0330/0020','M','IV',31,'{"CIV":"D","HIST":"D","GEO":"D","KISW":"F","ENGL":"F","BIO":"D","B/MATH":"F","PHY":"F","CHEM":"F"}');
