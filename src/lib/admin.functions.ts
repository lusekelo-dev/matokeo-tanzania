import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseHeader, useSession } from "@tanstack/react-start/server";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { listFeedback, listPayments, reviewPayment } from "./access.server";
import { adminPasswordHash, isUnlocked, sessionConfig, sha256, type AdminSession } from "./admin-session.server";
import { clearAdminAttempt, importSchema, importSchools, takeAdminAttempt } from "./results.server";

export const getAdminStatus = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "no-store");
  return { unlocked: await isUnlocked() };
});

export const unlockAdmin = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ password: z.string().max(200) }).parse(d))
  .handler(async ({ data }) => {
    const expected = adminPasswordHash();
    if (!expected) {
      return { ok: false as const, message: "Nenosiri la admin halijawekwa au ni fupi kuliko herufi 12." };
    }
    const address = getRequestHeader("cf-connecting-ip") ?? "none";
    if (!(await takeAdminAttempt(address))) {
      return { ok: false as const, message: "Umejaribu mara nyingi. Jaribu tena baada ya dakika 15." };
    }
    if (!timingSafeEqual(sha256(data.password), expected)) {
      return { ok: false as const, message: "Nenosiri si sahihi." };
    }
    await clearAdminAttempt(address);
    const session = await useSession<AdminSession>(sessionConfig());
    await session.update({ passwordHash: expected.toString("hex") });
    return { ok: true as const };
  });

export const lockAdmin = createServerFn({ method: "POST" }).handler(async () => {
  const session = await useSession<AdminSession>(sessionConfig());
  await session.clear();
  return { ok: true as const };
});

export const uploadResults = createServerFn({ method: "POST" })
  .inputValidator((d) => importSchema.parse(d))
  .handler(async ({ data }) => {
    if (!(await isUnlocked())) {
      return { ok: false as const, message: "Admin imefungwa. Weka nenosiri tena." };
    }
    return importSchools(data);
  });

const LOCKED = "Admin imefungwa. Weka nenosiri tena.";

export const getPayments = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "no-store");
  if (!(await isUnlocked())) throw new Error(LOCKED);
  return listPayments();
});

export const decidePayment = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id: z.string().uuid(), approve: z.boolean() }).parse(d))
  .handler(async ({ data }) => {
    if (!(await isUnlocked())) return { ok: false as const, message: LOCKED };
    return reviewPayment(data.id, data.approve);
  });

export const getFeedback = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "no-store");
  if (!(await isUnlocked())) throw new Error(LOCKED);
  return listFeedback();
});

/** Whether the automatic payment prompt (USSD / STK push) has its provider key saved. */
export const getPushStatus = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "no-store");
  if (!(await isUnlocked())) throw new Error(LOCKED);
  return { configured: Boolean(process.env["PAYMENT_PUSH_API_KEY"]) };
});
