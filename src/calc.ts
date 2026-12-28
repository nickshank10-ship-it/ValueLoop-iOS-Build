import type { Comp, CompBasis, CompKind, Item, LedgerEntry } from "./types";

export const money = (n: number | null | undefined): string =>
  n === null || n === undefined || Number.isNaN(n)
    ? "—"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: Number.isInteger(n) ? 0 : 2,
      }).format(n);

export const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Parse decimal currency only. Reject malformed grouping, exponent and hex literals. */
export function parseAmount(raw: string, allowNegative = false): number | null {
  const trimmed = raw.trim();
  const match = /^(-?)\s*\$?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?|\.\d{1,2})$/.exec(trimmed);
  if (!match || (!allowNegative && match[1] === "-")) return null;
  const n = Number(match[1] + match[2].replace(/,/g, ""));
  return Number.isFinite(n) && Number.isSafeInteger(Math.round(n * 100)) ? round2(n) : null;
}

export interface CompRange {
  count: number;
  low: number | null;
  high: number | null;
  median: number | null;
}

/** Range of the comparables the user entered. Never estimated or filled in. */
export function compRange(comps: Comp[], kind: CompKind, basis: CompBasis = "asking"): CompRange {
  const prices = comps
    .filter((c) => c.kind === kind && (c.basis ?? "asking") === basis && Number.isFinite(c.price) && c.price >= 0)
    .map((c) => c.price)
    .sort((a, b) => a - b);
  const count = prices.length;
  if (count === 0) return { count, low: null, high: null, median: null };
  const mid = Math.floor(count / 2);
  const median =
    count % 2 === 1 ? (prices[mid] ?? 0) : round2(((prices[mid - 1] ?? 0) + (prices[mid] ?? 0)) / 2);
  return { count, low: prices[0] ?? null, high: prices[count - 1] ?? null, median };
}

export type EvidenceLevel = "none" | "thin" | "moderate" | "stronger";

/** How much the user's own evidence supports a comparison. 3+ comps are needed to compare. */
export function evidenceLevel(count: number): EvidenceLevel {
  if (count === 0) return "none";
  if (count < 3) return "thin";
  if (count < 5) return "moderate";
  return "stronger";
}

export const MIN_COMPS_TO_COMPARE = 3;

export interface BuyResult {
  totalCost: number | null;
  range: CompRange;
  level: EvidenceLevel;
  /** median - total cost; positive means the total cost is below the median. Null without enough evidence. */
  differenceFromMedian: number | null;
}

export function buyComparison(
  asking: number | null,
  shipping: number | null,
  fees: number | null,
  comps: Comp[],
  kind: CompKind,
  basis: CompBasis = "asking",
): BuyResult {
  const range = compRange(comps, kind, basis);
  const level = evidenceLevel(range.count);
  const totalCost = asking === null ? null : round2(asking + (shipping ?? 0) + (fees ?? 0));
  const differenceFromMedian =
    totalCost !== null && range.median !== null && range.count >= MIN_COMPS_TO_COMPARE
      ? round2(range.median - totalCost)
      : null;
  return { totalCost, range, level, differenceFromMedian };
}

export interface SellResult {
  fee: number | null;
  net: number | null;
  /** net proceeds minus what the user paid; null when no paid price is recorded. */
  profit: number | null;
}

/** Apply cent rounding to fees without floating-point error at half-cent ties. */
export function marketplaceFee(askingPrice: number, feePercent: number): number {
  const askingCents = Math.round(askingPrice * 100);
  const feeBasisPoints = Math.round(feePercent * 100);
  if (askingPrice >= 0 && feePercent >= 0 &&
      Number.isSafeInteger(askingCents) && Number.isSafeInteger(feeBasisPoints) &&
      askingCents / 100 === askingPrice && feeBasisPoints / 100 === feePercent) {
    const numerator = BigInt(askingCents) * BigInt(feeBasisPoints);
    const feeCents = (numerator + BigInt(5000)) / BigInt(10000);
    return Number(feeCents) / 100;
  }
  return round2(askingPrice * feePercent / 100);
}

