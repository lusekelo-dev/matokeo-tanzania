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
