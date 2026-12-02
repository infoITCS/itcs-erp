import type { Renewal, RenewalStatus, RenewalType } from "./api.ts";

type Tone = "slate" | "brand" | "blue" | "emerald" | "amber" | "rose" | "violet";

export function statusLabel(value: string): string {
  return value
    .split("_")
    .map((part) => part[0] + part.slice(1).toLowerCase())
    .join(" ");
}

export function formatDate(value: string | null | undefined): string {
  return value ? String(value).slice(0, 10) : "-";
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "-";
  return new Date(value).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatMoney(amount: string, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
      minimumFractionDigits: 2,
    }).format(Number(amount));
  } catch {
    return `${currency} ${Number(amount).toFixed(2)}`;
  }
}

export function daysUntil(value: string | null | undefined): number | null {
  if (!value) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export function isExpiringSoon(renewal: Pick<Renewal, "expiryDate" | "status" | "deletedAt">): boolean {
  if (renewal.status !== "ACTIVE" || renewal.deletedAt) return false;
  const remaining = daysUntil(renewal.expiryDate);
  return remaining !== null && remaining >= 0 && remaining <= 30;
}

export function isExpiredActive(renewal: Pick<Renewal, "expiryDate" | "status" | "deletedAt">): boolean {
  if (renewal.status !== "ACTIVE" || renewal.deletedAt) return false;
  const remaining = daysUntil(renewal.expiryDate);
  return remaining !== null && remaining < 0;
}

export function expiryLabel(renewal: Pick<Renewal, "expiryDate" | "status" | "deletedAt">): string {
  if (renewal.deletedAt) return "Archived";
  const remaining = daysUntil(renewal.expiryDate);
  if (remaining === null) return "No expiry";
  if (renewal.status === "RENEWED") return "Renewed";
  if (renewal.status === "CANCELLED") return "Cancelled";
  if (remaining < 0) return `Expired ${Math.abs(remaining)}d ago`;
  if (remaining === 0) return "Expires today";
  if (remaining <= 30) return `${remaining}d to expiry`;
  return `${remaining}d left`;
}

const tones: Record<Tone, { badge: string; dot: string }> = {
  brand: { badge: "bg-brand-50 text-brand-800 ring-brand-200", dot: "bg-brand-600" },
  blue: { badge: "bg-sky-50 text-sky-800 ring-sky-200", dot: "bg-sky-500" },
  emerald: { badge: "bg-emerald-50 text-emerald-800 ring-emerald-200", dot: "bg-emerald-500" },
  amber: { badge: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500" },
  rose: { badge: "bg-rose-50 text-rose-800 ring-rose-200", dot: "bg-rose-500" },
  violet: { badge: "bg-violet-50 text-violet-800 ring-violet-200", dot: "bg-violet-500" },
  slate: { badge: "bg-slate-100 text-slate-700 ring-slate-200", dot: "bg-slate-400" },
};

export function renewalStatusTone(status: RenewalStatus): Tone {
  switch (status) {
    case "ACTIVE":
      return "emerald";
    case "RENEWED":
      return "brand";
    case "EXPIRED":
      return "rose";
    case "CANCELLED":
      return "slate";
    default:
      return "amber";
  }
}

export function renewalTypeTone(type: RenewalType): Tone {
  switch (type) {
    case "SUBSCRIPTION":
      return "brand";
    case "LICENSE":
      return "violet";
    case "CONTRACT":
      return "blue";
    case "MAINTENANCE":
      return "amber";
    case "SUPPORT":
      return "emerald";
    default:
      return "slate";
  }
}

export function RenewalStatusBadge({ status, deleted = false }: { status: RenewalStatus; deleted?: boolean }) {
  if (deleted) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-inset ring-slate-200">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" /> Deleted
      </span>
    );
  }
  const tone = tones[renewalStatusTone(status)];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${tone.badge}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} /> {statusLabel(status)}
    </span>
  );
}

export function RenewalTypeBadge({ type }: { type: RenewalType }) {
  const tone = tones[renewalTypeTone(type)];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${tone.badge}`}>
      {statusLabel(type)}
    </span>
  );
}
