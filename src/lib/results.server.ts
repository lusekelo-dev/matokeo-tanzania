import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  computeDivisionSummary,
  computeSchoolStats,
  computeSubjectStats,
  normalizeDivision,
} from "./gpa";
import { DEFAULT_EXAM, DEFAULT_YEAR, type Exam } from "./exams";
import { canonicalRegion } from "./regions";
import {
  hasSupabaseAdminEnv,
  hasSupabasePublicEnv,
  mockClearAttempt,
  mockGetStudentsForSchool,
  mockImportSchools,
  mockRankedSchoolsV2,
  mockResultsOptions,
  mockTakeAttempt,
} from "./mock-db.server";

export const PAGE_SIZE = 50;

function publicClient() {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient<Database>(process.env["SUPABASE_URL"]!, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      // Opaque sb_ keys aren't JWTs; send only apikey, not the default Authorization bearer.
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

export type RankedSchool = {
  pos: number;
  centreNumber: string;
  name: string;
  region: string;
  totalCandidates: number;
  div1: number;
  div2: number;
  div3: number;
  div4: number;
  div0: number;
  gpa: number | null;
  district: string;
  sat: number | null;
  a: number | null; b: number | null; c: number | null; d: number | null; f: number | null;
};

export type RankingFilters = {
  exam: Exam;
  year: number;
  subject: string;
  district: string;
  region: string;
  size: string;
  q: string;
  letter: string;
  page: number;
};

function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

async function ranked(filters: RankingFilters, limit: number, offset: number) {
  const data = hasSupabasePublicEnv()
    ? await (async () => {
        const res = await publicClient().rpc("ranked_schools_v2", {
          _exam: filters.exam, _year: filters.year, _subject: filters.subject,
          _district: filters.district, _region: filters.region, _size: filters.size,
          _search: filters.q.trim() ? likePattern(filters.q.trim()) : "", _letter: filters.letter,
          _limit: limit, _offset: offset,
        });
        if (res.error) {
          console.error("ranked_schools failed", res.error);
          throw new Error("Orodha ya shule haikupatikana.");
        }
        return res.data;
      })()
    : mockRankedSchoolsV2({
        exam: filters.exam,
        year: filters.year,
        subject: filters.subject,
        district: filters.district,
        region: filters.region,
        size: filters.size,
        q: filters.q.trim(),
        letter: filters.letter,
        limit,
        offset,
      });
  const total = Number(data[0]?.total_count ?? 0);
  const candidates = Number(data[0]?.sum_candidates ?? 0);
  const averageGpa = data[0]?.avg_gpa == null ? null : Number(data[0].avg_gpa);
  const rows: RankedSchool[] = data.map((r) => ({
    pos: Number(r.pos), centreNumber: r.centre_number, name: r.name, region: r.region, district: r.district,
    totalCandidates: r.total_candidates, div1: r.div_1, div2: r.div_2, div3: r.div_3, div4: r.div_4,
    div0: r.div_0, gpa: r.gpa === null ? null : Number(r.gpa), sat: r.sat, a: r.a, b: r.b, c: r.c, d: r.d, f: r.f,
  }));
  return { rows, total, candidates, averageGpa };
}

export async function fetchRankings(filters: RankingFilters) {
  const page = Math.max(1, filters.page);
  let result = await ranked(filters, PAGE_SIZE, (page - 1) * PAGE_SIZE);
  if (result.rows.length === 0 && page > 1) {
    const first = await ranked(filters, 1, 0);
    result = { ...first, rows: [] };
  }
  return { ...result, page, pageSize: PAGE_SIZE };
}

export type ResultsOptions = { schools: number; subjects: string[]; districts: { region: string; district: string }[] };

export async function fetchOptions(exam: Exam, year: number): Promise<ResultsOptions> {
  if (!hasSupabasePublicEnv()) return mockResultsOptions(exam, year);
  const { data, error } = await publicClient().rpc("results_options", { _exam: exam, _year: year });
  if (error) throw new Error("Vichujio havikupatikana.");
  const schema = z.object({ schools: z.number(), subjects: z.array(z.string()), districts: z.array(z.object({ region: z.string(), district: z.string() })) });
  return schema.parse(data);
}

export type StudentRow = {
  indexNumber: string;
  gender: string;
  division: string;
  points: number | null;
  subjects: Record<string, string>;
};

export async function fetchSchool(centreNumber: string, exam: Exam = DEFAULT_EXAM, year = DEFAULT_YEAR) {
  const centre = centreNumber.toUpperCase();
  const { rows } = await ranked({ exam, year, subject: "", district: "", region: "", size: "", q: centre, letter: "", page: 1 }, 50, 0);
  const school = rows.find((r) => r.centreNumber === centre);
  if (!school) return null;

  // Student rows are closed to the public key (it would bypass the Wanafunzi Bora paywall);
  // the server reads one school's sheet at a time.
  const students: StudentRow[] = hasSupabaseAdminEnv()
    ? await (async () => {
        const client = supabaseAdmin;
        const rows: StudentRow[] = [];
        const batch = 1000;
        for (let from = 0; ; ) {
          const { data, error } = await client
            .from("students")
            .select("index_number, gender, division, points, subjects")
            .eq("centre_number", centre)
            .eq("exam_type", exam).eq("year", year)
            .order("index_number")
            .range(from, from + batch - 1);
          if (error) {
            console.error("students read failed", error);
            throw new Error("Wanafunzi hawakupatikana.");
          }
          for (const s of data) {
            const subjects: Record<string, string> = {};
            if (s.subjects && typeof s.subjects === "object" && !Array.isArray(s.subjects)) {
              for (const [k, v] of Object.entries(s.subjects)) subjects[k] = String(v ?? "");
            }
            rows.push({
              indexNumber: s.index_number,
              gender: s.gender,
              division: s.division,
              points: s.points,
              subjects,
            });
          }
          if (data.length === 0) break;
          from += data.length;
        }
        return rows;
      })()
    : mockGetStudentsForSchool(centre, exam, year);
  return {
    school,
    exam, year,
    students,
    subjectStats: computeSubjectStats(students),
    divisionSummary: computeDivisionSummary(students),
  };
}

// ---- Admin upload ----

const studentSchema = z.object({
  index_number: z.string().trim().min(1).max(40),
  gender: z.string().trim().max(10).default(""),
  division: z.string().trim().max(12).default(""),
  points: z.number().int().min(0).max(999).nullable().default(null),
  subjects: z.record(z.string().max(40), z.string().max(10)).default({}),
});

export const importSchema = z.object({
  schools: z
    .array(
      z.object({
        centre_number: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z]\d{3,5}$/),
        exam_type: z.enum(["PSLE", "FTNA", "CSEE", "ACSEE"]).default("FTNA"),
        year: z.number().int().min(2025).max(2026).default(2026),
        district: z.string().trim().max(100).default(""),
        name: z.string().trim().min(1).max(200),
        region: z.string().trim().min(1).max(100),
        students: z.array(studentSchema).min(1).max(5000),
      }),
    )
    .min(1)
    .max(25),
});