export function sellNet(
  listPrice: number | null,
  feePct: number | null,
  shipping: number | null,
  other: number | null,
  paid: number | null,
): SellResult {
  if (listPrice === null) return { fee: null, net: null, profit: null };
  const fee = marketplaceFee(listPrice, feePct ?? 0);
  const net = round2(listPrice - fee - (shipping ?? 0) - (other ?? 0));
  return { fee, net, profit: paid === null ? null : round2(net - paid) };
}

export interface EvidenceCheck {
  key: string;
  label: string;
  done: boolean;
}

export function evidenceChecks(item: Item): EvidenceCheck[] {
  return [
    { key: "photo", label: "Item photo", done: item.photo !== "" },
    { key: "identity", label: "Make and model", done: item.make.trim() !== "" && item.model.trim() !== "" },
    { key: "price", label: "Price paid", done: item.paidPrice !== null },
    { key: "date", label: "Purchase date", done: item.purchaseDate !== "" },
    { key: "receipt", label: "Receipt", done: item.evidence.some((e) => e.kind === "receipt") },
    { key: "serial", label: "Serial number", done: item.serial.trim() !== "" },
  ];
}

export function evidencePercent(item: Item): number {
  const checks = evidenceChecks(item);
  return Math.round((checks.filter((c) => c.done).length / checks.length) * 100);
}

export function daysUntil(dateIso: string, today: string): number {
  const a = Date.parse(`${dateIso}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  return Math.round((a - b) / 86_400_000);
}

export interface Deadline {
  id: string;
  itemId: string;
  title: string;
  kind: "return" | "warranty";
  date: string;
  days: number;
}

/** Return windows that are still actionable and warranties ending within the window. */
export function upcomingDeadlines(items: Item[], today: string, withinDays = 60): Deadline[] {
  const out: Deadline[] = [];
  for (const item of items) {
    if (item.archived) continue;
    if (item.returnBy !== "" && (item.returnStatus === "open" || item.returnStatus === "requested")) {
      const days = daysUntil(item.returnBy, today);
      if (days >= 0 && days <= withinDays)
        out.push({ id: `return-${item.id}`, itemId: item.id, title: item.title, kind: "return", date: item.returnBy, days });
    }
    if (item.warrantyUntil !== "") {
      const days = daysUntil(item.warrantyUntil, today);
      if (days >= 0 && days <= withinDays)
        out.push({ id: `warranty-${item.id}`, itemId: item.id, title: item.title, kind: "warranty", date: item.warrantyUntil, days });
    }
  }
  return out.sort((a, b) => a.days - b.days);
}

export interface LedgerTotals {
  confirmed: { saving: number; refund: number; resale: number; total: number };
  opportunity: { saving: number; refund: number; resale: number; total: number };
}

/** Confirmed amounts and opportunities are never added together. */
export function ledgerTotals(entries: LedgerEntry[]): LedgerTotals {
  const t: LedgerTotals = {
    confirmed: { saving: 0, refund: 0, resale: 0, total: 0 },
    opportunity: { saving: 0, refund: 0, resale: 0, total: 0 },
  };
  for (const e of entries) {
    const bucket = t[e.status];
    bucket[e.kind] = round2(bucket[e.kind] + e.amount);
    bucket.total = round2(bucket.total + e.amount);
  }
  return t;
}

export function capturesThisMonth(log: string[], now: Date): number {
  const key = now.toISOString().slice(0, 7);
  return log.filter((d) => d.slice(0, 7) === key).length;
}

/** Free plan: photo captures are limited each month; manual entry is always allowed. */
export function canCapturePhoto(log: string[], now: Date, limit: number, enforce: boolean): boolean {
  return !enforce || capturesThisMonth(log, now) < limit;
}

export function searchQuery(item: Pick<Item, "title" | "make" | "model">): string {
  const mm = `${item.make} ${item.model}`.trim();
  return (mm !== "" ? mm : item.title).trim();
}

export function searchLinks(query: string): { label: string; url: string }[] {
  const q = encodeURIComponent(query);
  return [
    { label: "eBay sold listings", url: `https://www.ebay.com/sch/i.html?_nkw=${q}&LH_Sold=1&LH_Complete=1` },
    { label: "eBay active listings", url: `https://www.ebay.com/sch/i.html?_nkw=${q}` },
    { label: "Google Shopping", url: `https://www.google.com/search?tbm=shop&q=${q}` },
    { label: "Facebook Marketplace", url: `https://www.facebook.com/marketplace/search/?query=${q}` },
  ];
}

