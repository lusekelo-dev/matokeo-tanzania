import { useSession } from "@tanstack/react-start/server";
import { createHash, randomBytes } from "node:crypto";

export type AdminSession = { passwordHash?: string };

const FALLBACK_SESSION_SECRET = randomBytes(32).toString("hex");

// Built per call: env is injected per request. SameSite=None so the preview iframe keeps the cookie.
export function sessionConfig() {
  return {
    password: process.env["SESSION_SECRET"] || FALLBACK_SESSION_SECRET,
    name: "results-admin",
    maxAge: 60 * 60 * 12,
    cookie: { httpOnly: true, secure: true, sameSite: "none" as const, path: "/" },
  };
}

export function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest();
}

// Null keeps the panel locked: the password is missing or too short to resist guessing.
export function adminPasswordHash() {
  const password = process.env["ADMIN_PASSWORD"];
  return password && password.length >= 12 ? sha256(password) : null;
}

/** True only while this browser holds the admin session cookie for the current password. */
export async function isUnlocked() {
  const expected = adminPasswordHash();
  if (!expected) return false;
  const session = await useSession<AdminSession>(sessionConfig());
  return session.data.passwordHash === expected.toString("hex");
}
