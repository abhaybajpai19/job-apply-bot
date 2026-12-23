import "server-only";
import { prisma } from "./db";
import { decrypt, encrypt } from "./crypto";

/* ------------------------------------------------------------------ */
/* Types + defaults. Everything is editable from the UI; these are only defaults. */
/* ------------------------------------------------------------------ */

export type Profile = {
  fullName: string;
  email: string;
  phone: string;
  linkedin: string;
  github: string;
  portfolio: string;
  currentCompany: string;
  currentRole: string;
  experienceYears: number;
  currentCtc: string;
  expectedCtc: string;
  noticePeriod: string;
  currentLocation: string;
  hometown: string;
  education: string;
  primarySkills: string[];
  secondarySkills: string[];
  bio: string;
  highlights: string; // projects / achievements, one per line
  openToRelocation: boolean;
};

export type SearchConfig = {
  keywords: string[];
  locations: string[];
  includeRemote: boolean;
  country: string; // adzuna / jsearch country code
  minExp: number;
  maxExp: number;
  minScore: number;
  aiMinKeywordScore: number; // below this keyword score, skip the AI call (saves money)
  maxAgeDays: number;
  skipKeywords: string[];
  boostKeywords: string[];
  blacklistCompanies: string[];
  maxJobsPerRun: number;
  discoverEveryHours: number;
  sources: { jsearch: boolean; adzuna: boolean; remotive: boolean; remoteok: boolean };
};

export type MailConfig = {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPass: string; // encrypted at rest
  fromName: string;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  imapPass: string; // empty = use smtpPass
  cc: string;
  bccSelf: boolean;
  signature: string;
};

export type BotConfig = {
  enabled: boolean;
  reviewMode: boolean;
  dailyLimit: number;
  minGapMinutes: number;
  maxGapMinutes: number;
  sendDays: number[]; // 0=Sun..6=Sat
  sendStartHour: number;
  sendEndHour: number;
  timezone: string;
  aiPersonalize: boolean;
  companyCooldownDays: number;
  followUpEnabled: boolean;
  followUpAfterDays: number;
  maxFollowUps: number;
  followUpSubject: string;
  followUpBody: string;
};

export type KeysConfig = {
  anthropicKey: string;
  aiModel: string;
  jsearchKey: string;
  adzunaAppId: string;
  adzunaAppKey: string;
  hunterKey: string;
};

export type NotifyConfig = {
  telegramBotToken: string;
  telegramChatId: string;
  dailySummary: boolean;
  summaryHour: number;
  alertOnReply: boolean;
};

export type BotState = {
  lastDiscoverAt: string | null;
  lastSentAt: string | null;
  nextSendAt: string | null;
  lastInboxAt: string | null;
  inboxUidValidity: string | null;
  inboxLastUid: number;
  lastSummaryDate: string | null;
  lastRunAt: string | null;
};

type Sections = {
  profile: Profile;
  search: SearchConfig;
  mail: MailConfig;
  bot: BotConfig;
  keys: KeysConfig;
  notify: NotifyConfig;
  state: BotState;
};
export type SectionName = keyof Sections;

