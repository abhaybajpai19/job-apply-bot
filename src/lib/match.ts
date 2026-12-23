import "server-only";
import type { Profile, SearchConfig } from "./config";
import type { RawJob } from "./sources";
import { containsTerm } from "./util";

export type FilterResult = { ok: true } | { ok: false; reason: string };

/** Cheap pre-filter: drop irrelevant jobs before any AI call. */
export function preFilter(job: RawJob, search: SearchConfig, profile: Profile): FilterResult {
  const title = job.title.toLowerCase();
  const company = job.company.toLowerCase();

  if (!job.title || !job.company) return { ok: false, reason: "Title/company missing" };

  for (const b of search.blacklistCompanies) {
    if (b && company.includes(b.toLowerCase())) return { ok: false, reason: `Blacklisted company (${b})` };
  }
  if (profile.currentCompany && company.includes(profile.currentCompany.toLowerCase())) {
    return { ok: false, reason: "Current company" };
  }
  for (const s of search.skipKeywords) {
    if (containsTerm(title, s)) return { ok: false, reason: `Skip keyword in title (${s})` };
  }
  if (job.postedAt && search.maxAgeDays > 0) {
    const ageDays = (Date.now() - job.postedAt.getTime()) / 86_400_000;
    if (ageDays > search.maxAgeDays + 0.5) return { ok: false, reason: `Too old (${Math.round(ageDays)} days)` };
  }
  const exp = requiredExperience(`${job.title}\n${job.description}`);
  if (exp && exp.min > search.maxExp) {
    return { ok: false, reason: `Needs ${exp.min}+ years (max ${search.maxExp})` };
  }
  if (!job.remote && search.locations.length > 0) {
    const nonRemote = search.locations.filter((l) => !/remote/i.test(l));
    const loc = (job.location ?? "").toLowerCase();
    const locOk =
      nonRemote.some((l) => loc.includes(l.toLowerCase())) ||
      // unknown or India-wide location: let it through, the AI decides
      loc === "" ||
      /^india$/i.test(loc.trim());
    if (!locOk && !(search.includeRemote && /remote|work from home|wfh/i.test(job.description))) {
      return { ok: false, reason: `Location not preferred (${job.location})` };
    }
  }
  return { ok: true };
}

/** Extracts min/max from "2-4 years", "3+ yrs", "minimum 5 years". */
export function requiredExperience(text: string): { min: number; max?: number } | null {
  const t = text.toLowerCase();
  const range = t.match(/(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)/);
  if (range) return { min: Number(range[1]), max: Number(range[2]) };
  const plus = t.match(/(\d{1,2})\s*\+\s*(?:years?|yrs?)/) ?? t.match(/(?:minimum|min\.?|at least|atleast)\s*(?:of\s*)?(\d{1,2})\s*(?:years?|yrs?)/);
  if (plus) return { min: Number(plus[1]) };
  return null;
}

export type KeywordScore = { score: number; matched: string[]; reason: string };

/** Works without AI too: a simple skill-overlap score (0-100). */
export function keywordScore(job: RawJob, search: SearchConfig, profile: Profile): KeywordScore {
  const text = `${job.title}\n${job.description}`.toLowerCase();
  const title = job.title.toLowerCase();

  const primary = profile.primarySkills.filter((s) => containsTerm(text, s));
  const secondary = profile.secondarySkills.filter((s) => containsTerm(text, s));
  const roleHit = search.keywords.some((k) => {
    const words = k.toLowerCase().replace(/developer|engineer/g, "").trim().split(/\s+/).filter(Boolean);
    return words.length > 0 && words.every((w) => containsTerm(title, w));
  });
  const boosts = search.boostKeywords.filter((b) => containsTerm(text, b));

  let score = 0;
  if (profile.primarySkills.length) score += Math.min(45, (primary.length / Math.min(3, profile.primarySkills.length)) * 45);
  if (profile.secondarySkills.length) score += Math.min(20, secondary.length * 7);
  if (roleHit) score += 25;
  score += Math.min(10, boosts.length * 4);

  const exp = requiredExperience(text);
  if (exp && exp.min <= profile.experienceYears && (exp.max === undefined || exp.max >= profile.experienceYears)) score += 5;

  score = Math.max(0, Math.min(100, Math.round(score)));
  const matched = [...primary, ...secondary];
  const reason = `Keyword match: ${matched.join(", ") || "none"}${roleHit ? " · role in title" : ""}${
    boosts.length ? ` · boost: ${boosts.join(", ")}` : ""
  }`;
  return { score, matched, reason };
}
