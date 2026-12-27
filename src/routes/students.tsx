import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, stripSearchParams } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Lock, RotateCcw } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";

import { Pager } from "@/components/pager";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getTopStudents, submitPayment } from "@/lib/access.functions";
import { formatTsh, NETWORKS, PAY_NUMBER, PLANS, WHATSAPP_URL, type PlanId } from "@/lib/plans";
import { REGIONS } from "@/lib/regions";

const GENDERS = [
  { value: "all", label: "Jinsi Zote" },
  { value: "F", label: "Wasichana" },
  { value: "M", label: "Wavulana" },
] as const;

const STORAGE_KEY = "matokeo-access";
type Credentials = { phone: string; reference: string };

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

const TITLE = "Wanafunzi Bora — FTNA 2026 | Matokeo Tanzania";
const DESCRIPTION =
  "Orodha isiyo rasmi ya wanafunzi bora wa FTNA 2026 Tanzania, kuanzia pointi 7. Chuja kwa jinsi, mkoa na shule.";

export const Route = createFileRoute("/students")({
  validateSearch: searchSchema,
  search: { middlewares: [stripSearchParams({ gender: "", region: "", school: "", page: 1 })] },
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
  component: StudentsPage,
});

function Paywall({ notice, onSaved }: { notice: string; onSaved: (c: Credentials) => void }) {
  const submit = useServerFn(submitPayment);
  const [plan, setPlan] = useState<PlanId>("day");
  const [network, setNetwork] = useState<(typeof NETWORKS)[number]>("M-Pesa");
  const mutation = useMutation({
    mutationFn: (input: Credentials) => submit({ data: { ...input, plan, network } }),
    onSuccess: (result) => {
      if (result.ok) onSaved({ phone: result.phone, reference: result.reference });
    },
  });
  const error = mutation.isError
    ? "Kuna hitilafu. Jaribu tena."
    : mutation.data && !mutation.data.ok
      ? mutation.data.message
      : "";

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    mutation.mutate({
      phone: String(form.get("phone") ?? ""),
      reference: String(form.get("reference") ?? ""),
    });
  }

  return (
    <section className="mt-4 rounded-lg border border-border bg-card p-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-primary-deep">
        <Lock aria-hidden className="size-5" /> Fungua orodha ya Wanafunzi Bora
      </h2>
      {notice && (
        <p role="status" className="mt-2 rounded-md bg-secondary p-3 text-sm font-medium">
          {notice}
        </p>
      )}
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
        <li>Chagua kifurushi hapa chini.</li>
        <li>
          Lipa kwenda namba <strong className="font-mono">{PAY_NUMBER}</strong> kwa{" "}
          {NETWORKS.join(", ")}.
        </li>
        <li>Jaza namba uliyolipia na kumbukumbu ya muamala kutoka kwenye SMS, kisha thibitisha.</li>
      </ol>

      <form onSubmit={onSubmit} className="mt-4 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(PLANS) as PlanId[]).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={plan === id}
              onClick={() => setPlan(id)}
              className={`rounded-md border px-3 py-3 text-left transition-colors ${
                plan === id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-secondary text-secondary-foreground hover:bg-accent"
              }`}
            >
              <span className="block font-mono text-lg font-semibold">
                {formatTsh(PLANS[id].amount)}
              </span>
              <span className="block text-sm">{PLANS[id].label}</span>
            </button>
          ))}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pay-network">Mtandao uliolipia</Label>
          <Select value={network} onValueChange={(v) => setNetwork(v as (typeof NETWORKS)[number])}>
            <SelectTrigger id="pay-network">
              <SelectValue>{network}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {NETWORKS.map((n) => (
                <SelectItem key={n} value={n}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pay-phone">Namba ya simu uliyolipia</Label>
          <Input id="pay-phone" name="phone" type="tel" required placeholder="0712345678" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pay-reference">Kumbukumbu ya muamala</Label>
          <Input id="pay-reference" name="reference" required maxLength={40} className="font-mono uppercase" />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={mutation.isPending} className="w-full sm:w-auto">
          {mutation.isPending ? "Inatuma…" : "Thibitisha malipo"}
        </Button>
        <p className="text-xs text-muted-foreground">
          Umeshalipa awali? Jaza namba na kumbukumbu ileile kufungua tena. Msaada / WhatsApp:{" "}
          <a href={WHATSAPP_URL} className="font-medium text-primary underline">
            {PAY_NUMBER}
          </a>
        </p>
      </form>
    </section>
  );
}

const GRID = "md:grid-cols-[3rem_8rem_3rem_minmax(0,11rem)_3rem_3.5rem_minmax(0,1fr)]";

function StudentsPage() {
  const search = clean(Route.useSearch());
  const navigate = Route.useNavigate();
  const load = useServerFn(getTopStudents);

  // Saved access lives in this browser; it is read after the page loads.
  const [creds, setCreds] = useState<Credentials | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Credentials | null;
      if (saved && typeof saved.phone === "string" && typeof saved.reference === "string") {
        setCreds({ phone: saved.phone, reference: saved.reference });
      }
    } catch {
      // Unreadable saved access: ask again.
    }
    setReady(true);
  }, []);

  function save(next: Credentials | null) {
    setCreds(next);
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(STORAGE_KEY);
  }

  const query = useQuery({
    queryKey: ["students", creds, search],
    queryFn: () => load({ data: { ...(creds ?? { phone: "", reference: "" }), ...search } }),
    enabled: ready, // also without saved access: the unlocked admin gets the list
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.access.state === "pending" ? 30_000 : false),
  });
  const state = query.data?.access.state;
  const data = query.data?.list ?? null;
  const filtered = search.gender !== "" || search.region !== "" || search.school !== "";

  return (
    <div className="mx-auto max-w-6xl px-3 py-5 sm:px-4 sm:py-8">
      <h1 className="text-2xl font-bold tracking-tight text-primary-deep sm:text-3xl">
        Wanafunzi Bora
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        FTNA 2026. Wanafunzi wamepangwa kwa pointi (7 ni bora zaidi), kisha kwa asilimia ya alama A.
        Wenye pointi na asilimia sawa wanashika nafasi moja.
      </p>

      {!ready || query.isPending ? (
        <p className="mt-6 text-sm text-muted-foreground">Inapakia…</p>
      ) : query.isError ? (
        <div className="mt-6 text-sm">
          <p className="font-semibold">Orodha haikufunguka.</p>
          <Button className="mt-3" onClick={() => void query.refetch()}>
            Jaribu tena
          </Button>
        </div>
      ) : state === "pending" ? (
        <section role="status" className="mt-4 rounded-lg border border-border bg-card p-4 text-sm">
          <p className="font-semibold text-primary-deep">Malipo yako yanakaguliwa.</p>
          <p className="mt-1 text-muted-foreground">
            Kumbukumbu <span className="font-mono">{creds?.reference}</span> imepokelewa. Orodha
            itafunguka mara malipo yakithibitishwa. Msaada / WhatsApp: {PAY_NUMBER}.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => void query.refetch()} disabled={query.isFetching}>
              Kagua tena
            </Button>
            <Button variant="outline" onClick={() => save(null)}>
              Badili kumbukumbu
            </Button>
          </div>
        </section>
      ) : state !== "active" || !data ? (
        <Paywall
          notice={
            state === "expired"
              ? "Muda wa kifurushi chako umeisha. Lipia tena kuendelea."
              : state === "rejected"
                ? "Malipo hayakuthibitishwa. Hakikisha kumbukumbu ya muamala ni sahihi."
                : ""
          }
          onSaved={save}
        />
      ) : (
        <>
          {query.data?.admin && (
            <p role="status" className="mt-4 rounded-md bg-secondary px-3 py-2 text-sm text-secondary-foreground">
              Umeingia kama admin: orodha imefunguliwa bila malipo.
            </p>
          )}
          <section
            aria-label="Vichujio"
            className="mt-4 grid gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-3"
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
              <SelectTrigger aria-label="Jinsi">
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
                  search: (prev) => ({ ...prev, region: v === "all" ? "" : v, school: "", page: 1 }),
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
            <Button
              variant="outline"
              disabled={!filtered}
              onClick={() => void navigate({ to: ".", search: {}, resetScroll: false })}
            >
              <RotateCcw aria-hidden />
              Futa vichujio
            </Button>
          </section>

          <p className="mt-4 text-sm text-muted-foreground" aria-live="polite">
            {data.total === 0
              ? "Hakuna wanafunzi."
              : `Wanafunzi ${data.total.toLocaleString("en-US")}`}
            {search.school && ` · Shule ${search.school}`}
          </p>

          <div className="mt-2 overflow-hidden rounded-lg border border-border bg-card">
            <div
              aria-hidden
              className={`hidden gap-x-3 bg-primary px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-primary-foreground md:grid ${GRID}`}
            >
              <span>Nafasi</span>
              <span>Namba</span>
              <span>Jinsi</span>
              <span>Shule</span>
              <span>Div</span>
              <span>Pointi</span>
              <span>Alama za masomo</span>
            </div>
            <ol className="divide-y divide-border">
              {data.rows.map((st) => (
                <li
                  key={`${st.centreNumber}-${st.indexNumber}`}
                  className={`grid grid-cols-[2.75rem_minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 px-3 py-3 text-sm md:items-start ${GRID}`}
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
                      Pointi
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
                      · {st.gender || "—"} · Div{" "}
                      <span className="font-semibold text-foreground">{st.division || "—"}</span>
                    </span>
                  </span>
                  <span className="hidden font-semibold md:block">{st.division || "—"}</span>
                  <span className="hidden font-mono font-semibold text-primary-deep md:block">
                    {st.points ?? "—"}
                  </span>
                  <ul className="col-span-2 col-start-2 flex flex-wrap gap-1 md:col-span-1 md:col-start-auto">
                    <li className="whitespace-nowrap rounded bg-secondary px-1.5 py-0.5 font-mono text-xs font-semibold">
                      A {st.aCount}/{st.subjectCount}
                    </li>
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
          </div>

          <Pager
            page={data.page}
            pageCount={Math.max(1, Math.ceil(data.total / data.pageSize))}
            onPage={(page) => void navigate({ to: ".", search: (prev) => ({ ...prev, page }) })}
          />
        </>
      )}
    </div>
  );
}
