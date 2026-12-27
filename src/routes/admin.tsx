import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Download, FileUp, Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { getAdminStatus, lockAdmin, unlockAdmin, uploadResults } from "@/lib/admin.functions";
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
      <h1 className="text-2xl font-bold tracking-tight text-primary-deep">Admin: upload results</h1>
      {unlocked ? <UploadPanel /> : <UnlockForm />}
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
    <div className="mt-4 space-y-4">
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
