import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { sendFeedback } from "@/lib/access.functions";
import { PAY_NUMBER, WHATSAPP_URL } from "@/lib/plans";

const TITLE = "Toa Maoni | Matokeo Tanzania";
const DESCRIPTION = "Tuandikie maoni, ushauri au tatizo ulilokutana nalo kwenye Matokeo Tanzania.";

export const Route = createFileRoute("/maoni")({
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
  component: FeedbackPage,
});

function FeedbackPage() {
  const send = useServerFn(sendFeedback);
  const [sent, setSent] = useState(false);
  const mutation = useMutation({
    mutationFn: (input: { name: string; phone: string; message: string; trap: string }) =>
      send({ data: input }),
    onSuccess: (result) => {
      if (result.ok) setSent(true);
    },
  });
  const failed = mutation.isError || mutation.data?.ok === false;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    mutation.mutate({
      name: String(form.get("name") ?? ""),
      phone: String(form.get("phone") ?? ""),
      message: String(form.get("message") ?? ""),
      trap: String(form.get("website") ?? ""),
    });
  }

  return (
    <div className="mx-auto max-w-2xl px-3 py-5 sm:px-4 sm:py-8">
      <h1 className="text-2xl font-bold tracking-tight text-primary-deep">Toa Maoni</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Tuandikie maoni, ushauri au tatizo ulilokutana nalo. Msaada / WhatsApp:{" "}
        <a href={WHATSAPP_URL} className="font-semibold text-primary underline underline-offset-2">
          {PAY_NUMBER}
        </a>
      </p>

      {sent ? (
        <p role="status" className="mt-4 rounded-lg border border-border bg-card p-4 font-medium">
          Asante! Maoni yako yamepokelewa.
        </p>
      ) : (
        <form onSubmit={onSubmit} className="mt-4 space-y-3 rounded-lg border border-border bg-card p-4">
          <div className="space-y-1.5">
            <Label htmlFor="fb-name">Jina (si lazima)</Label>
            <Input id="fb-name" name="name" maxLength={100} autoComplete="name" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fb-phone">Namba ya simu (si lazima)</Label>
            <Input id="fb-phone" name="phone" type="tel" maxLength={30} autoComplete="tel" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fb-message">Maoni yako</Label>
            <Textarea id="fb-message" name="message" required minLength={3} maxLength={2000} rows={5} />
          </div>
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
          {failed && (
            <p role="alert" className="text-sm text-destructive">
              Maoni hayakutumwa. Jaribu tena.
            </p>
          )}
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? "Inatuma…" : "Tuma maoni"}
          </Button>
        </form>
      )}
    </div>
  );
}
