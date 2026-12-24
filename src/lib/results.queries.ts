import { queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";

import { getRankings, getSchool, getTopStudents } from "./results.functions";

export type RankingSearch = { region: string; size: string; q: string; page: number };

export const rankingsQuery = (search: RankingSearch) =>
  queryOptions({
    queryKey: ["rankings", search],
    queryFn: () => getRankings({ data: search }),
    staleTime: 60_000,
  });

export const schoolQuery = (centre: string) =>
  queryOptions({
    queryKey: ["school", centre],
    queryFn: async () => {
      const result = await getSchool({ data: { centre } });
      if (!result) throw notFound();
      return result;
    },
    staleTime: 60_000,
  });

export type StudentSearch = { gender: string; region: string; school: string; page: number };

export const topStudentsQuery = (search: StudentSearch) =>
  queryOptions({
    queryKey: ["students", search],
    queryFn: () => getTopStudents({ data: search }),
    staleTime: 60_000,
  });
