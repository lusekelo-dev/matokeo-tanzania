import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatGpa } from "@/lib/gpa";
import { schoolQuery } from "@/lib/results.queries";

export const Route = createFileRoute("/schools/$centre")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(schoolQuery(params.centre.toUpperCase())),
  head: ({ loaderData }) => {
    if (!loaderData) {
      return { meta: [{ title: "School results" }, { name: "robots", content: "noindex" }] };
    }
    const { school } = loaderData;
    const title = `${school.name} (${school.centreNumber}) — CSEE results & ranking`;
    const description = `${school.name}, ${school.region}: unofficial CSEE GPA ${formatGpa(school.gpa)}, rank ${school.pos}, ${school.totalCandidates} candidates.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  errorComponent: SchoolError,
  notFoundComponent: SchoolNotFound,
  component: SchoolPage,
});

function BackLink() {
  return (
    <Link
      to="/"
      className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
    >
      <ArrowLeft aria-hidden className="size-4" /> All rankings
    </Link>
  );
}

function SchoolNotFound() {
  const { centre } = Route.useParams();
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <p className="font-semibold">No school with centre number {centre.toUpperCase()}.</p>
      <div className="mt-4">
        <BackLink />
      </div>
    </div>
  );
}

function SchoolError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <p className="font-semibold">This school's results didn't load.</p>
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

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md bg-secondary px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-mono text-lg font-semibold text-secondary-foreground">{value}</dd>
    </div>
  );
}

const GRID = "md:grid-cols-[8rem_3rem_5rem_4rem_minmax(0,1fr)]";

function SchoolPage() {
  const { centre } = Route.useParams();
  const { data } = useSuspenseQuery(schoolQuery(centre.toUpperCase()));
  const { school, students } = data;

  return (
    <div className="mx-auto max-w-6xl px-3 py-5 sm:px-4 sm:py-8">
      <BackLink />

      <header className="mt-3 rounded-lg border border-border bg-card p-4">
        <p className="font-mono text-sm text-muted-foreground">{school.centreNumber}</p>
        <h1 className="text-2xl font-bold tracking-tight text-primary-deep">{school.name}</h1>
        <p className="text-sm text-muted-foreground">{school.region} Region</p>
        <dl className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          <Stat label="Overall rank" value={school.pos} />
          <Stat label="GPA" value={formatGpa(school.gpa)} />
          <Stat label="Candidates" value={school.totalCandidates} />
          <Stat label="Div I" value={school.div1} />
          <Stat label="Div II" value={school.div2} />
          <Stat label="Div III" value={school.div3} />
          <Stat label="Div IV" value={school.div4} />
          <Stat label="Div 0" value={school.div0} />
        </dl>
      </header>

      <h2 className="mt-6 text-lg font-semibold">Student results</h2>
      <div className="mt-2 overflow-hidden rounded-lg border border-border bg-card">
        <div
          aria-hidden
          className={`hidden gap-x-3 bg-secondary px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-secondary-foreground md:grid ${GRID}`}
        >
          <span>Index no.</span>
          <span>Sex</span>
          <span>Division</span>
          <span>Points</span>
          <span>Subject grades</span>
        </div>
        <ul className="divide-y divide-border">
          {students.map((st) => (
            <li
              key={st.indexNumber}
              className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 px-3 py-3 text-sm md:items-start ${GRID}`}
            >
              <span className="font-mono font-semibold md:font-normal">{st.indexNumber}</span>
              <dl className="flex gap-3 md:contents">
                <div className="flex gap-1">
                  <dt className="text-muted-foreground md:sr-only">Sex</dt>
                  <dd>{st.gender || "—"}</dd>
                </div>
                <div className="flex gap-1">
                  <dt className="text-muted-foreground md:sr-only">Div</dt>
                  <dd className="font-semibold">{st.division || "—"}</dd>
                </div>
                <div className="flex gap-1">
                  <dt className="text-muted-foreground md:sr-only">Pts</dt>
                  <dd className="font-mono">{st.points ?? "—"}</dd>
                </div>
              </dl>
              <ul className="col-span-2 flex flex-wrap gap-1 md:col-span-1">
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
        </ul>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        ABS, W and I results are shown but not counted in the GPA.
      </p>
    </div>
  );
}
