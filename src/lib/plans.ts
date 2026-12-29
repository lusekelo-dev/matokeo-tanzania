// Wanafunzi Bora access: packages, the number people pay to, and how long an approved payment lasts.

export const PAY_NUMBER = "0725084145";
export const PAY_NETWORK = "VODACOM (M-Pesa)";
export const PAY_NAME = "LUSEKELO TENGENE LWANGWA";
export const WHATSAPP_URL = "https://wa.me/255725084145";

export const NETWORKS = ["M-Pesa", "Tigo Pesa (Mixx)", "Airtel Money", "Halopesa"] as const;

/** How many students everyone sees without paying. */
export const FREE_ROWS = 3;

/** An access code can move to another device this many times. */
export const MAX_DEVICE_SWITCHES = 2;

export const PLANS = {
  quick: { amount: 500, minutes: 30, pageLimit: 15, code: false, name: "Kifurushi cha Haraka", label: "Dakika 30" },
  day: { amount: 1500, minutes: 24 * 60, pageLimit: 100, code: true, name: "Kifurushi cha Siku", label: "Masaa 24" },
  week: { amount: 3500, minutes: 7 * 24 * 60, pageLimit: null, code: true, name: "Kifurushi cha Wiki / Walimu", label: "Siku 7" },
} as const;
export type PlanId = keyof typeof PLANS;
export const PLAN_IDS = ["quick", "day", "week"] as const satisfies readonly PlanId[];
export const POPULAR_PLAN: PlanId = "day";

export function isPlanId(value: string): value is PlanId {
  return value === "quick" || value === "day" || value === "week";
}

/** Access runs from the moment the payment is approved. */
export function accessExpiry(plan: PlanId, approvedAt: Date): Date {
  return new Date(approvedAt.getTime() + PLANS[plan].minutes * 60 * 1000);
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

/** "mtz k7p2qx" and "MTZ-K7P2QX" both become "MTZ-K7P2QX"; null when it is not an access code. */
export function normalizeCode(raw: string): string | null {
  const value = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^MTZ[A-Z0-9]{6}$/.test(value) ? `MTZ-${value.slice(3)}` : null;
}

export function formatTsh(amount: number): string {
  return `TSh ${amount.toLocaleString("en-US")}`;
}
