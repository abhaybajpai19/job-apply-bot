import type { Profile } from "./config";

export const PLACEHOLDERS: { key: string; desc: string }[] = [
  { key: "name", desc: "Your name" },
  { key: "first_name", desc: "Your first name" },
  { key: "company", desc: "Company name" },
  { key: "role", desc: "Job title" },
  { key: "hr_name", desc: "HR person's name ('Hiring Team' if unknown)" },
  { key: "location", desc: "Job location" },
  { key: "skills_matched", desc: "Your skills that match the job" },
  { key: "ai_intro", desc: "2-3 line personalized paragraph written by the AI" },
  { key: "relocation_line", desc: "'Open to relocation' line for onsite jobs in another city" },
  { key: "experience", desc: "Experience (years)" },
  { key: "current_company", desc: "Current company" },
  { key: "current_role", desc: "Current designation" },
  { key: "notice_period", desc: "Notice period" },
  { key: "current_location", desc: "Current location" },
  { key: "current_ctc", desc: "Current CTC" },
  { key: "expected_ctc", desc: "Expected CTC" },
  { key: "primary_skills", desc: "Primary skills" },
  { key: "phone", desc: "Phone" },
  { key: "email", desc: "Your email" },
  { key: "linkedin", desc: "LinkedIn URL" },
  { key: "github", desc: "GitHub URL" },
  { key: "portfolio", desc: "Portfolio URL" },
  { key: "signature", desc: "Signature from mail settings" },
  { key: "original_subject", desc: "(Follow-up) subject of the original email" },
];

export type TemplateJob = {
  title: string;
  company: string;
  location: string | null;
  remote: boolean;
  hrName: string | null;
  matchedSkills: string[];
};

export function buildVars(opts: {
  profile: Profile;
  job: TemplateJob;
  aiIntro?: string | null;
  signature?: string;
  originalSubject?: string;
}): Record<string, string> {
  const { profile: p, job } = opts;
  const skills = job.matchedSkills.length ? job.matchedSkills : p.primarySkills.slice(0, 4);
  const fallbackIntro = `I have ${p.experienceYears}+ years of hands-on experience with ${skills.slice(0, 4).join(", ")}, and I believe my background is a strong fit for this role.`;
  return {
    name: p.fullName,
    first_name: p.fullName.split(/\s+/)[0] ?? "",
    company: job.company,
    role: job.title,
    hr_name: job.hrName?.trim() || "Hiring Team",
    location: job.remote ? "Remote" : job.location ?? "",
    skills_matched: skills.join(", "),
    ai_intro: opts.aiIntro?.trim() || fallbackIntro,
    relocation_line:
      !job.remote && p.openToRelocation && job.location && !job.location.toLowerCase().includes(p.currentLocation.split(",")[0].toLowerCase())
        ? `I'm currently based in ${p.currentLocation} and open to relocating to ${job.location}.`
        : "",
    experience: String(p.experienceYears),
    current_company: p.currentCompany,
    current_role: p.currentRole,
    notice_period: p.noticePeriod,
    current_location: p.currentLocation,
    current_ctc: p.currentCtc,
    expected_ctc: p.expectedCtc,
    primary_skills: p.primarySkills.join(", "),
    phone: p.phone,
    email: p.email,
    linkedin: p.linkedin,
    github: p.github,
    portfolio: p.portfolio,
    signature: opts.signature ?? "",
    original_subject: opts.originalSubject ?? "",
  };
}

export function render(tpl: string, vars: Record<string, string>): string {
  const filled = tpl.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));
  // Clean up leftovers of empty placeholders such as " | " and bullet-only lines
  const lines = filled.split("\n").map((line) =>
    line
      .replace(/(\s*\|\s*)+$/, "")
      .replace(/^\s*\|\s*/, "")
      .replace(/\s*\|(\s*\|)+\s*/g, " | "),
  );
  return lines
    .filter((l) => !/^\s*[•\-*]\s*([^:]{0,40}:)?\s*$/.test(l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Pick the best template/resume for a job's title/description (tag match). */
export function pickByTags<T extends { tags: string[]; isDefault: boolean }>(items: T[], text: string): T | null {
  if (items.length === 0) return null;
  const t = text.toLowerCase();
  let best: T | null = null;
  let bestHits = 0;
  for (const it of items) {
    const hits = it.tags.filter((tag) => tag && t.includes(tag.toLowerCase())).length;
    if (hits > bestHits) {
      best = it;
      bestHits = hits;
    }
  }
  return best ?? items.find((i) => i.isDefault) ?? items[0];
}
