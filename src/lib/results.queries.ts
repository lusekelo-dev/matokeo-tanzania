import { queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";

import { getRankings, getSchool } from "./results.functions";

export type RankingSearch = {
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