export async function importSchools(input: z.infer<typeof importSchema>) {
  const payload = input.schools.map((school) => {
    // A repeated index number keeps its last row.
    const byIndex = new Map(
      school.students.map((s) => [s.index_number, { ...s, division: normalizeDivision(s.division) }]),
    );
    const students = [...byIndex.values()];
    const stats = computeSchoolStats(students);
    return {
      centre_number: school.centre_number,
      exam_type: school.exam_type, year: school.year, district: school.district,
      subjects: computeSubjectStats(students),
      name: school.name,
      region: canonicalRegion(school.region),
      total_candidates: stats.totalCandidates,
      div_1: stats.div1,
      div_2: stats.div2,
      div_3: stats.div3,
      div_4: stats.div4,
      div_0: stats.div0,
      gpa: stats.gpa,
      students,
    };
  });
  if (!hasSupabaseAdminEnv()) {
    mockImportSchools(payload);
    return {
      ok: true as const,
      schools: payload.length,
      students: payload.reduce((n, s) => n + s.students.length, 0),
    };
  }
  const { error } = await supabaseAdmin.rpc("import_schools", { _schools: payload });
  if (error) {
    console.error("import_schools failed", error);
    return { ok: false as const, message: "The results could not be saved. Nothing in this batch was changed." };
  }
  return {
    ok: true as const,
    schools: payload.length,
    students: payload.reduce((n, s) => n + s.students.length, 0),
  };
}

// ---- Admin password attempts ----

async function take(key: string, limit: number, window: string) {
  if (!hasSupabaseAdminEnv()) return mockTakeAttempt(key, limit, window);
  const { data, error } = await supabaseAdmin.rpc("take_sign_in_attempt", {
    _key: key,
    _limit: limit,
    _window: window,
  });
  return !error && data === true;
}

/** Takes one attempt for this address, then one for everyone; false means refuse without checking. */
export async function takeAdminAttempt(address: string) {
  if (!(await take(`shared:admin:${address}`, 30, "15 minutes"))) return false;
  return take("shared:admin", 3000, "1 hour");
}

export async function clearAdminAttempt(address: string) {
  if (!hasSupabaseAdminEnv()) {
    mockClearAttempt(address);
    return;
  }
  await supabaseAdmin.from("sign_in_attempts").delete().eq("key", `shared:admin:${address}`);
  await supabaseAdmin.rpc("return_sign_in_attempt", { _key: "shared:admin" });
}
