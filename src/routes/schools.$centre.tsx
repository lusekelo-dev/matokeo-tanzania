import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatGpa } from "@/lib/gpa";
import { schoolQuery } from "@/lib/results.queries";
import { subjectName } from "@/lib/subjects";

export const Route = createFileRoute("/schools/$centre")({
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(schoolQuery(params.centre.toUpperCase())),
  head: ({ loaderData }) => {
    if (!loaderData) {
      return { meta: [{ title: "Matokeo ya shule" }, { name: "robots", content: "noindex" }] };
    }
    const { school } = loaderData;
    const title = `${school.name} (${school.centreNumber}) — Matokeo ya FTNA 2026 | Matokeo Tanzania`;
    const description = `${school.name}, ${school.region}: GPA ${formatGpa(school.gpa)} (si rasmi), nafasi ya ${school.pos} kitaifa, watahiniwa ${school.totalCandidates}.`;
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
      <ArrowLeft aria-hidden className="size-4" /> Shule zote
    </Link>
  );
}

function SchoolNotFound() {
  const { centre } = Route.useParams();
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <p className="font-semibold">Hakuna shule yenye namba ya kituo {centre.toUpperCase()}.</p>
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
      <p className="font-semibold">Matokeo ya shule hii hayakufunguka.</p>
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

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md bg-secondary px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-mono text-lg font-semibold text-secondary-foreground">{value}</dd>
    </div>
  );
}

const DIVISION_KEYS = ["I", "II", "III", "IV", "0"] as const;
const SEX_ROWS = ["F", "M", "T"] as const;
const GRID = "md:grid-cols-[8rem_3rem_5rem_4rem_minmax(0,1fr)]";
const cell = "border border-border px-2 py-1.5 text-center";
const headCell = `${cell} bg-primary font-semibold text-primary-foreground`;

function SchoolPage() {
  const { centre } = Route.useParams();
  const { data } = useSuspenseQuery(schoolQuery(centre.toUpperCase()));
  const { school, students, subjectStats, divisionSummary } = data;

  return (
    <div className="mx-auto max-w-6xl px-3 py-5 sm:px-4 sm:py-8">
      <BackLink />

      <header className="mt-3 rounded-lg border border-border bg-card p-4">
        <p className="font-mono text-sm text-muted-foreground">{school.centreNumber}</p>
        <h1 className="text-2xl font-bold tracking-tight text-primary-deep">{school.name}</h1>
        <p className="text-sm text-muted-foreground">Mkoa wa {school.region} · FTNA 2026</p>
        <dl className="mt-4 grid grid-cols-3 gap-2">
          <Stat label="Nafasi kitaifa" value={school.pos} />
          <Stat label="GPA" value={formatGpa(school.gpa)} />
          <Stat label="Watahiniwa" value={school.totalCandidates} />
        </dl>
      </header>

      <section
        aria-labelledby="division-summary"
        className="mt-4 rounded-lg border border-border bg-card p-3 sm:p-4"
      >
        <h2
          id="division-summary"
          className="text-center text-sm font-bold uppercase tracking-wide text-primary-deep"
        >
          Division Performance Summary
        </h2>
        <table className="mx-auto mt-2 w-full max-w-md border-collapse font-mono text-sm">
          <thead>
            <tr>
              <th scope="col" className={headCell}>
                SEX
              </th>
              {DIVISION_KEYS.map((d) => (
                <th key={d} scope="col" className={headCell}>
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SEX_ROWS.map((sex) => (
              <tr key={sex} className={sex === "T" ? "bg-secondary font-semibold" : undefined}>
                <th scope="row" className={cell}>
                  {sex}
                </th>
                {DIVISION_KEYS.map((d) => (
                  <td key={d} className={cell}>
                    {divisionSummary[sex][d]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-center text-xs text-muted-foreground">
          F = Wasichana, M = Wavulana, T = Jumla
        </p>
      </section>

      <h2 className="mt-6 text-lg font-semibold">Matokeo ya wanafunzi</h2>
      <div className="mt-2 overflow-hidden rounded-lg border border-border bg-card">
        <div
          aria-hidden
          className={`hidden gap-x-3 bg-primary px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-primary-foreground md:grid ${GRID}`}
        >
          <span>Namba</span>
          <span>Jinsi</span>
          <span>Daraja</span>
          <span>Pointi</span>
          <span>Alama za masomo</span>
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
                  <dt className="text-muted-foreground md:sr-only">Jinsi</dt>
                  <dd>{st.gender || "—"}</dd>
                </div>
                <div className="flex gap-1">
                  <dt className="text-muted-foreground md:sr-only">Div</dt>
                  <dd className="font-semibold">{st.division || "—"}</dd>
                </div>
                <div className="flex gap-1">
                  <dt className="text-muted-foreground md:sr-only">Pointi</dt>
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
        Matokeo ya ABS, W na I yanaonyeshwa lakini hayahesabiwi kwenye GPA.
      </p>

      <h2 className="mt-6 text-lg font-semibold">
        Ufaulu wa Kila Somo{" "}
        <span className="font-normal text-muted-foreground">(Subject Performance Summary)</span>
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Masomo yamepangwa kuanzia lililofanya vizuri zaidi (GPA ndogo) kwenda chini.
      </p>
      {subjectStats.length === 0 ? (
        <p className="mt-2 rounded-lg border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
          Hakuna alama za masomo za kuhesabu kwa shule hii.
        </p>
      ) : (
        <div className="mt-2 overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full min-w-[42rem] border-collapse text-sm">
            <thead>
              <tr className="bg-primary text-xs uppercase tracking-wide text-primary-foreground">
                <th scope="col" className="px-2 py-2.5 text-left font-semibold">
                  Nafasi
                </th>
                <th scope="col" className="px-2 py-2.5 text-left font-semibold">
                  Msimbo
                </th>
                <th scope="col" className="px-2 py-2.5 text-left font-semibold">
                  Jina la somo
                </th>
                <th scope="col" className="px-2 py-2.5 text-right font-semibold">
                  Waliofanya
                </th>
                {["A", "B", "C", "D", "F"].map((g) => (
                  <th key={g} scope="col" className="px-2 py-2.5 text-right font-semibold">
                    {g}
                  </th>
                ))}
                <th scope="col" className="px-2 py-2.5 text-right font-semibold">
                  GPA ya somo
                </th>
                <th scope="col" className="px-2 py-2.5 text-center font-semibold">
                  Daraja la somo
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {subjectStats.map((s) => (
                <tr key={s.code}>
                  <td className="px-2 py-2 font-mono font-semibold text-primary">{s.pos}</td>
                  <td className="whitespace-nowrap px-2 py-2 font-mono text-muted-foreground">
                    {s.code}
                  </td>
                  <td className="px-2 py-2 font-medium">{subjectName(s.code)}</td>
                  <td className="px-2 py-2 text-right font-mono">{s.sat}</td>
                  <td className="px-2 py-2 text-right font-mono">{s.a}</td>
                  <td className="px-2 py-2 text-right font-mono">{s.b}</td>
                  <td className="px-2 py-2 text-right font-mono">{s.c}</td>
                  <td className="px-2 py-2 text-right font-mono">{s.d}</td>
                  <td className="px-2 py-2 text-right font-mono">{s.f}</td>
                  <td className="px-2 py-2 text-right font-mono font-semibold text-primary-deep">
                    {formatGpa(s.gpa)}
                  </td>
                  <td className="px-2 py-2 text-center font-mono font-semibold">{s.grade}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
