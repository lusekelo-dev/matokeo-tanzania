import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check, Download, FileUp, Lock, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  decidePayment,
  getAdminStatus,
  getFeedback,
  getPayments,
  getPushStatus,
  lockAdmin,
  unlockAdmin,
  uploadResults,
} from "@/lib/admin.functions";
import { formatTsh, PLANS, isPlanId } from "@/lib/plans";
import { chunkSchools, parseResultsFile, type ParsedImport } from "@/lib/results-import";

export const Route = createFileRoute("/admin")({
  loader: () => getAdminStatus(),
  head: () => ({
    meta: [
      { title: "Admin — Upload results" },
      { name: "description", content: "Upload NECTA results to update the school rankings." },
      { name: "robots", content: "noindex" },
    ],
  }),
  errorComponent: () => (
    <p className="p-8 text-center text-muted-foreground">The admin page didn't load. Refresh to try again.</p>
  ),
  notFoundComponent: () => <p className="p-8 text-center text-muted-foreground">Page not found.</p>,
  component: AdminPage,
});

function AdminPage() {
  const { unlocked } = Route.useLoaderData();
  return (
    <div className="mx-auto max-w-2xl px-3 py-5 sm:px-4 sm:py-8">
      <h1 className="text-2xl font-bold tracking-tight text-primary-deep">Admin</h1>
      {unlocked ? (
        <Tabs defaultValue="payments" className="mt-4">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="payments">Malipo</TabsTrigger>
            <TabsTrigger value="feedback">Maoni</TabsTrigger>
            <TabsTrigger value="upload">Pakia matokeo</TabsTrigger>
          </TabsList>
          <TabsContent value="payments">
            <PaymentsPanel />
          </TabsContent>
          <TabsContent value="feedback">
            <FeedbackPanel />
          </TabsContent>
          <TabsContent value="upload">
            <UploadPanel />
          </TabsContent>
        </Tabs>
      ) : (
        <UnlockForm />
      )}
    </div>
  );
}

function UnlockForm() {
  const router = useRouter();
  const unlock = useServerFn(unlockAdmin);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password") ?? "");
    setBusy(true);
    setError("");
    try {
      const result = await unlock({ data: { password } });
      if (result.ok) await router.invalidate();
      else setError(result.message);
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="space-y-1.5">
        <Label htmlFor="admin-password">Admin password</Label>
        <Input
          id="admin-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? "Checking…" : "Unlock"}
      </Button>
    </form>
  );
}

