import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { fetchRankings, fetchSchool } from "./results.server";

export const getRankings = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({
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
  .inputValidator((d) => z.object({ centre: z.string().min(1).max(12) }).parse(d))
  .handler(async ({ data }) => fetchSchool(data.centre));