export const DEFAULTS: Sections = {
  profile: {
    fullName: "",
    email: "",
    phone: "",
    linkedin: "",
    github: "",
    portfolio: "",
    currentCompany: "",
    currentRole: "",
    experienceYears: 0,
    currentCtc: "",
    expectedCtc: "Negotiable",
    noticePeriod: "Immediate",
    currentLocation: "",
    hometown: "",
    education: "",
    primarySkills: [],
    secondarySkills: [],
    bio: "",
    highlights: "",
    openToRelocation: true,
  },
  search: {
    keywords: ["PHP Developer", "Laravel Developer"],
    locations: ["Remote"],
    includeRemote: true,
    country: "in",
    minExp: 0,
    maxExp: 4,
    minScore: 70,
    aiMinKeywordScore: 35,
    maxAgeDays: 7,
    skipKeywords: ["Senior", "Lead", "Principal", "Architect", "Java Developer", ".NET", "Intern"],
    boostKeywords: ["Immediate", "SaaS", "API", "Payment Gateway"],
    blacklistCompanies: [],
    maxJobsPerRun: 40,
    discoverEveryHours: 6,
    sources: { jsearch: true, adzuna: true, remotive: true, remoteok: true },
  },
  mail: {
    smtpHost: "smtp.gmail.com",
    smtpPort: 465,
    smtpSecure: true,
    smtpUser: "",
    smtpPass: "",
    fromName: "",
    imapHost: "imap.gmail.com",
    imapPort: 993,
    imapSecure: true,
    imapPass: "",
    cc: "",
    bccSelf: false,
    signature: "",
  },
  bot: {
    enabled: false,
    reviewMode: true,
    dailyLimit: 20,
    minGapMinutes: 4,
    maxGapMinutes: 12,
    sendDays: [1, 2, 3, 4, 5],
    sendStartHour: 10,
    sendEndHour: 18,
    timezone: "Asia/Kolkata",
    aiPersonalize: true,
    companyCooldownDays: 30,
    followUpEnabled: false,
    followUpAfterDays: 5,
    maxFollowUps: 1,
    followUpSubject: "Re: {original_subject}",
    followUpBody:
      "Hi {hr_name},\n\nI wanted to follow up on my application for the {role} position at {company}. I'm still very interested and available to join immediately.\n\nPlease let me know if you need any further details.\n\nRegards,\n{name}",
  },
  keys: {
    anthropicKey: "",
    aiModel: "claude-opus-5-5",
    jsearchKey: "",
    adzunaAppId: "",
    adzunaAppKey: "",
    hunterKey: "",
  },
  notify: {
    telegramBotToken: "",
    telegramChatId: "",
    dailySummary: true,
    summaryHour: 20,
    alertOnReply: true,
  },
  state: {
    lastDiscoverAt: null,
    lastSentAt: null,
    nextSendAt: null,
    lastInboxAt: null,
    inboxUidValidity: null,
    inboxLastUid: 0,
    lastSummaryDate: null,
    lastRunAt: null,
  },
};

/** These fields are encrypted in the DB and never sent back to the UI. */
export const SECRET_FIELDS: { [K in SectionName]?: (keyof Sections[K])[] } = {
  mail: ["smtpPass", "imapPass"],
  keys: ["anthropicKey", "jsearchKey", "adzunaAppKey", "hunterKey"],
  notify: ["telegramBotToken"],
};

function secretsOf(section: SectionName): string[] {
  return (SECRET_FIELDS[section] as string[] | undefined) ?? [];
}

export async function getSection<K extends SectionName>(section: K): Promise<Sections[K]> {
  const row = await prisma.config.findUnique({ where: { key: section } });
  const stored = (row?.value ?? {}) as Record<string, unknown>;
  const merged = { ...DEFAULTS[section], ...stored } as Record<string, unknown>;
  for (const f of secretsOf(section)) {
    const v = merged[f];
    merged[f] = typeof v === "string" && v ? decrypt(v) : "";
  }
  return merged as Sections[K];
}

/**
 * Partial update. An empty string for a secret field keeps the old value
 * (so you don't have to retype passwords in the UI).
 */
export async function saveSection<K extends SectionName>(
  section: K,
  patch: Partial<Sections[K]>,
): Promise<void> {
  const row = await prisma.config.findUnique({ where: { key: section } });
  const stored = { ...((row?.value ?? {}) as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch)) {
    if (secretsOf(section).includes(k)) {
      if (typeof v === "string" && v.length > 0) stored[k] = encrypt(v);
      continue;
    }
    stored[k] = v;
  }
  await prisma.config.upsert({
    where: { key: section },
    create: { key: section, value: stored as object },
    update: { value: stored as object },
  });
}

/** Remove a secret (the "Clear" button in the UI). */
export async function clearSecret(section: SectionName, field: string): Promise<void> {
  const row = await prisma.config.findUnique({ where: { key: section } });
  if (!row) return;
  const stored = { ...(row.value as Record<string, unknown>) };
  delete stored[field];
  await prisma.config.update({ where: { key: section }, data: { value: stored as object } });
}

/** For the UI: secrets are replaced by a "set or not" flag. */
export async function getSectionForUi<K extends SectionName>(section: K) {
  const data = (await getSection(section)) as Record<string, unknown>;
  const secretsSet: Record<string, boolean> = {};
  for (const f of secretsOf(section)) {
    secretsSet[f] = Boolean(data[f]);
    data[f] = "";
  }
  return { data: data as Sections[K], secretsSet };
}

export async function getAll() {
  const [profile, search, mail, bot, keys, notify, state] = await Promise.all([
    getSection("profile"),
    getSection("search"),
    getSection("mail"),
    getSection("bot"),
    getSection("keys"),
    getSection("notify"),
    getSection("state"),
  ]);
  return { profile, search, mail, bot, keys, notify, state };
}
export type AllConfig = Awaited<ReturnType<typeof getAll>>;

export function anthropicKeyOf(keys: KeysConfig): string {
  return keys.anthropicKey || process.env.ANTHROPIC_API_KEY || "";
}
