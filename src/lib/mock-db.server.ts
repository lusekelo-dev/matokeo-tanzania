// In-memory fallback database used when Supabase environment variables are not configured.
// Seeded with the repository's 15 sample Tanzanian schools and 300 student rows from
// drizzle/migrations/0000_create_schools_students_rankings.sql.

import { computeSubjectStats, overallGpa, studentRankKey, GRADE_POINTS, normalizeGrade } from "./gpa";
import type { Exam } from "./exams";
import { SEED_SCHOOLS, SEED_STUDENTS, type SeedSchool, type SeedStudent } from "./seed-data.server";

export type MockPayment = {
  id: string;
  phone: string;
  network: string;
  reference: string;
  plan: string;
  amount: number;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  reviewed_at: string | null;
  expires_at: string | null;
};

export type MockFeedback = {
  id: string;
  name: string;
  phone: string;
  message: string;
  created_at: string;
};

type SubjectRow = {
  exam_type: Exam;
  year: number;
  centre_number: string;
  subject: string;
  sat: number;
  a: number;
  b: number;
  c: number;
  d: number;
  f: number;
  gpa: number;
};

type SignInAttempt = {
  attempts: number;
  windowStart: number;
};

export function hasSupabasePublicEnv(): boolean {
  return Boolean(process.env["SUPABASE_URL"] && process.env["SUPABASE_PUBLISHABLE_KEY"]);
}

export function hasSupabaseAdminEnv(): boolean {
  return Boolean(process.env["SUPABASE_URL"] && process.env["SUPABASE_SERVICE_ROLE_KEY"]);
}

function schoolKey(exam: string, year: number, centre: string): string {
  return `${exam}:${year}:${centre.toUpperCase()}`;
}

function buildInitialState() {
  const schools = new Map<string, SeedSchool>();
  const students = new Map<string, SeedStudent[]>();
  const subjects = new Map<string, SubjectRow[]>();

  for (const s of SEED_SCHOOLS) {
    schools.set(schoolKey(s.exam_type, s.year, s.centre_number), { ...s });
  }
  for (const st of SEED_STUDENTS) {
    const key = schoolKey(st.exam_type, st.year, st.centre_number);
    const list = students.get(key) ?? [];
    list.push({ ...st, subjects: { ...st.subjects } });
    students.set(key, list);
  }
  for (const [key, list] of students.entries()) {
    const school = schools.get(key);
    if (!school) continue;
    const stats = computeSubjectStats(list);
    subjects.set(
      key,
      stats.map((x) => ({
        exam_type: school.exam_type,
        year: school.year,
        centre_number: school.centre_number,
        subject: x.code,
        sat: x.sat,
        a: x.a,
        b: x.b,
        c: x.c,
        d: x.d,
        f: x.f,
        gpa: x.gpa,
      })),
    );
  }

  return {
    schools,
    students,
    subjects,
    payments: [] as MockPayment[],
    feedback: [] as MockFeedback[],
    attempts: new Map<string, SignInAttempt>(),
  };
}

let state: ReturnType<typeof buildInitialState> | undefined;

function db() {
  if (!state) {
    console.warn("[AI Studio] Supabase env vars not configured — using in-memory database seeded with sample results.");
    state = buildInitialState();
  }
  return state;
}

function matchesLike(value: string, pattern: string): boolean {
  const needle = pattern.replace(/^%|%$/g, "").replace(/\\([%_\\])/g, "$1").toLowerCase();
  if (!needle) return true;
  return value.toLowerCase().includes(needle);
}

