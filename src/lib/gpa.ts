// The ranking engine: one place that turns a school's student results into its
// division summary and GPA. Used when results are imported and to build the seed data.

export const GRADE_POINTS: Readonly<Record<string, number>> = { A: 1, B: 2, C: 3, D: 4, F: 5 };
export const DIVISION_POINTS: Readonly<Record<string, number>> = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  "0": 5,
};

export type StudentResult = {
  division: string;
  subjects: Record<string, string>;
};

export type SchoolStats = {
  totalCandidates: number;
  div1: number;
  div2: number;
  div3: number;
  div4: number;
  div0: number;
  /** 1.0000 (best) to 5.0000, or null when the school has no countable results. */
  gpa: number | null;
};

/** Normalises a division as NECTA prints it ("DIV I", "i", "Div 0") to I, II, III, IV, 0 or the raw code. */
export function normalizeDivision(raw: string): string {
  const value = raw
    .toUpperCase()
    .replace(/DIVISION|DIV\.?/g, "")
    .replace(/[^A-Z0-9]/g, "");
  if (value === "1") return "I";
  if (value === "2") return "II";
  if (value === "3") return "III";
  if (value === "4") return "IV";
  if (value === "O" || value === "ZERO") return "0";
  return value;
}

export function normalizeGrade(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, "");
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * School GPA = (average subject grade points + average division points) / 2.
 * A / Div I = 1 ... F / Div 0 = 5. Anything else (ABS, W, I, blanks) is left out.
 */
export function computeSchoolStats(students: readonly StudentResult[]): SchoolStats {
  const gradePoints: number[] = [];
  const divisionPoints: number[] = [];
  const counts = { I: 0, II: 0, III: 0, IV: 0, "0": 0 };

  for (const student of students) {
    const division = normalizeDivision(student.division);
    const divPoint = DIVISION_POINTS[division];
    if (divPoint !== undefined) {
      divisionPoints.push(divPoint);
      counts[division as keyof typeof counts] += 1;
    }
    for (const grade of Object.values(student.subjects)) {
      const point = GRADE_POINTS[normalizeGrade(grade)];
      if (point !== undefined) gradePoints.push(point);
    }
  }

  const avgGrade = average(gradePoints);
  const avgDivision = average(divisionPoints);
  const gpa =
    avgGrade === null || avgDivision === null
      ? null
      : Math.round(((avgGrade + avgDivision) / 2) * 10000) / 10000;

  return {
    totalCandidates: students.length,
    div1: counts.I,
    div2: counts.II,
    div3: counts.III,
    div4: counts.IV,
    div0: counts["0"],
    gpa,
  };
}

export function formatGpa(gpa: number | null): string {
  return gpa === null ? "—" : gpa.toFixed(4);
}

/** Lowest GPA first; schools without a GPA go last. Ties keep centre-number order. */
export function rankSchools<T extends { gpa: number | null; centreNumber: string }>(
  schools: readonly T[],
): Array<T & { pos: number }> {
  return [...schools]
    .sort((a, b) => {
      if (a.gpa === null && b.gpa === null) return a.centreNumber.localeCompare(b.centreNumber);
      if (a.gpa === null) return 1;
      if (b.gpa === null) return -1;
      return a.gpa - b.gpa || a.centreNumber.localeCompare(b.centreNumber);
    })
    .map((school, i) => ({ ...school, pos: i + 1 }));
}

export type SubjectStat = {
  pos: number;
  code: string;
  sat: number;
  a: number;
  b: number;
  c: number;
  d: number;
  f: number;
  /** Average grade points of those who sat: 1.0000 (best) to 5.0000. */
  gpa: number;
  grade: string;
};

/** The grade a subject GPA rounds to: under 1.5 is A, under 2.5 B, under 3.5 C, under 4.5 D, else F. */
export function gradeForGpa(gpa: number): string {
  if (gpa < 1.5) return "A";
  if (gpa < 2.5) return "B";
  if (gpa < 3.5) return "C";
  if (gpa < 4.5) return "D";
  return "F";
}

/** One row per subject, best subject GPA first (position 1); ties keep subject-code order. */
export function computeSubjectStats(
  students: readonly { subjects: Record<string, string> }[],
): SubjectStat[] {
  const tally = new Map<string, { a: number; b: number; c: number; d: number; f: number }>();
  for (const student of students) {
    for (const [code, raw] of Object.entries(student.subjects)) {
      const grade = normalizeGrade(raw);
      if (GRADE_POINTS[grade] === undefined) continue;
      const row = tally.get(code) ?? { a: 0, b: 0, c: 0, d: 0, f: 0 };
      row[grade.toLowerCase() as "a" | "b" | "c" | "d" | "f"] += 1;
      tally.set(code, row);
    }
  }
  return [...tally.entries()]
    .map(([code, n]) => {
      const sat = n.a + n.b + n.c + n.d + n.f;
      const gpa = Math.round(((n.a + 2 * n.b + 3 * n.c + 4 * n.d + 5 * n.f) / sat) * 10000) / 10000;
      return { code, sat, ...n, gpa, grade: gradeForGpa(gpa) };
    })
    .sort((x, y) => x.gpa - y.gpa || x.code.localeCompare(y.code))
    .map((row, i) => ({ pos: i + 1, ...row }));
}

export type DivisionCounts = { I: number; II: number; III: number; IV: number; "0": number };
export type DivisionSummary = { F: DivisionCounts; M: DivisionCounts; T: DivisionCounts };

/** Division counts for girls (F), boys (M) and everyone (T), as NECTA's summary box shows them. */
export function computeDivisionSummary(
  students: readonly { gender: string; division: string }[],
): DivisionSummary {
  const empty = (): DivisionCounts => ({ I: 0, II: 0, III: 0, IV: 0, "0": 0 });
  const summary: DivisionSummary = { F: empty(), M: empty(), T: empty() };
  for (const student of students) {
    const division = normalizeDivision(student.division);
    if (DIVISION_POINTS[division] === undefined) continue;
    const key = division as keyof DivisionCounts;
    summary.T[key] += 1;
    const sex = student.gender.trim().toUpperCase();
    if (sex === "F" || sex === "M") summary[sex][key] += 1;
  }
  return summary;
}

// ---- Wanafunzi Bora ----

export type GradeCounts = { a: number; b: number; c: number; d: number; f: number };

/** Average grade points of every graded subject: 1.0000 (all A) to 5.0000; null with no grades. */
export function overallGpa(n: GradeCounts): number | null {
  const sat = n.a + n.b + n.c + n.d + n.f;
  if (sat === 0) return null;
  return Math.round(((n.a + 2 * n.b + 3 * n.c + 4 * n.d + 5 * n.f) / sat) * 10000) / 10000;
}

/**
 * The order of Wanafunzi Bora, lowest first: best-7 points, then overall GPA.
 * Equal keys share a position. The database keeps the same key on student_ranks.rank_key.
 */
export function studentRankKey(points: number, n: GradeCounts): number {
  const gpa = overallGpa(n);
  return points * 100000 + (gpa === null ? 99999 : Math.round(gpa * 10000));
}

/** "7/7 A" when every graded subject is an A, otherwise the counts: "8A 1B". */
export function gradeBreakdown(n: GradeCounts): string {
  const sat = n.a + n.b + n.c + n.d + n.f;
  if (sat === 0) return "—";
  if (n.a === sat) return `${sat}/${sat} A`;
  return (["a", "b", "c", "d", "f"] as const)
    .filter((g) => n[g] > 0)
    .map((g) => `${n[g]}${g.toUpperCase()}`)
    .join(" ");
}
