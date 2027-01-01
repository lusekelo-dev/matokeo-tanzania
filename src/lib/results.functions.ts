import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { fetchOptions, fetchRankings, fetchSchool } from "./results.server";

export const getRankings = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({
        exam: z.enum(["PSLE", "FTNA", "CSEE", "ACSEE"]).default("FTNA"),
        year: z.number().int().min(2025).max(2026).default(2026),
        subject: z.string().max(100).default(""),
        district: z.string().max(100).default(""),
        region: z.string().max(100),
        size: z.string().max(20),
        q: z.string().max(100),
        letter: z.string().regex(/^[A-Z]?$/),
        page: z.number().int().min(1).max(100000),
      })
      .parse(d),
  )
  .handler(async ({ data }) => fetchRankings(data));

export const getSchool = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ centre: z.string().min(1).max(12), exam: z.enum(["PSLE", "FTNA", "CSEE", "ACSEE"]).default("FTNA"), year: z.number().int().min(2025).max(2026).default(2026) }).parse(d))
  .handler(async ({ data }) => fetchSchool(data.centre, data.exam, data.year));

export const getResultsOptions = createServerFn({ method: "GET" })
  .inputValidator(d => z.object({ exam: z.enum(["PSLE", "FTNA", "CSEE", "ACSEE"]), year: z.number().int().min(2025).max(2026) }).parse(d))
  .handler(async ({ data }) => fetchOptions(data.exam, data.year));
