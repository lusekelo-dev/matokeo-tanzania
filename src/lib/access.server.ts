import { notifyOwner } from "@lovable.dev/email-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { accessExpiry, isPlanId, PLANS, type PlanId } from "./plans";
import { PAGE_SIZE, type StudentRow } from "./results.server";
import {
  hasSupabaseAdminEnv,
  mockFindPaymentById,
  mockInsertFeedback,
  mockInsertPayment,
  mockListFeedback,
  mockListPayments,
  mockLookupPayment,
  mockTopStudents,
  mockUpdatePaymentDecision,
} from "./mock-db.server";

// ---- Wanafunzi Bora access ----

export type AccessState = "none" | "pending" | "rejected" | "expired" | "active";
export type Access = { state: AccessState; expiresAt: string | null };

/** What this phone number and transaction reference currently unlock. */
export async function accessStatus(phone: string | null, reference: string | null): Promise<Access> {
  if (!phone || !reference) return { state: "none", expiresAt: null };
  const data = hasSupabaseAdminEnv()
    ? await (async () => {
        const res = await supabaseAdmin
          .from("payments")
          .select("status, expires_at")
          .eq("reference", reference)
          .eq("phone", phone)
          .maybeSingle();
        if (res.error) {
          console.error("payment lookup failed", res.error);
          throw new Error("Hatukuweza kukagua malipo.");
        }
        return res.data;
      })()
    : mockLookupPayment(phone, reference);
  if (!data) return { state: "none", expiresAt: null };
  if (data.status === "pending") return { state: "pending", expiresAt: null };
  if (data.status !== "approved" || !data.expires_at) return { state: "rejected", expiresAt: null };
  const active = new Date(data.expires_at).getTime() > Date.now();
  return { state: active ? "active" : "expired", expiresAt: data.expires_at };
}

export async function recordPayment(input: {
  phone: string;
  reference: string;
  network: string;
  plan: PlanId;
}) {
  if (!hasSupabaseAdminEnv()) {
    const res = mockInsertPayment({
      phone: input.phone,
      reference: input.reference,
      network: input.network,
      plan: input.plan,
      amount: PLANS[input.plan].amount,
    });
    if (!res.duplicate) return { ok: true as const, access: { state: "pending", expiresAt: null } as Access };
    const access = await accessStatus(input.phone, input.reference);
    if (access.state === "none") {
      return {
        ok: false as const,
        message: "Kumbukumbu hii ya muamala imeshatumika na namba nyingine ya simu.",
      };
    }
    return { ok: true as const, access };
  }
  const { error } = await supabaseAdmin.from("payments").insert({
    phone: input.phone,
    reference: input.reference,
    network: input.network,
    plan: input.plan,
    amount: PLANS[input.plan].amount,
  });
  if (!error) return { ok: true as const, access: { state: "pending", expiresAt: null } as Access };
  if (error.code !== "23505") {
    console.error("payment insert failed", error);
    return { ok: false as const, message: "Hatukuweza kuhifadhi malipo. Jaribu tena." };
  }
  // The reference is already on file: the same phone gets its status back, anyone else is refused.
  const access = await accessStatus(input.phone, input.reference);
  if (access.state === "none") {
    return {
      ok: false as const,
      message: "Kumbukumbu hii ya muamala imeshatumika na namba nyingine ya simu.",
    };
  }
  return { ok: true as const, access };
}

export type RankedStudent = StudentRow & {
  pos: number;
  centreNumber: string;
  schoolName: string;
  region: string;
  subjectCount: number;
  aCount: number;
};

export type StudentFilters = { gender: string; region: string; school: string; page: number };

async function topStudents(f: StudentFilters, limit: number, offset: number) {
  const data = hasSupabaseAdminEnv()
    ? await (async () => {
        const res = await supabaseAdmin.rpc("top_students", {
          _gender: f.gender,
          _region: f.region,
          _centre: f.school.toUpperCase(),
          _limit: limit,
          _offset: offset,
        });
        if (res.error) {
          console.error("top_students failed", res.error);
          throw new Error("Orodha ya wanafunzi haikupatikana.");
        }
        return res.data;
      })()
    : mockTopStudents({
        gender: f.gender,
        region: f.region,
        centre: f.school.toUpperCase(),
        limit,
        offset,
      });
  const total = Number(data[0]?.total_count ?? 0);
  const rows: RankedStudent[] = data.map((r) => {
    const subjects: Record<string, string> = {};
    if (r.subjects && typeof r.subjects === "object" && !Array.isArray(r.subjects)) {
      for (const [k, v] of Object.entries(r.subjects)) subjects[k] = String(v ?? "");
    }
    return {
      pos: Number(r.pos),
      indexNumber: r.index_number,
      gender: r.gender,
      centreNumber: r.centre_number,
      schoolName: r.school_name,
      region: r.region,
      division: r.division,
      points: r.points,
      subjectCount: r.subject_count,
      aCount: r.a_count,
      subjects,
    };
  });
  return { rows, total };
}

