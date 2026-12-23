import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, description, children, className = "", actions }: { title?: string; description?: string; children: ReactNode; className?: string; actions?: ReactNode }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <div>
            {title && <h2 className="text-sm font-semibold text-slate-900">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, tone = "default" }: { label: string; value: ReactNode; hint?: string; tone?: "default" | "good" | "warn" | "bad" | "accent" }) {
  const tones = {
    default: "text-slate-900",
    good: "text-emerald-600",
    warn: "text-amber-600",
    bad: "text-red-600",
    accent: "text-indigo-600",
  };
  return (
    <div className="card px-4 py-3.5">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tones[tone]}`}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-400">{hint}</div>}
    </div>
  );
}

const BADGE: Record<string, string> = {
  // jobs
  NEW: "bg-slate-100 text-slate-700",
  MATCHED: "bg-violet-50 text-violet-700 ring-violet-200",
  QUEUED: "bg-sky-50 text-sky-700 ring-sky-200",
  NO_EMAIL: "bg-amber-50 text-amber-700 ring-amber-200",
  SKIPPED: "bg-slate-100 text-slate-500",
  APPLIED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  // applications
  SENT: "bg-sky-50 text-sky-700 ring-sky-200",
  FAILED: "bg-red-50 text-red-700 ring-red-200",
  BOUNCED: "bg-orange-50 text-orange-700 ring-orange-200",
  REPLIED: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  NEED_INFO: "bg-amber-50 text-amber-700 ring-amber-200",
  INTERVIEW: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REJECTED: "bg-slate-100 text-slate-600",
};

export const STATUS_LABEL: Record<string, string> = {
  MATCHED: "Review",
  QUEUED: "Queued",
  NO_EMAIL: "No email",
  SKIPPED: "Skipped",
  APPLIED: "Applied",
  FAILED: "Failed",
  SENT: "Sent",
  BOUNCED: "Bounced",
  REPLIED: "Replied",
  NEED_INFO: "Need info",
  INTERVIEW: "Interview",
  REJECTED: "Rejected",
  NEW: "New",
};

export function Badge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ring-transparent ${BADGE[status] ?? "bg-slate-100 text-slate-700"}`}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function ScorePill({ score }: { score: number | null }) {
  if (score === null || score === undefined) return <span className="text-xs text-slate-400">–</span>;
  const c = score >= 85 ? "bg-emerald-500" : score >= 70 ? "bg-sky-500" : score >= 50 ? "bg-amber-500" : "bg-slate-400";
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium tabular-nums text-slate-700">
      <span className="h-1.5 w-8 overflow-hidden rounded-full bg-slate-200">
        <span className={`block h-full ${c}`} style={{ width: `${score}%` }} />
      </span>
      {score}
    </span>
  );
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] leading-snug text-slate-400">{hint}</span>}
    </label>
  );
}

export function Toggle({ name, defaultChecked, label, hint }: { name: string; defaultChecked?: boolean; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-indigo-600" />
      <span>
        <span className="block text-sm text-slate-800">{label}</span>
        {hint && <span className="block text-[11px] text-slate-400">{hint}</span>}
      </span>
    </label>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-4 py-10 text-center text-sm text-slate-400">{children}</div>;
}

export function Spinner({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-10 text-sm text-slate-400">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-500" />
      {label}
    </div>
  );
}

export function timeAgo(d: Date | string | null | undefined): string {
  if (!d) return "–";
  const ms = Date.now() - new Date(d).getTime();
  const m = Math.round(ms / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  return `${days} d ago`;
}

export function fmtDate(d: Date | string | null | undefined, tz = "Asia/Kolkata"): string {
  if (!d) return "–";
  return new Date(d).toLocaleString("en-IN", { timeZone: tz, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
