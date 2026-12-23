/* Small helpers: time zones, text, list parsing. Safe on both client and server. */

/** Current weekday (0=Sun), hour and YYYY-MM-DD in a time zone. */
export function nowInTz(tz: string, d: Date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    hour: "numeric",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    day: days.indexOf(get("weekday")),
    hour: Number(get("hour")),
    date: `${get("year")}-${get("month")}-${get("day")}`,
  };
}

/** Today's 00:00 in a time zone (as a UTC Date). */
export function startOfTodayInTz(tz: string, d: Date = new Date()): Date {
  const { date } = nowInTz(tz, d);
  const offsetMin = tzOffsetMinutes(tz, d);
  const utcMidnight = new Date(`${date}T00:00:00Z`).getTime();
  return new Date(utcMidnight - offsetMin * 60_000);
}

function tzOffsetMinutes(tz: string, d: Date): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" })
    .formatToParts(d)
    .find((p) => p.type === "timeZoneName")?.value;
  const m = name?.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
  if (!m) return 0;
  const sign = m[1] === "-" ? -1 : 1;
  return sign * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

export function dateKey(d: Date, tz: string): string {
  return nowInTz(tz, d).date;
}

export function stripHtml(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** "a, b\nc" -> ["a","b","c"] */
export function splitList(s: string | null | undefined): string[] {
  return (s ?? "")
    .split(/[\n,]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim();
}

/** Word-boundary match so "php" doesn't match "phpunit" and "react" doesn't match "reactive". */
export function containsTerm(haystack: string, term: string): boolean {
  const t = term.trim().toLowerCase();
  if (!t) return false;
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${esc}($|[^a-z0-9])`, "i").test(haystack);
}

export function domainOf(emailOrUrl: string | null | undefined): string | null {
  if (!emailOrUrl) return null;
  const s = emailOrUrl.trim().toLowerCase();
  if (s.includes("@")) return s.split("@")[1] ?? null;
  try {
    return new URL(s.startsWith("http") ? s : `https://${s}`).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function randomBetween(min: number, max: number): number {
  return min + Math.random() * Math.max(0, max - min);
}

export function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Request time for server components (a helper to satisfy the lint purity rule). */
export function currentTime(): number {
  return Date.now();
}