export async function fetchTopStudents(filters: StudentFilters) {
  const page = Math.max(1, filters.page);
  let { rows, total } = await topStudents(filters, PAGE_SIZE, (page - 1) * PAGE_SIZE);
  // A page past the end returns no rows, and so no count: ask for the first row to learn it.
  if (rows.length === 0 && page > 1) total = (await topStudents(filters, 1, 0)).total;
  return { rows, total, page, pageSize: PAGE_SIZE };
}

// ---- Admin: payments ----

export async function listPayments() {
  if (!hasSupabaseAdminEnv()) return mockListPayments();
  const { data, error } = await supabaseAdmin
    .from("payments")
    .select("id, phone, network, reference, plan, amount, status, created_at, expires_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    console.error("payments read failed", error);
    throw new Error("Malipo hayakupatikana.");
  }
  return data;
}

export async function reviewPayment(id: string, approve: boolean) {
  if (!hasSupabaseAdminEnv()) {
    const row = mockFindPaymentById(id);
    if (!row) return { ok: false as const, message: "Malipo haya hayakupatikana." };
    if (row.status !== "pending") return { ok: false as const, message: "Malipo haya yameshakaguliwa." };
    const now = new Date();
    const plan: PlanId = isPlanId(row.plan) ? row.plan : "day";
    const ok = mockUpdatePaymentDecision(id, approve, approve ? accessExpiry(plan, now).toISOString() : null);
    return ok ? { ok: true as const } : { ok: false as const, message: "Hatukuweza kuhifadhi uamuzi. Jaribu tena." };
  }
  const { data: row, error: readError } = await supabaseAdmin
    .from("payments")
    .select("plan, status")
    .eq("id", id)
    .maybeSingle();
  if (readError || !row) return { ok: false as const, message: "Malipo haya hayakupatikana." };
  if (row.status !== "pending") return { ok: false as const, message: "Malipo haya yameshakaguliwa." };
  const now = new Date();
  const plan: PlanId = isPlanId(row.plan) ? row.plan : "day";
  const { error } = await supabaseAdmin
    .from("payments")
    .update({
      status: approve ? "approved" : "rejected",
      reviewed_at: now.toISOString(),
      expires_at: approve ? accessExpiry(plan, now).toISOString() : null,
    })
    .eq("id", id)
    .eq("status", "pending");
  if (error) {
    console.error("payment review failed", error);
    return { ok: false as const, message: "Hatukuweza kuhifadhi uamuzi. Jaribu tena." };
  }
  return { ok: true as const };
}

// ---- Feedback ----

export async function saveFeedback(input: { name: string; phone: string; message: string; trap: string }) {
  const id = crypto.randomUUID();
  if (!hasSupabaseAdminEnv()) {
    mockInsertFeedback({ id, name: input.name, phone: input.phone, message: input.message });
  } else {
    const { error } = await supabaseAdmin
      .from("feedback")
      .insert({ id, name: input.name, phone: input.phone, message: input.message });
    if (error) {
      console.error("feedback insert failed", error);
      return { ok: false as const };
    }
  }
  if (input.trap) return { ok: true as const }; // a bot: stored, not emailed
  const apiKey = process.env["LOVABLE_API_KEY"];
  if (!apiKey) {
    console.warn("[AI Studio] LOVABLE_API_KEY not set — skipping owner email notification.");
    return { ok: true as const };
  }
  const result = await notifyOwner(
    {
      subject: "Maoni mapya — Matokeo Tanzania",
      text: `Jina: ${input.name || "—"}\nSimu: ${input.phone || "—"}\n\n${input.message}`,
    },
    { apiKey, idempotencyKey: `feedback-${id}` },
  );
  console.log("owner notification", JSON.stringify(result));
  return { ok: true as const };
}

export async function listFeedback() {
  if (!hasSupabaseAdminEnv()) return mockListFeedback();
  const { data, error } = await supabaseAdmin
    .from("feedback")
    .select("id, name, phone, message, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    console.error("feedback read failed", error);
    throw new Error("Maoni hayakupatikana.");
  }
  return data;
}
