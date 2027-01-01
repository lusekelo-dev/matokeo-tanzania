import { useSuspenseQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  stripSearchParams,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { RotateCcw, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";

import { Pager } from "@/components/pager";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DEFAULT_EXAM, DEFAULT_YEAR } from "@/lib/exams";
import { formatGpa } from "@/lib/gpa";
import { REGIONS, SIZE_OPTIONS } from "@/lib/regions";
import { rankingsQuery } from "@/lib/results.queries";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

const searchSchema = z.object({
  region: z.string().default("").catch(""),
  size: z.string().default("").catch(""),
  q: z.string().default("").catch(""),
  letter: z.string().default("").catch(""),
  page: z.number().int().default(1).catch(1),
});

function clean(search: z.infer<typeof searchSchema>) {
  const letter = search.letter.toUpperCase();
  return {
    exam: DEFAULT_EXAM,
    year: DEFAULT_YEAR,
    subject: "",
    district: "",
    region: (REGIONS as readonly string[]).includes(search.region) ? search.region : "",
    size: search.size === "40plus" || search.size === "under40" ? search.size : "",
    q: search.q.slice(0, 100),
    letter: /^[A-Z]$/.test(letter) ? letter : "",
    page: Math.max(1, Math.min(100000, search.page)),
  };
}

const TITLE = "Shule Bora — Matokeo ya FTNA 2026 | Matokeo Tanzania";
const DESCRIPTION =
  "Orodha isiyo rasmi ya shule bora Tanzania kwa matokeo ya FTNA 2026. Chuja kwa mkoa, idadi ya watahiniwa au herufi, tafuta kwa jina la shule au namba ya kituo.";

export const Route = createFileRoute("/")({
  validateSearch: searchSchema,
  search: {
    middlewares: [stripSearchParams({ region: "", size: "", q: "", letter: "", page: 1 })],
  },
  loaderDeps: ({ search }) => clean(search),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(rankingsQuery(deps)),
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  errorComponent: RankingsError,
  notFoundComponent: () => (
    <p className="p-8 text-center text-muted-foreground">Ukurasa haujapatikana.</p>
  ),
  component: RankingsPage,
});

function RankingsError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <p className="font-semibold">Orodha ya shule haikufunguka.</p>
      <Button
        className="mt-4"
        onClick={() => {
          void router.invalidate();
          reset();
        }}
      >
        Jaribu tena
      </Button>
    </div>
  );
}

const DIVISIONS = [
  ["I", "div1"],
  ["II", "div2"],
  ["III", "div3"],
  ["IV", "div4"],
  ["0", "div0"],
] as const;

const GRID = "md:grid-cols-[3.25rem_5rem_minmax(0,1fr)_8.5rem_5.5rem_repeat(5,2.75rem)_5.5rem]";

