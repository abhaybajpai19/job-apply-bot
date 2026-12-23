/* eslint-disable @typescript-eslint/no-explicit-any -- external API JSON */
import "server-only";
import type { KeysConfig, SearchConfig } from "./config";
import { containsTerm, domainOf, errMsg, stripHtml } from "./util";

export type RawJob = {
  source: string;
  externalId: string;
  title: string;
  company: string;
  companyDomain: string | null;
  location: string | null;
  remote: boolean;
  description: string;
  url: string | null;
  postedAt: Date | null;
};

export type SourceResult = { source: string; jobs: RawJob[]; error?: string };

const UA = "Mozilla/5.0 (compatible; JobApplyBot/1.0)";

async function getJson(url: string, headers: Record<string, string> = {}) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...headers } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

function toDate(v: unknown): Date | null {
  if (!v) return null;
  const d = typeof v === "number" ? new Date(v * (v < 1e12 ? 1000 : 1)) : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

/* ---------------- JSearch (RapidAPI) - Google Jobs data: LinkedIn, Naukri, Indeed listings ---------------- */
async function jsearch(search: SearchConfig, keys: KeysConfig): Promise<RawJob[]> {
  if (!keys.jsearchKey) throw new Error("JSearch API key is not set");
  const datePosted = search.maxAgeDays <= 1 ? "today" : search.maxAgeDays <= 3 ? "3days" : search.maxAgeDays <= 7 ? "week" : "month";
  const queries: string[] = [];
  for (const kw of search.keywords) {
    for (const loc of search.locations.filter((l) => !/remote/i.test(l))) queries.push(`${kw} in ${loc}`);
    if (search.includeRemote) queries.push(`${kw} remote`);
  }
  const out: RawJob[] = [];
  // The free tier has few requests, so at most 6 queries per run
  for (const q of queries.slice(0, 6)) {
    const params = new URLSearchParams({ query: q, page: "1", num_pages: "1", country: search.country, date_posted: datePosted });
    if (/remote/i.test(q)) params.set("work_from_home", "true");
    const data = await getJson(`https://jsearch.p.rapidapi.com/search?${params}`, {
      "X-RapidAPI-Key": keys.jsearchKey,
      "X-RapidAPI-Host": "jsearch.p.rapidapi.com",
    });
    for (const j of (data?.data ?? []) as Record<string, unknown>[]) {
      out.push({
        source: "jsearch",
        externalId: String(j.job_id),
        title: String(j.job_title ?? ""),
        company: String(j.employer_name ?? ""),
        companyDomain: domainOf(j.employer_website as string | null),
        location: [j.job_city, j.job_state, j.job_country].filter(Boolean).join(", ") || null,
        remote: Boolean(j.job_is_remote),
        description: String(j.job_description ?? ""),
        url: (j.job_apply_link as string) ?? (j.job_google_link as string) ?? null,
        postedAt: toDate(j.job_posted_at_datetime_utc ?? j.job_posted_at_timestamp),
      });
    }
  }
  return out;
}

/* ---------------- Adzuna (free key: developer.adzuna.com) ---------------- */
async function adzuna(search: SearchConfig, keys: KeysConfig): Promise<RawJob[]> {
  if (!keys.adzunaAppId || !keys.adzunaAppKey) throw new Error("Adzuna app id/key is not set");
  const out: RawJob[] = [];
  const locs = search.locations.filter((l) => !/remote/i.test(l));
  const combos: { what: string; where?: string }[] = [];
  for (const kw of search.keywords) {
    if (locs.length === 0) combos.push({ what: kw });
    for (const loc of locs) combos.push({ what: kw, where: loc });
  }
  for (const c of combos.slice(0, 8)) {
    const params = new URLSearchParams({
      app_id: keys.adzunaAppId,
      app_key: keys.adzunaAppKey,
      what: c.what,
      results_per_page: "20",
      max_days_old: String(search.maxAgeDays),
      sort_by: "date",
    });
    if (c.where) params.set("where", c.where);
    const data = await getJson(`https://api.adzuna.com/v1/api/jobs/${search.country}/search/1?${params}`);
    for (const j of (data?.results ?? []) as Record<string, any>[]) {
      out.push({
        source: "adzuna",
        externalId: String(j.id),
        title: stripHtml(String(j.title ?? "")),
        company: String(j.company?.display_name ?? ""),
        companyDomain: null,
        location: j.location?.display_name ?? null,
        remote: /remote|work from home|wfh/i.test(`${j.title} ${j.description}`),
        description: stripHtml(String(j.description ?? "")),
        url: j.redirect_url ?? null,
        postedAt: toDate(j.created),
      });
    }
  }
  return out;
}

/* ---------------- Remotive (free, no key) ---------------- */
const REMOTE_OK_REGIONS = /worldwide|anywhere|global|india|asia|apac|emea|^$/i;

async function remotive(search: SearchConfig): Promise<RawJob[]> {
  const out: RawJob[] = [];
  const terms = [...new Set(search.keywords.map((k) => k.replace(/developer|engineer/gi, "").trim().split(/\s+/)[0]).filter(Boolean))];
  for (const term of terms.slice(0, 4)) {
    const data = await getJson(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(term)}&limit=50`);
    for (const j of (data?.jobs ?? []) as Record<string, any>[]) {
      const region = String(j.candidate_required_location ?? "");
      if (!REMOTE_OK_REGIONS.test(region)) continue;
      out.push({
        source: "remotive",
        externalId: String(j.id),
        title: String(j.title ?? ""),
        company: String(j.company_name ?? ""),
        companyDomain: null,
        location: region || "Remote",
        remote: true,
        description: stripHtml(String(j.description ?? "")),
        url: j.url ?? null,
        postedAt: toDate(j.publication_date),
      });
    }
  }
  return out;
}

/* ---------------- RemoteOK (free, no key) ---------------- */
async function remoteok(search: SearchConfig): Promise<RawJob[]> {
  const data = (await getJson("https://remoteok.com/api")) as Record<string, any>[];
  // Match the whole phrase ("full stack"), not single words ("full" would also match "full time")
  const terms = search.keywords
    .map((k) => k.replace(/developer|engineer/gi, "").trim().toLowerCase())
    .filter((t) => t && !["software", "web"].includes(t));
  const out: RawJob[] = [];
  for (const j of data.slice(1)) {
    const text = `${j.position} ${(j.tags ?? []).join(" ")}`.toLowerCase();
    if (!terms.some((t) => containsTerm(text, t))) continue;
    const region = String(j.location ?? "");
    if (!REMOTE_OK_REGIONS.test(region)) continue;
    out.push({
      source: "remoteok",
      externalId: String(j.id),
      title: String(j.position ?? ""),
      company: String(j.company ?? ""),
      companyDomain: null,
      location: region || "Remote",
      remote: true,
      description: stripHtml(String(j.description ?? "")),
      url: j.apply_url || j.url || null,
      postedAt: toDate(j.date ?? j.epoch),
    });
  }
  return out;
}

export async function fetchAllJobs(search: SearchConfig, keys: KeysConfig): Promise<SourceResult[]> {
  const tasks: [string, () => Promise<RawJob[]>][] = [];
  if (search.sources.jsearch && keys.jsearchKey) tasks.push(["jsearch", () => jsearch(search, keys)]);
  if (search.sources.adzuna && keys.adzunaAppId && keys.adzunaAppKey) tasks.push(["adzuna", () => adzuna(search, keys)]);
  if (search.sources.remotive && search.includeRemote) tasks.push(["remotive", () => remotive(search)]);
  if (search.sources.remoteok && search.includeRemote) tasks.push(["remoteok", () => remoteok(search)]);

  return Promise.all(
    tasks.map(async ([source, fn]) => {
      try {
        return { source, jobs: await fn() };
      } catch (e) {
        return { source, jobs: [], error: errMsg(e) };
      }
    }),
  );
}
