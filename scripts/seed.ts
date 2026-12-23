/**
 * Starting data: profile, search settings, 3 mail templates.
 * Run: npm run db:seed   (fills only empty values; anything saved from the UI is not overwritten)
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const profile = {
  fullName: "Abhay Bajpai",
  currentCompany: "Jamtech",
  currentRole: "Associate Software Engineer",
  experienceYears: 2,
  currentCtc: "3 LPA",
  expectedCtc: "Negotiable",
  noticePeriod: "Immediate",
  currentLocation: "Lucknow, Uttar Pradesh",
  hometown: "Sitapur, Uttar Pradesh",
  education: "B.Tech – Computer Science (2025)",
  primarySkills: ["PHP", "Laravel", "MySQL", "REST API"],
  secondarySkills: ["Node.js", "React", "Next.js", "JavaScript", "Git", "SaaS"],
  bio: "Full Stack Developer with 2+ years of experience in PHP, Laravel, Node.js, React.js, and Next.js. Experienced in building scalable SaaS applications, REST APIs, and database-driven web solutions.",
  highlights: [
    "Club Management SaaS: multi-organization platform with memberships, POS, orders, notifications and admin",
    "AI Platform: AI tools platform with AI integrations and chat functionality",
    "Invoice & Label Maker: invoice PDF processing and automated carton label generation",
    "Third-party API and payment gateway integrations",
  ].join("\n"),
  openToRelocation: true,
};

const search = {
  keywords: ["PHP Developer", "Laravel Developer", "Full Stack Developer", "Node.js Developer", "React Developer", "Software Engineer PHP"],
  locations: ["Lucknow", "Noida", "Delhi", "Gurugram", "Pune"],
  includeRemote: true,
  country: "in",
  minExp: 0,
  maxExp: 4,
  minScore: 70,
  skipKeywords: ["Senior", "Sr.", "Lead", "Principal", "Architect", "Manager", "Java", ".NET", "Python", "Intern", "Trainee", "Android", "iOS", "DevOps"],
  boostKeywords: ["Immediate", "Laravel", "SaaS", "Payment Gateway", "REST API"],
};

const templates = [
  {
    name: "PHP / Laravel",
    tags: ["php", "laravel", "codeigniter", "backend"],
    isDefault: true,
    subject: "Application for {role} – {name} | {experience}+ Yrs PHP/Laravel | Immediate Joiner",
    body: `Hi {hr_name},

I came across the {role} opening at {company} and would like to apply.

{ai_intro}

I'm currently working as {current_role} at {current_company}, where I build SaaS products with PHP, Laravel and MySQL: a multi-organization club management platform (memberships, POS, orders), AI-powered tools, REST APIs and payment gateway integrations.

• Experience: {experience}+ years
• Notice Period: {notice_period}
• Current Location: {current_location}
• Current CTC: {current_ctc} | Expected: {expected_ctc}

{relocation_line}

My resume is attached. I'd be glad to discuss how I can contribute to your team.

Regards,
{name}
{phone} | {linkedin} | {github}`,
  },
  {
    name: "Full Stack (Node / React)",
    tags: ["full stack", "fullstack", "node", "react", "next.js", "mern", "javascript"],
    isDefault: false,
    subject: "Application for {role} – {name} | Full Stack (Laravel/Node + React) | Immediate Joiner",
    body: `Hi {hr_name},

I'm writing to apply for the {role} position at {company}.

{ai_intro}

I'm a Full Stack Developer with {experience}+ years of experience across PHP/Laravel, Node.js, React.js and Next.js. At {current_company} I've built SaaS applications end to end: backend services, REST APIs, third-party integrations and React frontends.

• Notice Period: {notice_period}
• Current Location: {current_location}
• Current CTC: {current_ctc} | Expected: {expected_ctc}

{relocation_line}

Please find my resume attached. Looking forward to hearing from you.

Regards,
{name}
{phone} | {linkedin} | {github}`,
  },
  {
    name: "Remote",
    tags: ["remote", "work from home", "wfh"],
    isDefault: false,
    subject: "Application for {role} (Remote) – {name} | {experience}+ Yrs | Available Immediately",
    body: `Hi {hr_name},

I'd like to apply for the remote {role} role at {company}.

{ai_intro}

I have {experience}+ years of experience building SaaS applications with {skills_matched}, and I'm comfortable working independently in a remote setup with async communication.

I can start immediately. My resume is attached for your review.

Regards,
{name}
{phone} | {linkedin} | {github}`,
  },
];

async function mergeConfig(key: string, defaults: Record<string, unknown>) {
  const row = await prisma.config.findUnique({ where: { key } });
  const current = (row?.value ?? {}) as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...current };
  for (const [k, v] of Object.entries(defaults)) {
    const c = current[k];
    const empty = c === undefined || c === "" || (Array.isArray(c) && c.length === 0) || c === 0;
    if (empty) merged[k] = v;
  }
  await prisma.config.upsert({ where: { key }, create: { key, value: merged as object }, update: { value: merged as object } });
}

async function main() {
  await mergeConfig("profile", profile);
  await mergeConfig("search", search);
  await mergeConfig("mail", { fromName: profile.fullName });

  if ((await prisma.template.count()) === 0) {
    for (const t of templates) await prisma.template.create({ data: t });
    console.log(`✔ ${templates.length} templates`);
  } else {
    console.log("• templates already exist, skipping");
  }
  console.log("✔ seed done");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
