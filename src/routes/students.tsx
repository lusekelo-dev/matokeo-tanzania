import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  stripSearchParams,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { Check, ChevronLeft, ChevronRight, ChevronsUpDown, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { REGIONS } from "@/lib/regions";
import { rankingsQuery, topStudentsQuery } from "@/lib/results.queries";

const GENDERS = [
  { value: "all", label: "All Genders" },
  { value: "F", label: "Female" },
  { value: "M", label: "Male" },
] as const;

const searchSchema = z.object({
  gender: z.string().default("").catch(""),
  region: z.string().default("").catch(""),
  school: z.string().default("").catch(""),
  page: z.number().int().default(1).catch(1),
});

function clean(search: z.infer<typeof searchSchema>) {
  return {
    gender: search.gender === "F" || search.gender === "M" ? search.gender : "",
    region: (REGIONS as readonly string[]).includes(search.region) ? search.region : "",
    school: /^[A-Za-z]\d{3,5}$/.test(search.school) ? search.school.toUpperCase() : "",
    page: Math.max(1, Math.min(100000, search.page)),
  };
}

export const Route = createFileRoute("/students")({
  validateSearch: searchSchema,
  search: { middlewares: [stripSearchParams({ gender: "", region: "", school: "", page: 1 })] },
  loaderDeps: ({ search }) => clean(search),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(topStudentsQuery(deps)),
  head: () => ({
    meta: [
      { title: "Top Students — CSEE Evaluation Results, Tanzania" },
      {
        name: "description",
        content:
          "Unofficial ranking of CSEE candidates in Tanzania by aggregate points, from 7 points upward. Filter by gender, region and school.",
      },
      { property: "og:title", content: "Top Students — CSEE Evaluation Results, Tanzania" },
      {
        property: "og:description",
        content: "CSEE candidates ranked by aggregate points, lowest first.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  errorComponent: StudentsError,
  notFoundComponent: () => <p className="p-8 text-center text-muted-foreground">Page not found.</p>,
  component: StudentsPage,
});

function StudentsError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <p className="font-semibold">The student rankings didn't load.</p>
      <Button
        className="mt-4"
        onClick={() => {
          void router.invalidate();
          reset();
        }}
      >
        Try again
      </Button>
    </div>
  );
}

/** School picker: searches schools by name or centre number, within the chosen region. */
function SchoolFilter({
  region,
  value,
  onChange,
}: {
  region: string;
  value: string;
  onChange: (centre: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);

  const options = useQuery({
    ...rankingsQuery({ region, size: "", q: term, page: 1 }),
    enabled: open,
  });
  const selected = useQuery({
    ...rankingsQuery({ region: "", size: "", q: value, page: 1 }),
    enabled: value !== "",
    select: (d) => d.rows.find((r) => r.centreNumber === value),
  });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="School"
          className="w-full justify-between font-normal"
        >
          <span className="truncate">
            {value === "" ? "All Schools" : (selected.data?.name ?? value)}
          </span>
          <ChevronsUpDown aria-hidden className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-64 p-0">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="School name or centre no."
            value={text}
            onValueChange={setText}
          />
          <CommandList>
            <CommandEmpty>{options.isPending ? "Searching…" : "No schools found."}</CommandEmpty>
            <CommandGroup>
              {term === "" && (
                <CommandItem
                  value="all"
                  onSelect={() => {
                    onChange("");
                    setOpen(false);
                  }}
                >
                  All Schools
                  {value === "" && <Check aria-hidden className="ml-auto" />}
                </CommandItem>
              )}
              {options.data?.rows.map((s) => (
                <CommandItem
                  key={s.centreNumber}
                  value={s.centreNumber}
                  onSelect={() => {
                    onChange(s.centreNumber);
                    setOpen(false);
                  }}
                >
                  <span className="truncate">{s.name}</span>
                  <span className="ml-auto font-mono text-xs text-muted-foreground">
                    {s.centreNumber}
                  </span>
                  {value === s.centreNumber && <Check aria-hidden />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

const GRID = "md:grid-cols-[3rem_8rem_3rem_minmax(0,11rem)_3rem_3.5rem_minmax(0,1fr)]";

function StudentsPage() {
  const search = clean(Route.useSearch());
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(topStudentsQuery(search));

  const pageCount = Math.max(1, Math.ceil(data.total / data.pageSize));
  const filtered = search.gender !== "" || search.region !== "" || search.school !== "";

  return (
    <div className="mx-auto max-w-6xl px-3 py-5 sm:px-4 sm:py-8">
      <h1 className="text-2xl font-bold tracking-tight text-primary-deep sm:text-3xl">
        Top Students
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Candidates ranked by aggregate points, from 7 (best) upward. Lower is better; candidates
        with the same points share a position.
      </p>

      <section
        aria-label="Filters"
        className="mt-4 grid gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-[11rem_12rem_minmax(0,1fr)_auto]"
      >
        <Select
          value={search.gender || "all"}
          onValueChange={(v) =>
            void navigate({
              to: ".",
              search: (prev) => ({ ...prev, gender: v === "all" ? "" : v, page: 1 }),
              resetScroll: false,
            })
          }
        >
          <SelectTrigger aria-label="Gender">
            <SelectValue>
              {GENDERS.find((g) => g.value === (search.gender || "all"))?.label}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {GENDERS.map((g) => (
              <SelectItem key={g.value} value={g.value}>
                {g.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={search.region || "all"}
          onValueChange={(v) =>
            void navigate({
              to: ".",
              // A school belongs to one region, so changing the region clears the school.
              search: (prev) => ({ ...prev, region: v === "all" ? "" : v, school: "", page: 1 }),
              resetScroll: false,
            })
          }
        >
          <SelectTrigger aria-label="Region">
            <SelectValue>{search.region || "All Regions"}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Regions</SelectItem>
            {REGIONS.map((r) => (
              <SelectItem key={r} value={r}>
                {r}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <SchoolFilter
          region={search.region}
          value={search.school}
          onChange={(centre) =>
            void navigate({
              to: ".",
              search: (prev) => ({ ...prev, school: centre, page: 1 }),
              resetScroll: false,
            })
          }
        />

        <Button
          variant="outline"
          disabled={!filtered}
          onClick={() => void navigate({ to: ".", search: {}, resetScroll: false })}
        >
          <RotateCcw aria-hidden />
          Reset
        </Button>
      </section>

      <p className="mt-4 text-sm text-muted-foreground" aria-live="polite">
        {data.total === 0
          ? "No students match."
          : `${data.total.toLocaleString()} ${data.total === 1 ? "student" : "students"}`}
      </p>

      <div className="mt-2 overflow-hidden rounded-lg border border-border bg-card">
        <div
          aria-hidden
          className={`hidden gap-x-3 border-b border-border bg-secondary px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-secondary-foreground md:grid ${GRID}`}
        >
          <span>Pos</span>
          <span>Index no.</span>
          <span>Sex</span>
          <span>School name</span>
          <span>Div</span>
          <span>Points</span>
          <span>Subject grades</span>
        </div>

        {data.rows.length === 0 ? (
          <div className="px-4 py-12 text-center text-sm text-muted-foreground">
            No students match these filters. Try another gender, region or school.
          </div>
        ) : (
          <ol className="divide-y divide-border">
            {data.rows.map((st) => (
              <li
                key={`${st.centreNumber}-${st.indexNumber}`}
                className={`grid grid-cols-[2.25rem_minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 px-3 py-3 text-sm md:items-start ${GRID}`}
              >
                <span className="row-span-2 font-mono text-lg font-semibold text-primary md:row-span-1 md:text-sm">
                  {st.pos}
                </span>
                <span className="font-mono font-semibold md:font-normal">{st.indexNumber}</span>
                <span className="row-span-2 text-right md:hidden">
                  <span className="block font-mono text-base font-semibold text-primary-deep">
                    {st.points ?? "—"}
                  </span>
                  <span className="block text-[0.65rem] uppercase tracking-wide text-muted-foreground">
                    Points
                  </span>
                </span>
                <span className="hidden md:block">{st.gender || "—"}</span>
                <span className="min-w-0 text-xs text-muted-foreground md:text-sm md:text-foreground">
                  <Link
                    to="/schools/$centre"
                    params={{ centre: st.centreNumber }}
                    className="font-medium text-primary hover:underline"
                  >
                    {st.schoolName}
                  </Link>
                  <span className="md:hidden">
                    {" "}
                    · {st.gender === "F" ? "Female" : st.gender === "M" ? "Male" : "—"} · Div{" "}
                    <span className="font-semibold text-foreground">{st.division || "—"}</span>
                  </span>
                </span>
                <span className="hidden font-semibold md:block">{st.division || "—"}</span>
                <span className="hidden font-mono font-semibold text-primary-deep md:block">
                  {st.points ?? "—"}
                </span>
                <ul className="col-span-2 col-start-2 flex flex-wrap gap-1 md:col-span-1 md:col-start-auto">
                  {Object.entries(st.subjects).map(([subject, grade]) => (
                    <li
                      key={subject}
                      className="whitespace-nowrap rounded border border-border px-1.5 py-0.5 text-xs"
                    >
                      <span className="text-muted-foreground">{subject}</span>{" "}
                      <span className="font-mono font-semibold">{grade}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </div>

      {pageCount > 1 && (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3">
          <Button asChild variant="outline" size="sm">
            <Link
              to="."
              from={Route.fullPath}
              search={(prev) => ({ ...prev, page: Math.max(1, data.page - 1) })}
              disabled={data.page <= 1}
            >
              <ChevronLeft aria-hidden /> Previous
            </Link>
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {Math.min(data.page, pageCount)} of {pageCount}
          </span>
          <Button asChild variant="outline" size="sm">
            <Link
              to="."
              from={Route.fullPath}
              search={(prev) => ({ ...prev, page: Math.min(pageCount, data.page + 1) })}
              disabled={data.page >= pageCount}
            >
              Next <ChevronRight aria-hidden />
            </Link>
          </Button>
        </nav>
      )}
    </div>
  );
}
