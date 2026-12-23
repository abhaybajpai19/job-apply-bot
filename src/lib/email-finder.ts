import "server-only";
import { domainOf } from "./util";

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;

// Never send to these
const BAD_LOCAL = /^(no-?reply|do-?not-?reply|donotreply|noreply|support|help|info@example|abuse|privacy|legal|billing|sales|marketing|press|media|webmaster|admin|postmaster|mailer-daemon)$/i;
const BAD_DOMAINS = /(example\.(com|org)|sentry\.io|linkedin\.com|indeed\.com|naukri\.com|glassdoor|remotive\.com|remoteok\.com|adzuna|google\.com|wixpress\.com|email\.com|domain\.com|yourcompany)/i;
const GOOD_LOCAL = /^(hr|careers?|jobs?|talent|recruit(ment|ing|er)?|hiring|people|apply|resume|cv|hrd|hr\.\w+|\w+\.hr)$/i;

/** Extract application emails from the job description. Best (hr@ / careers@) first. */
export function extractEmails(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(EMAIL_RE)) {
    const e = m[0].toLowerCase().replace(/[.,;:]+$/, "");
    const [local, domain] = e.split("@");
    if (!domain || BAD_DOMAINS.test(domain) || BAD_LOCAL.test(local)) continue;
    if (/\.(png|jpg|jpeg|gif|svg|webp)$/.test(e)) continue;
    found.add(e);
  }
  return [...found].sort((a, b) => Number(GOOD_LOCAL.test(b.split("@")[0])) - Number(GOOD_LOCAL.test(a.split("@")[0])));
}

/** Hunter.io domain search (free tier ~25 searches/month). */
export async function hunterFind(opts: {
  apiKey: string;
  domain?: string | null;
  company: string;
}): Promise<{ email: string; name: string | null } | null> {
  const params = new URLSearchParams({ api_key: opts.apiKey, limit: "10" });
  if (opts.domain) params.set("domain", opts.domain);
  else params.set("company", opts.company);
  const res = await fetch(`https://api.hunter.io/v2/domain-search?${params}`);
  if (!res.ok) return null;
  const json = (await res.json()) as {
    data?: { emails?: { value: string; type: string; department?: string | null; first_name?: string | null; confidence?: number }[] };
  };
  const emails = json.data?.emails ?? [];
  if (emails.length === 0) return null;

  const score = (e: (typeof emails)[number]) =>
    (e.department === "hr" ? 100 : 0) +
    (GOOD_LOCAL.test(e.value.split("@")[0]) ? 80 : 0) +
    (e.type === "generic" ? 10 : 0) +
    (e.confidence ?? 0) / 10;
  const best = [...emails].sort((a, b) => score(b) - score(a))[0];
  // No HR / generic hiring address found: don't email a random employee
  if (best.department !== "hr" && !GOOD_LOCAL.test(best.value.split("@")[0])) return null;
  return { email: best.value.toLowerCase(), name: best.department === "hr" ? best.first_name ?? null : null };
}

export function isFreeMailDomain(email: string): boolean {
  const d = domainOf(email) ?? "";
  return /^(gmail|yahoo|outlook|hotmail|live|icloud|rediffmail|protonmail|proton|zoho|aol)\./.test(d);
}