const conditionWords: Record<Item["condition"], string> = {
  new: "New",
  "like-new": "Like new",
  good: "Good condition",
  fair: "Fair condition",
  parts: "For parts or repair",
};

/** Plain template built only from what the user recorded. */
export function listingDraft(item: Item): { title: string; body: string } {
  const name = [item.make, item.model].filter((s) => s.trim() !== "").join(" ");
  const title = [name !== "" ? name : item.title, conditionWords[item.condition]].filter(Boolean).join(" – ");
  const lines = [
    name !== "" && item.title !== name ? item.title : "",
    `Condition: ${conditionWords[item.condition]}.`,
    item.purchaseDate !== "" ? `Purchased ${item.purchaseDate}.` : "",
    item.evidence.some((e) => e.kind === "receipt") ? "Original receipt available." : "",
    item.notes.trim(),
    item.listPrice !== null ? `Asking ${money(item.listPrice)}.` : "",
  ].filter((l) => l !== "");
  return { title, body: lines.join("\n") };
}

export const csvCell = (v: string | number | null): string => {
  const raw = v === null ? "" : String(v);
  const s = typeof v === "string" && /^(?:[\t\r\n]|[\s]*[=+@-])/.test(raw) ? "\x27" + raw : raw;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function itemsToCsv(items: Item[]): string {
  const head = [
    "Title", "Make", "Model", "Category", "Room", "Store", "Condition", "Serial", "Price paid",
    "Purchase date", "Return by", "Return status", "Warranty until",
    ...["Used asking", "Used reported sold", "New asking", "New reported sold"].flatMap(prefix => [prefix+" count", prefix+" low", prefix+" high", prefix+" median"]),
    "Receipts on file", "Evidence complete %",
    "Archived", "Notes",
  ];
  const rows = items.map((i) => {
    const ranges = (["used", "new"] as const).flatMap(kind => (["asking", "sold"] as const).flatMap(basis => {
      const r = compRange(i.comps, kind, basis);
      return [r.count, r.low, r.high, r.median];
    }));
    return [
      i.title, i.make, i.model, i.category, i.room, i.store, i.condition, i.serial, i.paidPrice,
      i.purchaseDate, i.returnBy, i.returnStatus, i.warrantyUntil, ...ranges, i.evidence.filter((e) => e.kind === "receipt").length,
      evidencePercent(i), i.archived ? "yes" : "no", i.notes,
    ].map(csvCell).join(",");
  });
  return [head.join(","), ...rows].join("\n");
}

export function ledgerToCsv(entries: LedgerEntry[]): string {
  const rows = entries.map((e) =>
    [e.date, e.title, e.kind, e.status, e.amount, e.note].map(csvCell).join(","),
  );
  return ["Date,Item,Type,Status,Amount,Note", ...rows].join("\n");
}

export const PROPOSED_PRICES = {
  plus: { monthly: 7.99, yearly: 59.99 },
  household: { monthly: 12.99, yearly: 99.99 },
} as const;

/** Scenario arithmetic for the admin preview. Inputs are made up by whoever is exploring it. */
export function scenarioMonthlyRevenue(users: number, plusPct: number, householdPct: number, yearlyPct: number): number {
  const blend = (p: { monthly: number; yearly: number }) =>
    p.monthly * (1 - yearlyPct / 100) + (p.yearly / 12) * (yearlyPct / 100);
  return round2(users * ((plusPct / 100) * blend(PROPOSED_PRICES.plus) + (householdPct / 100) * blend(PROPOSED_PRICES.household)));
}
