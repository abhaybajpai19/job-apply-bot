import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import type { Profile } from "./config";
import { truncate } from "./util";

/* Claude: job match score + personalized intro, and HR reply classification. */

// Models that support the server-side refusal fallback (Haiku does not)
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1", "claude-opus-5"]);

function client(apiKey: string) {
  return new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 });
}

function profileText(p: Profile, resumeText: string): string {
  return [
    `Name: ${p.fullName}`,
    `Current: ${p.currentRole} at ${p.currentCompany} (${p.experienceYears}+ years)`,
    `Location: ${p.currentLocation} · Open to relocation: ${p.openToRelocation ? "yes" : "no"}`,
    `Notice period: ${p.noticePeriod} · Current CTC: ${p.currentCtc} · Expected: ${p.expectedCtc}`,
    `Primary skills: ${p.primarySkills.join(", ")}`,
    `Other skills: ${p.secondarySkills.join(", ")}`,
    `Education: ${p.education}`,
    `Bio: ${p.bio}`,
    `Highlights:\n${p.highlights}`,
    resumeText ? `\nResume text:\n${truncate(resumeText, 6000)}` : "",
  ].join("\n");
}

const MatchSchema = z.object({
  score: z.number().int().describe("0-100: how well the candidate fits this job"),
  should_apply: z.boolean(),
  reason: z.string().describe("1-2 short sentences: why / why not"),
  matched_skills: z.array(z.string()),
  required_experience_years: z.number().nullable(),
  hr_name: z.string().nullable().describe("Recruiter/HR person's first name if explicitly mentioned in the posting, else null"),
  contact_email: z.string().nullable().describe("Application email address explicitly written in the posting, else null"),
  intro: z
    .string()
    .describe(
      "2-3 sentence first-person paragraph for the application email, connecting the candidate's real experience to this job. No greeting, no sign-off, no invented facts.",
    ),
});
export type AiMatch = z.infer<typeof MatchSchema>;

export async function aiMatchJob(opts: {
  apiKey: string;
  model: string;
  profile: Profile;
  resumeText: string;
  job: { title: string; company: string; location: string | null; remote: boolean; description: string };
}): Promise<AiMatch> {
  const { apiKey, model, profile, resumeText, job } = opts;
  const useFallback = FALLBACK_MODELS.has(model);

  const res = await client(apiKey).beta.messages.parse({
    model,
    max_tokens: 4000,
    ...(useFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    output_config: { effort: "low", format: betaZodOutputFormat(MatchSchema) },
    system:
      "You screen job postings for a job seeker. Score fit honestly: core tech stack overlap matters most, then experience level, then location/remote fit. " +
      "Score below 50 when the main stack differs (e.g. Java/.NET/Python-only) or the role is clearly senior/lead beyond the candidate's experience. " +
      "The intro must only use facts present in the candidate profile.",
    messages: [
      {
        role: "user",
        content:
          `<candidate>\n${profileText(profile, resumeText)}\n</candidate>\n\n` +
          `<job>\nTitle: ${job.title}\nCompany: ${job.company}\nLocation: ${job.location ?? "n/a"}${job.remote ? " (remote)" : ""}\n\n${truncate(job.description, 8000)}\n</job>`,
      },
    ],
  });

  if (res.stop_reason === "refusal") throw new Error("The AI declined to process this job (refusal)");
  if (!res.parsed_output) throw new Error(`Could not parse the AI response (stop_reason: ${res.stop_reason})`);
  const out = res.parsed_output;
  out.score = Math.max(0, Math.min(100, out.score));
  return out;
}

const ReplySchema = z.object({
  category: z.enum(["INTERVIEW", "REJECTED", "NEED_INFO", "REPLIED"]),
  summary: z.string().describe("One short line summary of the reply"),
});

export async function aiClassifyReply(opts: { apiKey: string; model: string; subject: string; text: string }) {
  const useFallback = FALLBACK_MODELS.has(opts.model);
  const res = await client(opts.apiKey).beta.messages.parse({
    model: opts.model,
    max_tokens: 2000,
    ...(useFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    output_config: { effort: "low", format: betaZodOutputFormat(ReplySchema) },
    system:
      "Classify a company's reply to a job application email. INTERVIEW = invites to interview/call/test/assessment or next round. " +
      "REJECTED = not moving forward. NEED_INFO = asks for details (CTC, notice, availability, documents). REPLIED = anything else (acknowledgement etc).",
    messages: [{ role: "user", content: `Subject: ${opts.subject}\n\n${truncate(opts.text, 4000)}` }],
  });
  if (res.stop_reason === "refusal" || !res.parsed_output) return null;
  return res.parsed_output;
}

/** Fallback keyword rules when there is no AI key. */
export function ruleClassifyReply(subject: string, text: string): "INTERVIEW" | "REJECTED" | "NEED_INFO" | "REPLIED" {
  const t = `${subject}\n${text}`.toLowerCase();
  if (/unfortunately|not (be )?moving forward|regret to|other candidates|position (has been|is) (filled|closed)|not shortlisted|will not be proceeding/.test(t))
    return "REJECTED";
  if (/interview|schedule (a|the) call|technical round|assessment|assignment|shortlisted|next round|available for a call|google meet|zoom|teams meeting/.test(t))
    return "INTERVIEW";
  if (/current ctc|expected ctc|notice period|share (your|the)|send (your|us)|availability|updated resume|documents/.test(t)) return "NEED_INFO";
  return "REPLIED";
}

export async function testAi(apiKey: string, model: string): Promise<string> {
  const res = await client(apiKey).messages.create({
    model,
    max_tokens: 1000,
    output_config: { effort: "low" },
    messages: [{ role: "user", content: "Reply with exactly: OK" }],
  });
  const text = res.content.find((b) => b.type === "text");
  return text && text.type === "text" ? text.text : `(no text, stop_reason: ${res.stop_reason})`;
}