function RankingsPage() {
  const search = clean(Route.useSearch());
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(rankingsQuery(search));

  // Live search: the box updates the URL shortly after typing stops.
  const [text, setText] = useState(search.q);
  useEffect(() => setText(search.q), [search.q]);
  useEffect(() => {
    if (text.trim() === search.q) return;
    const timer = setTimeout(() => {
      void navigate({
        to: ".",
        search: (prev) => ({ ...prev, q: text.trim(), page: 1 }),
        replace: true,
        resetScroll: false,
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [text, search.q, navigate]);

  const pageCount = Math.max(1, Math.ceil(data.total / data.pageSize));
  const filtered =
    search.region !== "" || search.size !== "" || search.q !== "" || search.letter !== "";

  return (
    <div className="mx-auto max-w-6xl px-3 py-5 sm:px-4 sm:py-8">
      <h1 className="text-2xl font-bold tracking-tight text-primary-deep sm:text-3xl">Shule Bora</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Matokeo ya FTNA 2026. Shule zimepangwa kwa GPA, kuanzia 1.0000 (bora zaidi) hadi 5.0000.
      </p>

      <section
        aria-label="Vichujio"
        className="mt-4 grid gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-[12rem_14rem_minmax(0,1fr)_auto]"
      >
        <Select
          value={search.region || "all"}
          onValueChange={(v) =>
            void navigate({
              to: ".",
              search: (prev) => ({ ...prev, region: v === "all" ? "" : v, page: 1 }),
              resetScroll: false,
            })
          }
        >
          <SelectTrigger aria-label="Mkoa">
            <SelectValue>{search.region || "Mikoa Yote"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Mikoa Yote</SelectItem>
            {REGIONS.map((r) => (
              <SelectItem key={r} value={r}>
                {r}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={search.size || "all"}
          onValueChange={(v) =>
            void navigate({
              to: ".",
              search: (prev) => ({ ...prev, size: v === "all" ? "" : v, page: 1 }),
              resetScroll: false,
            })
          }
        >
          <SelectTrigger aria-label="Idadi ya watahiniwa">
            <SelectValue>
              {SIZE_OPTIONS.find((o) => o.value === (search.size || "all"))?.label}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {SIZE_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Tafuta kwa jina la shule au namba ya kituo"
            placeholder="Jina la shule au namba (S0239)"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="pl-9"
          />
        </div>

        <Button
          variant="outline"
          disabled={!filtered && text === ""}
          onClick={() => {
            setText("");
            void navigate({ to: ".", search: {}, resetScroll: false });
          }}
        >
          <RotateCcw aria-hidden />
          Futa vichujio
        </Button>
      </section>

      <nav
        aria-label="Chuja shule kwa herufi ya kwanza"
        className="mt-2 flex gap-1 overflow-x-auto rounded-lg border border-border bg-card p-2 sm:flex-wrap"
      >
        {["", ...LETTERS].map((letter) => {
          const active = search.letter === letter;
          return (
            <Link
              key={letter || "all"}
              to="."
              from={Route.fullPath}
              search={(prev) => ({ ...prev, letter, page: 1 })}
              resetScroll={false}
              aria-current={active ? "true" : undefined}
              className={`flex h-9 min-w-9 shrink-0 items-center justify-center rounded px-2 text-sm font-semibold transition-colors ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-secondary-foreground hover:bg-accent"
              }`}
            >
              {letter || "Zote"}
            </Link>
          );
        })}
      </nav>

      <p className="mt-4 text-sm text-muted-foreground" aria-live="polite">
        {data.total === 0 ? "Hakuna shule." : `Shule ${data.total.toLocaleString("en-US")}`}
      </p>

      <div className="mt-2 overflow-hidden rounded-lg border border-border bg-card">
        <div
          aria-hidden
          className={`hidden gap-x-2 bg-primary px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-primary-foreground md:grid ${GRID}`}
        >
          <span>Nafasi</span>
          <span>Kituo</span>
          <span>Jina la shule</span>
          <span>Mkoa</span>
          <span className="text-right">Watahiniwa</span>
          {DIVISIONS.map(([label]) => (
            <span key={label} className="text-right">
              Div {label}
            </span>
          ))}
          <span className="text-right">GPA</span>
        </div>

        {data.rows.length === 0 ? (
          <div className="px-4 py-12 text-center text-sm text-muted-foreground">
            Hakuna shule inayolingana na vichujio hivi. Jaribu mkoa au herufi nyingine, au futa
            utafutaji.
          </div>
        ) : (
          <ol className="divide-y divide-border">
            {data.rows.map((s) => (
              <li key={s.centreNumber}>
                <Link
                  to="/schools/$centre"
                  params={{ centre: s.centreNumber }}
                  className="block px-3 py-3 transition-colors hover:bg-muted focus-visible:bg-accent focus-visible:outline-hidden"
                >
                  {/* Phone layout */}
                  <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] gap-x-2 md:hidden">
                    <span className="font-mono text-lg font-semibold text-primary">{s.pos}</span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{s.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        <span className="font-mono">{s.centreNumber}</span> · {s.region} · watahiniwa{" "}
                        {s.totalCandidates}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-base font-semibold text-primary-deep">
                        {formatGpa(s.gpa)}
                      </p>
                      <p className="text-[0.65rem] uppercase tracking-wide text-muted-foreground">
                        GPA
                      </p>
                    </div>
                    <dl className="col-span-2 col-start-2 mt-2 flex flex-wrap gap-1.5 text-xs">
                      {DIVISIONS.map(([label, key]) => (
                        <div key={label} className="flex gap-1 rounded bg-secondary px-1.5 py-0.5">
                          <dt className="text-muted-foreground">Div {label}</dt>
                          <dd className="font-mono font-semibold">{s[key]}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>

                  {/* Wide layout */}
                  <div className={`hidden items-center gap-x-2 text-sm md:grid ${GRID}`}>
                    <span className="font-mono font-semibold text-primary">{s.pos}</span>
                    <span className="font-mono text-muted-foreground">{s.centreNumber}</span>
                    <span className="truncate font-semibold">{s.name}</span>
                    <span className="truncate text-muted-foreground">{s.region}</span>
                    <span className="text-right font-mono">{s.totalCandidates}</span>
                    {DIVISIONS.map(([label, key]) => (
                      <span key={label} className="text-right font-mono">
                        {s[key]}
                      </span>
                    ))}
                    <span className="text-right font-mono font-semibold text-primary-deep">
                      {formatGpa(s.gpa)}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </div>

      <Pager
        page={data.page}
        pageCount={pageCount}
        onPage={(page) => void navigate({ to: ".", search: (prev) => ({ ...prev, page }) })}
      />
    </div>
  );
}
