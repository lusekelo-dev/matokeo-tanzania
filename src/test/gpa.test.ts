import { describe, expect, it } from "vitest";

import { computeSchoolStats, formatGpa, rankSchools } from "@/lib/gpa";

describe("school GPA", () => {
  it("is the mean of average subject points and average division points", () => {
    // Subjects: A,B (1,2) and C,D (3,4) -> average 2.5. Divisions: I, III -> average 2.
    const stats = computeSchoolStats([
      { division: "I", subjects: { CIV: "A", HIST: "B" } },
      { division: "III", subjects: { CIV: "C", HIST: "D" } },
    ]);
    expect(stats.gpa).toBe(2.25);
    expect(formatGpa(stats.gpa)).toBe("2.2500");
  });

  it("scores A / Div I as 1 and F / Div 0 as 5", () => {
    expect(computeSchoolStats([{ division: "I", subjects: { CIV: "A" } }]).gpa).toBe(1);
    expect(computeSchoolStats([{ division: "0", subjects: { CIV: "F" } }]).gpa).toBe(5);
  });

  it("leaves ABS, W and I results out of the calculation", () => {
    const stats = computeSchoolStats([
      { division: "II", subjects: { CIV: "B", HIST: "ABS", GEO: "W", KISW: "I" } },
      { division: "ABS", subjects: { CIV: "ABS" } },
      { division: "W", subjects: {} },
    ]);
    expect(stats.gpa).toBe(2);
    expect(stats.totalCandidates).toBe(3);
    expect(stats.div2).toBe(1);
  });

  it("has no GPA when nothing is countable", () => {
    expect(computeSchoolStats([{ division: "ABS", subjects: { CIV: "ABS" } }]).gpa).toBeNull();
  });

  it("counts candidates per division", () => {
    const stats = computeSchoolStats([
      { division: "I", subjects: {} },
      { division: "Div I", subjects: {} },
      { division: "IV", subjects: {} },
      { division: "0", subjects: {} },
    ]);
    expect([stats.div1, stats.div2, stats.div3, stats.div4, stats.div0]).toEqual([2, 0, 0, 1, 1]);
  });
});

describe("ranking", () => {
  it("puts the lowest GPA at rank 1 and schools without a GPA last", () => {
    const ranked = rankSchools([
      { centreNumber: "S0003", gpa: 3.1 },
      { centreNumber: "S0002", gpa: null },
      { centreNumber: "S0001", gpa: 1.245 },
    ]);
    expect(ranked.map((s) => [s.pos, s.centreNumber])).toEqual([
      [1, "S0001"],
      [2, "S0003"],
      [3, "S0002"],
    ]);
  });
});