export function mockRankedSchoolsV2(params: {
  exam: Exam;
  year: number;
  subject: string;
  district: string;
  region: string;
  size: string;
  q: string;
  letter: string;
  limit: number;
  offset: number;
}) {
  const store = db();
  const base: Array<
    SeedSchool & {
      effectiveGpa: number | null;
      sat: number | null;
      a: number | null;
      b: number | null;
      c: number | null;
      d: number | null;
      f: number | null;
    }
  > = [];

  for (const s of store.schools.values()) {
    if (s.exam_type !== params.exam || s.year !== params.year) continue;
    if (params.region && s.region !== params.region) continue;
    if (params.district && s.district !== params.district) continue;
    if (params.size === "40plus" && s.total_candidates < 40) continue;
    if (params.size === "under40" && s.total_candidates >= 40) continue;

    let subjectRow: SubjectRow | undefined;
    if (params.subject) {
      const list = store.subjects.get(schoolKey(s.exam_type, s.year, s.centre_number)) ?? [];
      subjectRow = list.find((r) => r.subject === params.subject);
      if (!subjectRow) continue;
    }

    base.push({
      ...s,
      effectiveGpa: params.subject ? (subjectRow?.gpa ?? null) : s.gpa,
      sat: subjectRow?.sat ?? null,
      a: subjectRow?.a ?? null,
      b: subjectRow?.b ?? null,
      c: subjectRow?.c ?? null,
      d: subjectRow?.d ?? null,
      f: subjectRow?.f ?? null,
    });
  }

  base.sort((a, b) => {
    if (a.effectiveGpa === null && b.effectiveGpa === null) return a.centre_number.localeCompare(b.centre_number);
    if (a.effectiveGpa === null) return 1;
    if (b.effectiveGpa === null) return -1;
    return a.effectiveGpa - b.effectiveGpa || a.centre_number.localeCompare(b.centre_number);
  });

  const ranked = base.map((row, idx) => ({ ...row, pos: idx + 1 }));
  const q = params.q.trim();
  const letter = params.letter.trim().toUpperCase();

  const filtered = ranked.filter((r) => {
    if (q && !matchesLike(r.name, q) && !matchesLike(r.centre_number, q)) return false;
    if (letter && r.name.trim().charAt(0).toUpperCase() !== letter) return false;
    return true;
  });

  const totalCount = filtered.length;
  const sumCandidates = filtered.reduce(
    (sum, r) => sum + (params.subject ? (r.sat ?? 0) : r.total_candidates),
    0,
  );
  const gpas = filtered.map((r) => r.effectiveGpa).filter((g): g is number => g !== null);
  const avgGpa =
    gpas.length === 0 ? null : Math.round((gpas.reduce((a, b) => a + b, 0) / gpas.length) * 10000) / 10000;

  const limit = Math.min(Math.max(params.limit || 50, 1), 200);
  const offset = Math.max(params.offset || 0, 0);

  return filtered.slice(offset, offset + limit).map((r) => ({
    pos: r.pos,
    centre_number: r.centre_number,
    name: r.name,
    region: r.region,
    district: r.district,
    total_candidates: r.total_candidates,
    div_1: r.div_1,
    div_2: r.div_2,
    div_3: r.div_3,
    div_4: r.div_4,
    div_0: r.div_0,
    gpa: r.effectiveGpa,
    sat: r.sat,
    a: r.a,
    b: r.b,
    c: r.c,
    d: r.d,
    f: r.f,
    total_count: totalCount,
    sum_candidates: sumCandidates,
    avg_gpa: avgGpa,
  }));
}

export function mockResultsOptions(exam: Exam, year: number) {
  const store = db();
  let schoolCount = 0;
  const subjectTotals = new Map<string, number>();
  const districtSet = new Set<string>();
  const districts: { region: string; district: string }[] = [];

  for (const s of store.schools.values()) {
    if (s.exam_type !== exam || s.year !== year) continue;
    schoolCount++;
    if (s.district) {
      const dk = `${s.region}\0${s.district}`;
      if (!districtSet.has(dk)) {
        districtSet.add(dk);
        districts.push({ region: s.region, district: s.district });
      }
    }
    const list = store.subjects.get(schoolKey(s.exam_type, s.year, s.centre_number)) ?? [];
    for (const sub of list) {
      subjectTotals.set(sub.subject, (subjectTotals.get(sub.subject) ?? 0) + sub.sat);
    }
  }

  const subjects = [...subjectTotals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([code]) => code);

  districts.sort((a, b) => a.region.localeCompare(b.region) || a.district.localeCompare(b.district));
  return { schools: schoolCount, subjects, districts };
}

