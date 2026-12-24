import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseHeader, useSession } from "@tanstack/react-start/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { clearAdminAttempt, importSchema, importSchools, takeAdminAttempt } from "./results.server";

type AdminSession = { passwordHash?: string };

// Built per call: env is injected per request. SameSite=None so the preview iframe keeps the cookie.
function sessionConfig() {
  return {
    password: process.env["SESSION_SECRET"]!,
    name: "results-admin",
    maxAge: 60 * 60 * 12,
    cookie: { httpOnly: true, secure: true, sameSite: "none" as const, path: "/" },
  };
}

function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest();
}

// Null keeps the panel locked: the password is missing or too short to resist guessing.
function adminPasswordHash() {
  const password = process.env["ADMIN_PASSWORD"];
  return password && password.length >= 12 ? sha256(password) : null;
}

async function isUnlocked() {
  const expected = adminPasswordHash();
  if (!expected) return false;
  const session = await useSession<AdminSession>(sessionConfig());
  return session.data.passwordHash === expected.toString("hex");
}

export const getAdminStatus = createServerFn({ method: "GET" }).handler(async () => {
  setResponseHeader("Cache-Control", "no-store");
  return { unlocked: await isUnlocked() };
});

export const unlockAdmin = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ password: z.string().max(200) }).parse(d))
  .handler(async ({ data }) => {
    const expected = adminPasswordHash();
    if (!expected) {
      return { ok: false as const, message: "The admin password is missing or shorter than 12 characters." };
    }
    const address = getRequestHeader("cf-connecting-ip") ?? "none";
    if (!(await takeAdminAttempt(address))) {
      return { ok: false as const, message: "Too many attempts. Try again in 15 minutes." };
    }
    if (!timingSafeEqual(sha256(data.password), expected)) {
      return { ok: false as const, message: "Incorrect password." };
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
      return { ok: false as const, message: "The admin panel is locked. Enter the password again." };
    }
    return importSchools(data);
  });
