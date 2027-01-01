import { queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";

import { getRankings, getSchool, getResultsOptions } from "./results.functions";

import { DEFAULT_EXAM, DEFAULT_YEAR, type Exam } from "./exams";

export type RankingSearch = {
  exam: Exam; year: number; subject: string; district: string;
  region: string;
  size: string;
  q: string;
  letter: string;
  page: number;
};

export const rankingsQuery = (search: RankingSearch) =>
  queryOptions({
    queryKey: ["rankings", search],
    queryFn: () => getRankings({ data: search }),
    staleTime: 60_000,
  });

export const schoolQuery = (centre: string, exam: Exam = DEFAULT_EXAM, year = DEFAULT_YEAR) =>
  queryOptions({
    queryKey: ["school", exam, year, centre],
    queryFn: async () => {
      const result = await getSchool({ data: { centre, exam, year } });
      if (!result) throw notFound();
      return result;
    },
    staleTime: 60_000,
  });

export const resultsOptionsQuery = (exam: Exam, year: number) => queryOptions({
  queryKey: ["results-options", exam, year],
  queryFn: () => getResultsOptions({ data: { exam, year } }), staleTime: 5 * 60_000,
});
