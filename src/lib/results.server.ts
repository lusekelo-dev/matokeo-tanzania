import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { computeSchoolStats, normalizeDivision } from "./gpa";
import { canonicalRegion } from "./regions";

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
};

export type RankingFilters = { region: string; size: string; q: string; page: number };

function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

async function ranked(region: string, size: string, search: string, limit: number, offset: number) {
  const { data, error } = await publicClient().rpc("ranked_schools", {
    _region: region,
    _size: size,
    _search: search,
    _limit: limit,
    _offset: offset,
  });
  if (error) {
    console.error("ranked_schools failed", error);
    throw new Error("Could not load the rankings.");
  }
  const total = Number(data[0]?.total_count ?? 0);
  const rows: RankedSchool[] = data.map((r) => ({
    pos: Number(r.pos),
    centreNumber: r.centre_number,
    name: r.name,
    region: r.region,
    totalCandidates: r.total_candidates,
    div1: r.div_1,
    div2: r.div_2,
    div3: r.div_3,
    div4: r.div_4,
    div0: r.div_0,
    gpa: r.gpa === null ? null : Number(r.gpa),
  }));
  return { rows, total };
}

export async function fetchRankings(filters: RankingFilters) {
  const page = Math.max(1, filters.page);
  const q = filters.q.trim();
  let { rows, total } = await ranked(
    filters.region,
    filters.size,
    q ? likePattern(q) : "",
    PAGE_SIZE,
    (page - 1) * PAGE_SIZE,
  );
  // A page past the end returns no rows, and so no count: ask for the first page to learn it.
  if (rows.length === 0 && page > 1) {
    total = (await ranked(filters.region, filters.size, q ? likePattern(q) : "", 1, 0)).total;
  }
  return { rows, total, page, pageSize: PAGE_SIZE };
}

export type StudentRow = {
  indexNumber: string;
  gender: string;
  division: string;
  points: number | null;
  subjects: Record<string, string>;
};

export async function fetchSchool(centreNumber: string) {
  const centre = centreNumber.toUpperCase();
  const { rows } = await ranked("", "", likePattern(centre), 50, 0);
  const school = rows.find((r) => r.centreNumber === centre);
  if (!school) return null;

  const client = publicClient();
  const students: StudentRow[] = [];
  const batch = 1000;
  for (let from = 0; ; ) {
    const { data, error } = await client
      .from("students")
      .select("index_number, gender, division, points, subjects")
      .eq("centre_number", centre)
      .order("index_number")
      .range(from, from + batch - 1);
    if (error) {
      console.error("students read failed", error);
      throw new Error("Could not load the students.");
    }
    for (const s of data) {
      const subjects: Record<string, string> = {};
      if (s.subjects && typeof s.subjects === "object" && !Array.isArray(s.subjects)) {
        for (const [k, v] of Object.entries(s.subjects)) subjects[k] = String(v ?? "");
      }
      students.push({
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
  return { school, students };
}

export type RankedStudent = StudentRow & {
  pos: number;
  centreNumber: string;
  schoolName: string;
  region: string;
};

export type StudentFilters = { gender: string; region: string; school: string; page: number };

async function rankedStudents(f: StudentFilters, limit: number, offset: number) {
  const { data, error } = await publicClient().rpc("ranked_students", {
    _gender: f.gender,
    _region: f.region,
    _centre: f.school.toUpperCase(),
    _limit: limit,
    _offset: offset,
  });
  if (error) {
    console.error("ranked_students failed", error);
    throw new Error("Could not load the student rankings.");
  }
  const total = Number(data[0]?.total_count ?? 0);
  const rows: RankedStudent[] = data.map((r) => {
    const subjects: Record<string, string> = {};
    if (r.subjects && typeof r.subjects === "object" && !Array.isArray(r.subjects)) {
      for (const [k, v] of Object.entries(r.subjects)) subjects[k] = String(v ?? "");
    }
    return {
      pos: Number(r.pos),
      indexNumber: r.index_number,
      gender: r.gender,
      centreNumber: r.centre_number,
      schoolName: r.school_name,
      region: r.region,
      division: r.division,
      points: r.points,
      subjects,
    };
  });
  return { rows, total };
}

export async function fetchTopStudents(filters: StudentFilters) {
  const page = Math.max(1, filters.page);
  let { rows, total } = await rankedStudents(filters, PAGE_SIZE, (page - 1) * PAGE_SIZE);
  // A page past the end returns no rows, and so no count: ask for the first row to learn it.
  if (rows.length === 0 && page > 1) total = (await rankedStudents(filters, 1, 0)).total;
  return { rows, total, page, pageSize: PAGE_SIZE };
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
  await supabaseAdmin.from("sign_in_attempts").delete().eq("key", `shared:admin:${address}`);
  await supabaseAdmin.rpc("return_sign_in_attempt", { _key: "shared:admin" });
}
