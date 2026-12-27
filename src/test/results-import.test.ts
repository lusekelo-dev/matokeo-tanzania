import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { parseResultsFile, parseSubjects } from "@/lib/results-import";

describe("results upload parsing", () => {
  it("reads NECTA-style subject strings", () => {
    expect(parseSubjects("CIV - 'A'   HIST - 'B'   B/MATH - 'C'  LIT ENG - 'D'")).toEqual({
      CIV: "A",
      HIST: "B",
      "B/MATH": "C",
      "LIT ENG": "D",
    });
    expect(parseSubjects("CIV:A; PHY:ABS")).toEqual({ CIV: "A", PHY: "ABS" });
  });

  it("reads comma-separated and unspaced grades", () => {
    expect(parseSubjects("CIV-A, HIST TZ-B, B/STUDIES = 'C'")).toEqual({
      CIV: "A",
      "HIST TZ": "B",
      "B/STUDIES": "C",
    });
  });

  it("stays fast on a very long field with no grades", () => {
    const started = performance.now();
    expect(parseSubjects("A" + " ".repeat(200_000) + "!")).toEqual({});
    expect(parseSubjects("A ".repeat(200_000))).toEqual({});
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("groups CSV student rows by school", () => {
    const csv = [
      "centre_number,school_name,region,index_number,gender,division,points,subjects",
      `S0239,"St. Francis Girls",Mbeya,S0239/0001,F,I,7,"CIV - 'A' HIST - 'A'"`,
      `S0239,"St. Francis Girls",Mbeya,S0239/0002,F,II,18,"CIV - 'B' HIST - 'C'"`,
      `S0140,Mzumbe,Morogoro,S0140/0001,M,ABS,,"CIV - 'ABS'"`,
    ].join("\n");
    const { schools, errors } = parseResultsFile(csv, "results.csv");
    expect(errors).toEqual([]);
    expect(schools.map((s) => [s.centre_number, s.students.length])).toEqual([
      ["S0239", 2],
      ["S0140", 1],
    ]);
    expect(schools[0]?.students[1]).toEqual({
      index_number: "S0239/0002",
      gender: "F",
      division: "II",
      points: 18,
      subjects: { CIV: "B", HIST: "C" },
    });
    expect(schools[1]?.students[0]?.points).toBeNull();
  });

  it("reads nested JSON and reports a bad centre number", () => {
    const json = JSON.stringify({
      schools: [
        {
          centre_number: "s5555",
          name: "Kemebos",
          region: "Kagera",
          students: [{ index_number: "S5555/0001", gender: "M", division: "I", points: 8, subjects: { CIV: "A" } }],
        },
        { centre_number: "oops", name: "X", region: "Y", students: [] },
      ],
    });
    const { schools, errors } = parseResultsFile(json, "results.json");
    expect(schools).toHaveLength(1);
    expect(schools[0]?.centre_number).toBe("S5555");
    expect(errors).toHaveLength(1);
  });

  it("accepts the downloadable sample CSV template as it is", () => {
    const csv = readFileSync("public/downloads/results-template.csv", "utf8");
    const { schools, errors } = parseResultsFile(csv, "results-template.csv");
    expect(errors).toEqual([]);
    expect(schools.map((s) => [s.centre_number, s.students.length])).toEqual([
      ["S0239", 2],
      ["S0140", 2],
    ]);
    expect(schools[0]?.students[0]?.points).toBe(7);
    expect(Object.keys(schools[0]?.students[0]?.subjects ?? {})).toHaveLength(7);
  });
});
