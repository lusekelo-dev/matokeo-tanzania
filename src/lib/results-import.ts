// Turns an uploaded CSV or JSON file of scraped results into schools with students.
// Runs in the browser; the server validates everything again.

export type ImportStudent = {
  index_number: string;
  gender: string;
  division: string;
  points: number | null;
  subjects: Record<string, string>;
};

export type ImportSchool = {
  centre_number: string;
  name: string;
  region: string;
  students: ImportStudent[];
};

export type ParsedImport = { schools: ImportSchool[]; errors: string[] };

type Row = Record<string, unknown>;

const KEYS = {
  centre: ["centre_number", "centrenumber", "center_number", "centernumber", "centre", "center", "centre_no", "school_code"],
  name: ["school_name", "schoolname", "name", "school"],
  region: ["region"],
  index: ["index_number", "indexnumber", "index_no", "index", "cno", "candidate_number"],
  gender: ["gender", "sex"],
  division: ["division", "div"],
  points: ["points", "aggt", "aggregate", "pts"],
  subjects: ["subjects", "detailed_subjects", "grades", "subject_grades"],
  students: ["students", "candidates", "results"],
};

function pick(row: Row, keys: string[]): unknown {
  for (const [key, value] of Object.entries(row)) {
    const k = key.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (keys.includes(k)) return value;
  }
  return undefined;
}

function text(value: unknown): string {
  return value === null || value === undefined ? "" : String(value).trim();
}

// A real subjects field is well under 1,000 characters; anything longer is cut, not parsed.
const MAX_SUBJECTS_TEXT = 4000;

function isLetter(c: number) {
  return c >= 65 && c <= 90;
}

// Letters, digits and the characters subject codes use: space, tab, "&", ".", "/".
function isNameChar(c: number) {
  return isLetter(c) || (c >= 48 && c <= 57) || c === 32 || c === 9 || c === 38 || c === 46 || c === 47;
}

/** Reads "CIV - 'A'  HIST - 'B'", "CIV:A; HIST:B" or "CIV-A, HIST-B" into { CIV: "A", HIST: "B" }. */
export function parseSubjects(value: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value as Row)) {
      const name = k.trim().toUpperCase();
      const grade = text(v).toUpperCase();
      if (name && grade) out[name] = grade;
    }
    return out;
  }
  // Linear scan: find each "- 'A'" grade, then walk back over the subject name before it.
  // No pattern here can retry the same text twice, so a huge or odd field cannot stall the page.
  const src = text(value).toUpperCase().slice(0, MAX_SUBJECTS_TEXT);
  const grade = /[-:=]\s*'?([A-Z]{1,4})'?(?=[\s,;|]|$)/g;
  let prevEnd = 0;
  for (const m of src.matchAll(grade)) {
    const at = m.index ?? 0;
    let start = at;
    while (start > prevEnd && isNameChar(src.charCodeAt(start - 1))) start--;
    while (start < at && !isLetter(src.charCodeAt(start))) start++;
    const name = src.slice(start, at).trim();
    if (name && m[1]) out[name] = m[1];
    prevEnd = at + m[0].length;
  }
  return out;
}

function parsePoints(value: unknown): number | null {
  const s = text(value);
  if (!/^\d{1,3}$/.test(s)) return null;
  return Number(s);
}

function toStudent(row: Row): ImportStudent | null {
  const index_number = text(pick(row, KEYS.index));
  if (!index_number) return null;
  return {
    index_number,
    gender: text(pick(row, KEYS.gender)).toUpperCase().slice(0, 1),
    division: text(pick(row, KEYS.division)),
    points: parsePoints(pick(row, KEYS.points)),
    subjects: parseSubjects(pick(row, KEYS.subjects)),
  };
}

/** RFC 4180-style CSV: quoted fields, doubled quotes, commas and line breaks inside quotes. */
export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = input.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) rows.push(row);
  return rows;
}

function collect(
  schools: Map<string, ImportSchool>,
  errors: string[],
  where: string,
  centreRaw: string,
  name: string,
  region: string,
  students: ImportStudent[],
) {
  const centre = centreRaw.toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z]\d{3,5}$/.test(centre)) {
    errors.push(`${where}: "${centreRaw || "(blank)"}" is not a centre number like S0239.`);
    return;
  }
  let school = schools.get(centre);
  if (!school) {
    school = { centre_number: centre, name, region, students: [] };
    schools.set(centre, school);
  }
  if (!school.name && name) school.name = name;
  if (!school.region && region) school.region = region;
  school.students.push(...students);
}

export function parseResultsFile(content: string, fileName: string): ParsedImport {
  const schools = new Map<string, ImportSchool>();
  const errors: string[] = [];
  const trimmed = content.trim();
  const isJson = fileName.toLowerCase().endsWith(".json") || /^[[{]/.test(trimmed);

  if (isJson) {
    let data: unknown;
    try {
      data = JSON.parse(trimmed);
    } catch {
      return { schools: [], errors: ["The file is not valid JSON."] };
    }
    const list = Array.isArray(data)
      ? data
      : data && typeof data === "object"
        ? ((data as Row)["schools"] ?? (data as Row)["results"] ?? [])
        : [];
    if (!Array.isArray(list)) return { schools: [], errors: ['Expected a list of schools or { "schools": [...] }.'] };
    list.forEach((item, i) => {
      if (!item || typeof item !== "object") return;
      const row = item as Row;
      const nested = pick(row, KEYS.students);
      const students = Array.isArray(nested)
        ? nested.flatMap((s) => {
            const st = s && typeof s === "object" ? toStudent(s as Row) : null;
            return st ? [st] : [];
          })
        : (() => {
            const st = toStudent(row); // flat list: one object per student
            return st ? [st] : [];
          })();
      collect(
        schools,
        errors,
        `Entry ${i + 1}`,
        text(pick(row, KEYS.centre)),
        text(pick(row, KEYS.name)),
        text(pick(row, KEYS.region)),
        students,
      );
    });
  } else {
    const rows = parseCsv(content);
    const header = rows[0];
    if (!header || rows.length < 2) return { schools: [], errors: ["The CSV file has no data rows."] };
    rows.slice(1).forEach((cells, i) => {
      const row: Row = {};
      header.forEach((h, c) => {
        row[h] = cells[c] ?? "";
      });
      const student = toStudent(row);
      collect(
        schools,
        errors,
        `Row ${i + 2}`,
        text(pick(row, KEYS.centre)),
        text(pick(row, KEYS.name)),
        text(pick(row, KEYS.region)),
        student ? [student] : [],
      );
    });
  }

  const result: ImportSchool[] = [];
  for (const school of schools.values()) {
    if (!school.name) errors.push(`${school.centre_number}: school name is missing.`);
    else if (!school.region) errors.push(`${school.centre_number}: region is missing.`);
    else if (school.students.length === 0) errors.push(`${school.centre_number}: no students found.`);
    else result.push(school);
  }
  return { schools: result, errors };
}

/** Splits an upload into requests the server accepts: at most 25 schools and about 1,000 students each. */
export function chunkSchools(schools: ImportSchool[]): ImportSchool[][] {
  const chunks: ImportSchool[][] = [];
  let current: ImportSchool[] = [];
  let students = 0;
  for (const school of schools) {
    if (current.length > 0 && (current.length >= 25 || students + school.students.length > 1000)) {
      chunks.push(current);
      current = [];
      students = 0;
    }
    current.push(school);
    students += school.students.length;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}
