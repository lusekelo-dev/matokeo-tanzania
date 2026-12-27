// Wanafunzi Bora access: prices, the number people pay to, and how long an approved payment lasts.

export const PAY_NUMBER = "0725084145";
export const WHATSAPP_URL = "https://wa.me/255725084145";

export const NETWORKS = ["M-Pesa", "Tigo Pesa (Mixx)", "Airtel Money", "Halopesa"] as const;

export const PLANS = {
  day: { amount: 500, hours: 24, label: "Saa 24" },
  week: { amount: 1500, hours: 24 * 7, label: "Wiki nzima" },
} as const;
export type PlanId = keyof typeof PLANS;

export function isPlanId(value: string): value is PlanId {
  return value === "day" || value === "week";
}

/** Access runs from the moment the payment is approved. */
export function accessExpiry(plan: PlanId, approvedAt: Date): Date {
  return new Date(approvedAt.getTime() + PLANS[plan].hours * 60 * 60 * 1000);
}

/** "0725 084 145", "+255725084145" and "255725084145" all become "0725084145"; null when not a Tanzanian mobile number. */
export function normalizePhone(raw: string): string | null {
  let digits = raw.replace(/[^\d]/g, "");
  if (digits.startsWith("255") && digits.length === 12) digits = `0${digits.slice(3)}`;
  return /^0[67]\d{8}$/.test(digits) ? digits : null;
}

/** Transaction references are 6 to 20 letters and digits; null otherwise. */
export function normalizeReference(raw: string): string | null {
  const value = raw.toUpperCase().replace(/[\s.-]/g, "");
  return /^[A-Z0-9]{6,20}$/.test(value) ? value : null;
}

export function formatTsh(amount: number): string {
  return `TSh ${amount.toLocaleString("en-US")}`;
}