export function mockGetStudentsForSchool(centre: string, exam: Exam, year: number) {
  const list = db().students.get(schoolKey(exam, year, centre)) ?? [];
  return [...list]
    .sort((a, b) => a.index_number.localeCompare(b.index_number))
    .map((s) => ({
      indexNumber: s.index_number,
      gender: s.gender,
      division: s.division,
      points: s.points,
      subjects: { ...s.subjects },
    }));
}

export function mockImportSchools(
  payload: Array<{
    centre_number: string;
    exam_type: Exam;
    year: number;
    district: string;
    subjects: Array<{
      code: string;
      sat: number;
      a: number;
      b: number;
      c: number;
      d: number;
      f: number;
      gpa: number;
    }>;
    name: string;
    region: string;
    total_candidates: number;
    div_1: number;
    div_2: number;
    div_3: number;
    div_4: number;
    div_0: number;
    gpa: number | null;
    students: Array<{
      index_number: string;
      gender: string;
      division: string;
      points: number | null;
      subjects: Record<string, string>;
    }>;
  }>,
) {
  const store = db();
  for (const s of payload) {
    const key = schoolKey(s.exam_type, s.year, s.centre_number);
    const existing = store.schools.get(key);
    store.schools.set(key, {
      exam_type: s.exam_type,
      year: s.year,
      centre_number: s.centre_number,
      name: s.name,
      region: s.region,
      district: s.district || existing?.district || "",
      total_candidates: s.total_candidates,
      div_1: s.div_1,
      div_2: s.div_2,
      div_3: s.div_3,
      div_4: s.div_4,
      div_0: s.div_0,
      gpa: s.gpa,
    });
    store.students.set(
      key,
      s.students.map((st) => ({
        exam_type: s.exam_type,
        year: s.year,
        centre_number: s.centre_number,
        index_number: st.index_number,
        gender: st.gender,
        division: st.division,
        points: st.points,
        subjects: { ...st.subjects },
      })),
    );
    store.subjects.set(
      key,
      s.subjects.map((sub) => ({
        exam_type: s.exam_type,
        year: s.year,
        centre_number: s.centre_number,
        subject: sub.code,
        sat: sub.sat,
        a: sub.a,
        b: sub.b,
        c: sub.c,
        d: sub.d,
        f: sub.f,
        gpa: sub.gpa,
      })),
    );
  }
}

function parseWindowMs(window: string): number {
  const m = window.match(/^(\d+)\s*(minute|hour|second)/i);
  if (!m) return 15 * 60 * 1000;
  const n = Number(m[1]);
  const unit = m[2]!.toLowerCase();
  if (unit.startsWith("hour")) return n * 3600_000;
  if (unit.startsWith("minute")) return n * 60_000;
  return n * 1000;
}

export function mockTakeAttempt(key: string, limit: number, window: string): boolean {
  const store = db();
  const now = Date.now();
  const windowMs = parseWindowMs(window);
  const current = store.attempts.get(key);
  if (!current || current.windowStart < now - windowMs) {
    store.attempts.set(key, { attempts: 1, windowStart: now });
    return 1 <= limit;
  }
  current.attempts += 1;
  return current.attempts <= limit;
}

export function mockClearAttempt(address: string) {
  const store = db();
  store.attempts.delete(`shared:admin:${address}`);
  const shared = store.attempts.get("shared:admin");
  if (shared) shared.attempts = Math.max(shared.attempts - 1, 0);
}

// ---- Payments ----

export function mockLookupPayment(phone: string, reference: string) {
  return db().payments.find((p) => p.reference === reference && p.phone === phone) ?? null;
}