function UploadPanel() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const upload = useServerFn(uploadResults);
  const lock = useServerFn(lockAdmin);
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [failure, setFailure] = useState("");

  async function onFile(file: File | undefined) {
    setParsed(null);
    setFailure("");
    setFileName(file?.name ?? "");
    if (!file) return;
    setParsed(parseResultsFile(await file.text(), file.name));
  }

  async function onUpload() {
    if (!parsed || parsed.schools.length === 0) return;
    const chunks = chunkSchools(parsed.schools);
    let schools = 0;
    let students = 0;
    setFailure("");
    setProgress(0);
    try {
      for (const [i, chunk] of chunks.entries()) {
        const result = await upload({ data: { schools: chunk } });
        if (!result.ok) {
          setFailure(
            `${result.message}${schools > 0 ? ` ${schools} schools were saved before this.` : ""}`,
          );
          if (result.message.includes("imefungwa")) await router.invalidate();
          return;
        }
        schools += result.schools;
        students += result.students;
        setProgress(Math.round(((i + 1) / chunks.length) * 100));
      }
      toast.success(
        `Saved ${schools.toLocaleString()} schools and ${students.toLocaleString()} students. Rankings recalculated.`,
      );
      setParsed(null);
      setFileName("");
    } catch {
      setFailure(
        `The upload stopped unexpectedly.${schools > 0 ? ` ${schools} schools were saved before this.` : ""} Check the file and try again.`,
      );
    } finally {
      setProgress(null);
      await queryClient.invalidateQueries({ queryKey: ["rankings"] });
      await queryClient.invalidateQueries({ queryKey: ["school"] });
      await queryClient.invalidateQueries({ queryKey: ["students"] });
    }
  }

  const studentCount = parsed?.schools.reduce((n, s) => n + s.students.length, 0) ?? 0;

  return (
    <div className="mt-2 space-y-4">
      <section className="space-y-3 rounded-lg border border-border bg-card p-4">
        <div className="space-y-1.5">
          <Label htmlFor="results-file">Results file (CSV or JSON)</Label>
          <Input
            id="results-file"
            key={fileName === "" ? "empty" : "chosen"}
            type="file"
            accept=".csv,.json,text/csv,application/json"
            disabled={progress !== null}
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </div>
        <p className="text-sm text-muted-foreground">
          Each school in the file replaces that school's stored results. Schools not in the file are
          left as they are. GPA and rankings are recalculated automatically.
        </p>

        {parsed && (
          <div className="space-y-2 rounded-md bg-secondary p-3 text-sm">
            <p className="font-semibold text-secondary-foreground">
              {fileName}: {parsed.schools.length.toLocaleString()} schools,{" "}
              {studentCount.toLocaleString()} students ready
            </p>
            {parsed.errors.length > 0 && (
              <div>
                <p className="text-destructive">
                  {parsed.errors.length.toLocaleString()} problems — these entries will be skipped:
                </p>
                <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                  {parsed.errors.slice(0, 8).map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                  {parsed.errors.length > 8 && <li>…and {parsed.errors.length - 8} more</li>}
                </ul>
              </div>
            )}
          </div>
        )}

        {progress !== null && <Progress value={progress} aria-label="Upload progress" />}
        {failure && (
          <p role="alert" className="text-sm text-destructive">
            {failure}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => void onUpload()}
            disabled={!parsed || parsed.schools.length === 0 || progress !== null}
          >
            <FileUp aria-hidden />
            {progress !== null ? `Uploading… ${progress}%` : "Upload and recalculate"}
          </Button>
          <Button
            variant="outline"
            disabled={progress !== null}
            onClick={async () => {
              await lock();
              await router.invalidate();
            }}
          >
            <Lock aria-hidden />
            Lock
          </Button>
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">File format</h2>
          <Button asChild variant="outline" size="sm">
            <a href="/downloads/results-template.csv" download="results-template.csv">
              <Download aria-hidden />
              Download Sample CSV Template
            </a>
          </Button>
        </div>
        <p className="mt-2 text-muted-foreground">
          <strong className="text-foreground">CSV</strong> — one row per student, with this header
          row:
        </p>
        <pre className="mt-1 overflow-x-auto rounded bg-muted p-2 font-mono text-xs">
          {`centre_number,school_name,region,index_number,gender,division,points,subjects
S0239,St. Francis Girls,Mbeya,S0239/0001,F,I,7,"CIV - 'A' HIST - 'A' B/MATH - 'B'"`}
        </pre>
        <p className="mt-3 text-muted-foreground">
          <strong className="text-foreground">JSON</strong> — a list of schools, each with its
          students:
        </p>
        <pre className="mt-1 overflow-x-auto rounded bg-muted p-2 font-mono text-xs">
          {`{ "schools": [ {
  "centre_number": "S0239", "name": "St. Francis Girls", "region": "Mbeya",
  "students": [ { "index_number": "S0239/0001", "gender": "F", "division": "I",
    "points": 7, "subjects": { "CIV": "A", "HIST": "A", "B/MATH": "B" } } ]
} ] }`}
        </pre>
        <p className="mt-3 text-muted-foreground">
          Grades A, B, C, D and F and divisions I, II, III, IV and 0 are counted. ABS, W and I are
          stored but left out of the GPA.
        </p>
      </section>
    </div>
  );
}

function when(iso: string) {
  return new Date(iso).toLocaleString("sw-TZ", { dateStyle: "medium", timeStyle: "short" });
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Inasubiri",
  approved: "Imethibitishwa",
  rejected: "Imekataliwa",
};

function PaymentsPanel() {
  const queryClient = useQueryClient();
  const load = useServerFn(getPayments);
  const loadPush = useServerFn(getPushStatus);
  const decide = useServerFn(decidePayment);
  const payments = useQuery({ queryKey: ["admin", "payments"], queryFn: () => load(), refetchInterval: 30_000 });
  const push = useQuery({ queryKey: ["admin", "push"], queryFn: () => loadPush() });
  const review = useMutation({
    mutationFn: (input: { id: string; approve: boolean }) => decide({ data: input }),
    onSuccess: async (result, input) => {
      if (result.ok) toast.success(input.approve ? "Malipo yamethibitishwa." : "Malipo yamekataliwa.");
      else toast.error(result.message);
      await queryClient.invalidateQueries({ queryKey: ["admin", "payments"] });
    },
    onError: () => toast.error("Hatukuweza kuhifadhi uamuzi. Jaribu tena."),
  });
  const rows = payments.data ?? [];
  const pending = rows.filter((p) => p.status === "pending");
  const reviewed = rows.filter((p) => p.status !== "pending");

  return (
    <div className="mt-2 space-y-4">
      <section className="rounded-lg border border-border bg-card p-4 text-sm">
        <h2 className="font-semibold">Wanafunzi Bora</h2>
        <p className="mt-1 text-muted-foreground">
          Ukiwa umeingia kama admin, orodha ya Wanafunzi Bora inafunguka bila malipo kwenye kifaa
          hiki.
        </p>
        <Button asChild className="mt-3">
          <Link to="/students">Fungua Wanafunzi Bora</Link>
        </Button>
      </section>

      <section className="rounded-lg border border-border bg-card p-4 text-sm">
        <h2 className="font-semibold">Malipo yanayosubiri ({pending.length})</h2>
        <p className="mt-1 text-muted-foreground">
          Linganisha kumbukumbu na SMS ya muamala uliyopokea kabla ya kuthibitisha.
        </p>
        {payments.isPending ? (
          <p className="mt-3 text-muted-foreground">Inapakia…</p>
        ) : payments.isError ? (
          <p role="alert" className="mt-3 text-destructive">
            Malipo hayakupatikana. Onyesha upya ukurasa.
          </p>
        ) : pending.length === 0 ? (
          <p className="mt-3 text-muted-foreground">Hakuna malipo yanayosubiri.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {pending.map((p) => (
              <li key={p.id} className="rounded-md border border-border p-3">
                <PaymentLine payment={p} />
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={review.isPending}
                    onClick={() => review.mutate({ id: p.id, approve: true })}
                  >
                    <Check aria-hidden />
                    Thibitisha
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={review.isPending}
                    onClick={() => review.mutate({ id: p.id, approve: false })}
                  >
                    <X aria-hidden />
                    Kataa
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {reviewed.length > 0 && (
        <section className="rounded-lg border border-border bg-card p-4 text-sm">
          <h2 className="font-semibold">Yaliyokaguliwa</h2>
          <ul className="mt-3 divide-y divide-border">
            {reviewed.map((p) => (
              <li key={p.id} className="py-2">
                <PaymentLine payment={p} />
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {STATUS_LABEL[p.status] ?? p.status}
                  {p.expires_at ? ` · inaisha ${when(p.expires_at)}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-lg border border-border bg-card p-4 text-sm">
        <h2 className="font-semibold">USSD Push / STK Push</h2>
        <p className="mt-1 text-muted-foreground">
          {push.data?.configured
            ? "Ufunguo wa mtoa huduma umehifadhiwa."
            : "Bado haijaunganishwa. Kwa sasa malipo yanathibitishwa na wewe hapa. Ukipata API key ya mtoa huduma (mfano AzamPay, ClickPesa au Selcom), niambie kwenye chat nikuunganishie."}
        </p>
      </section>
    </div>
  );
}

function PaymentLine({
  payment: p,
}: {
  payment: { phone: string; network: string; reference: string; plan: string; amount: number; created_at: string };
}) {
  return (
    <div className="min-w-0">
      <p className="font-mono font-semibold break-all">{p.reference}</p>
      <p className="text-muted-foreground">
        {p.phone} · {p.network} · {formatTsh(p.amount)} ({isPlanId(p.plan) ? PLANS[p.plan].label : p.plan})
      </p>
      <p className="text-xs text-muted-foreground">{when(p.created_at)}</p>
    </div>
  );
}

function FeedbackPanel() {
  const load = useServerFn(getFeedback);
  const feedback = useQuery({ queryKey: ["admin", "feedback"], queryFn: () => load() });
  return (
    <section className="mt-2 rounded-lg border border-border bg-card p-4 text-sm">
      <h2 className="font-semibold">Maoni ya watumiaji</h2>
      {feedback.isPending ? (
        <p className="mt-3 text-muted-foreground">Inapakia…</p>
      ) : feedback.isError ? (
        <p role="alert" className="mt-3 text-destructive">
          Maoni hayakupatikana. Onyesha upya ukurasa.
        </p>
      ) : feedback.data.length === 0 ? (
        <p className="mt-3 text-muted-foreground">Hakuna maoni bado.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {feedback.data.map((f) => (
            <li key={f.id} className="py-3">
              <p className="whitespace-pre-wrap break-words">{f.message}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {f.name || "Bila jina"}
                {f.phone ? ` · ${f.phone}` : ""} · {when(f.created_at)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
