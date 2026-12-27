import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";

import { accessStatus, type Access, fetchTopStudents, recordPayment, saveFeedback } from "./access.server";
import { isUnlocked } from "./admin-session.server";
import { NETWORKS, normalizePhone, normalizeReference } from "./plans";

const credentials = { phone: z.string().max(30), reference: z.string().max(40) };

export const submitPayment = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ ...credentials, network: z.enum(NETWORKS), plan: z.enum(["day", "week"]) }).parse(d),
  )
  .handler(async ({ data }) => {
    const phone = normalizePhone(data.phone);
    const reference = normalizeReference(data.reference);
    if (!phone) return { ok: false as const, message: "Namba ya simu si sahihi. Mfano: 0712345678." };
    if (!reference) {
      return { ok: false as const, message: "Kumbukumbu ya muamala si sahihi. Angalia SMS ya malipo." };
    }
    const result = await recordPayment({ phone, reference, network: data.network, plan: data.plan });
    return result.ok ? { ...result, phone, reference } : result;
  });

/** Wanafunzi Bora: the list is returned only to the unlocked admin, or while this phone and reference hold an approved, unexpired payment. */
export const getTopStudents = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        ...credentials,
        gender: z.string().max(10),
        region: z.string().max(100),
        school: z.string().max(12),
        page: z.number().int().min(1).max(100000),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    // The unlocked admin sees the list without paying.
    if (await isUnlocked()) {
      const access: Access = { state: "active", expiresAt: null };
      return { access, admin: true, list: await fetchTopStudents(data) };
    }
    const access = await accessStatus(normalizePhone(data.phone), normalizeReference(data.reference));
    if (access.state !== "active") return { access, admin: false, list: null };
    return { access, admin: false, list: await fetchTopStudents(data) };
  });

export const sendFeedback = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        name: z.string().trim().max(100),
        phone: z.string().trim().max(30),
        message: z.string().trim().min(3).max(2000),
        trap: z.string().max(200),
      })
      .parse(d),
  )
  .handler(async ({ data }) => saveFeedback(data));