export function mockInsertPayment(input: {
  phone: string;
  reference: string;
  network: string;
  plan: string;
  amount: number;
}): { duplicate: boolean } {
  const store = db();
  if (store.payments.some((p) => p.reference === input.reference)) {
    return { duplicate: true };
  }
  store.payments.unshift({
    id: crypto.randomUUID(),
    phone: input.phone,
    reference: input.reference,
    network: input.network,
    plan: input.plan,
    amount: input.amount,
    status: "pending",
    created_at: new Date().toISOString(),
    reviewed_at: null,
    expires_at: null,
  });
  return { duplicate: false };
}

export function mockListPayments() {
  return db().payments.slice(0, 200).map((p) => ({
    id: p.id,
    phone: p.phone,
    network: p.network,
    reference: p.reference,
    plan: p.plan,
    amount: p.amount,
    status: p.status,
    created_at: p.created_at,
    expires_at: p.expires_at,
  }));
}

export function mockFindPaymentById(id: string) {
  return db().payments.find((p) => p.id === id) ?? null;
}

export function mockUpdatePaymentDecision(id: string, approve: boolean, expiresAt: string | null) {
  const row = db().payments.find((p) => p.id === id && p.status === "pending");
  if (!row) return false;
  row.status = approve ? "approved" : "rejected";
  row.reviewed_at = new Date().toISOString();
  row.expires_at = approve ? expiresAt : null;
  return true;
}

// ---- Top students ----

export function mockTopStudents(params: {
  gender: string;
  region: string;
  centre: string;
  limit: number;
  offset: number;
}) {
  const store = db();
  const rows: Array<{
    index_number: string;
    gender: string;
    centre_number: string;
    school_name: string;
    region: string;
    division: string;
    points: number;
    subject_count: number;
    a_count: number;
    rank_key: number;
    subjects: Record<string, string>;
  }> = [];

  for (const [key, list] of store.students.entries()) {
    const school = store.schools.get(key);
    if (!school) continue;
    if (params.region && school.region !== params.region) continue;
    if (params.centre && school.centre_number !== params.centre.toUpperCase()) continue;

    for (const st of list) {
      if (st.points === null) continue;
      if (params.gender && st.gender !== params.gender) continue;

      const counts = { a: 0, b: 0, c: 0, d: 0, f: 0 };
      for (const raw of Object.values(st.subjects)) {
        const g = normalizeGrade(raw);
        if (GRADE_POINTS[g] !== undefined) {
          counts[g.toLowerCase() as keyof typeof counts] += 1;
        }
      }
      const subjectCount = counts.a + counts.b + counts.c + counts.d + counts.f;
      // Ensure overallGpa is referenced consistently with studentRankKey
      void overallGpa(counts);
      rows.push({
        index_number: st.index_number,
        gender: st.gender,
        centre_number: st.centre_number,
        school_name: school.name,
        region: school.region,
        division: st.division,
        points: st.points,
        subject_count: subjectCount,
        a_count: counts.a,
        rank_key: studentRankKey(st.points, counts),
        subjects: { ...st.subjects },
      });
    }
  }

  rows.sort(
    (a, b) =>
      a.rank_key - b.rank_key ||
      a.centre_number.localeCompare(b.centre_number) ||
      a.index_number.localeCompare(b.index_number),
  );

  const ranked = rows.map((r, i) => {
    const prev = rows[i - 1];
    const pos = i === 0 || prev?.rank_key !== r.rank_key ? i + 1 : 0;
    return { ...r, pos };
  });
  for (let i = 1; i < ranked.length; i++) {
    if (ranked[i]!.pos === 0) ranked[i]!.pos = ranked[i - 1]!.pos;
  }

  const total = ranked.length;
  const limit = Math.min(Math.max(params.limit || 50, 1), 200);
  const offset = Math.max(params.offset || 0, 0);
  return ranked.slice(offset, offset + limit).map((r) => ({ ...r, total_count: total }));
}

// ---- Feedback ----

export function mockInsertFeedback(input: { id: string; name: string; phone: string; message: string }) {
  db().feedback.unshift({
    id: input.id,
    name: input.name,
    phone: input.phone,
    message: input.message,
    created_at: new Date().toISOString(),
  });
}

export function mockListFeedback() {
  return db().feedback.slice(0, 200);
}
