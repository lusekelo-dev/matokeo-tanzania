// Which exam and year a page shows, and the O-Level streams of Wanafunzi Bora.

export const EXAMS = ["PSLE", "FTNA", "CSEE", "ACSEE"] as const;
export type Exam = (typeof EXAMS)[number];
export const YEARS = [2026, 2025] as const;

export const DEFAULT_EXAM: Exam = "FTNA";
export const DEFAULT_YEAR = 2026;

export function cleanExam(value: string): Exam {
  const upper = value.toUpperCase();
  return EXAMS.find((e) => e === upper) ?? DEFAULT_EXAM;
}

export function cleanYear(value: number): number {
  return (YEARS as readonly number[]).includes(value) ? value : DEFAULT_YEAR;
}

export const STREAMS = [
  { value: "", label: "Wote" },
  { value: "pure", label: "Pure Science" },
  { value: "applied", label: "Applied Science" },
  { value: "business", label: "Business" },
  { value: "computer", label: "Computer" },
  { value: "arts", label: "Arts" },
] as const;

/** Streams exist only for the O-Level exams. */
export function hasStreams(exam: Exam): boolean {
  return exam === "FTNA" || exam === "CSEE";
}

export function cleanStream(value: string, exam: Exam): string {
  return hasStreams(exam) && STREAMS.some((s) => s.value === value) ? value : "";
}

export function notLoadedMessage(exam: Exam, year: number): string {
  return `Matokeo ya ${exam} ${year} bado hayajawekwa. Chagua mwaka au mtihani mwingine.`;
}
