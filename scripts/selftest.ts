/**
 * Logic self-test (no DB / network needed):
 *   npx tsx --conditions=react-server scripts/selftest.ts
 */
import assert from "node:assert/strict";
import { DEFAULTS } from "../src/lib/config";
import { extractEmails } from "../src/lib/email-finder";
import { keywordScore, preFilter, requiredExperience } from "../src/lib/match";
import { buildVars, pickByTags, render } from "../src/lib/template";
import { containsTerm, nowInTz, startOfTodayInTz, stripHtml } from "../src/lib/util";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`✔ ${name}`);
}

const profile = {
  ...DEFAULTS.profile,
  fullName: "Abhay Bajpai",
  currentCompany: "Jamtech",
  currentRole: "Associate Software Engineer",
  experienceYears: 2,
  currentLocation: "Lucknow, Uttar Pradesh",
  primarySkills: ["PHP", "Laravel", "MySQL", "REST API"],
  secondarySkills: ["Node.js", "React", "Next.js", "JavaScript"],
};
const search = {
  ...DEFAULTS.search,
  keywords: ["PHP Developer", "Laravel Developer"],
  locations: ["Lucknow", "Noida", "Pune"],
  skipKeywords: ["Senior", "Sr.", "Lead", "Java", ".NET"],
};
const job = (over: Partial<Parameters<typeof preFilter>[0]> = {}) => ({
  source: "test",
  externalId: "1",
  title: "Laravel Developer",
  company: "Acme",
  companyDomain: null,
  location: "Noida, Uttar Pradesh",
  remote: false,
  description: "We need a PHP Laravel developer with MySQL and REST API experience. 1-3 years. Immediate joiners preferred.",
  url: null,
  postedAt: new Date(),
  ...over,
});

test("containsTerm word boundaries", () => {
  assert.equal(containsTerm("javascript developer", "java"), false);
  assert.equal(containsTerm("java developer", "java"), true);
  assert.equal(containsTerm("sr. php developer", "sr."), true);
  assert.equal(containsTerm("node.js and react", "node.js"), true);
  assert.equal(containsTerm("reactive streams", "react"), false);
});

test("requiredExperience parsing", () => {
  assert.deepEqual(requiredExperience("2-4 years experience"), { min: 2, max: 4 });
  assert.deepEqual(requiredExperience("5+ yrs in PHP"), { min: 5 });
  assert.deepEqual(requiredExperience("minimum 3 years"), { min: 3 });
  assert.equal(requiredExperience("freshers welcome"), null);
});

test("preFilter: good job passes", () => {
  assert.deepEqual(preFilter(job(), search, profile), { ok: true });
});
test("preFilter: senior / java / own company / old / too much exp / wrong city", () => {
  assert.equal(preFilter(job({ title: "Senior Laravel Developer" }), search, profile).ok, false);
  assert.equal(preFilter(job({ title: "Java Developer" }), search, profile).ok, false);
  assert.equal(preFilter(job({ title: "JavaScript Developer" }), search, profile).ok, true);
  assert.equal(preFilter(job({ company: "Jamtech Pvt Ltd" }), search, profile).ok, false);
  assert.equal(preFilter(job({ postedAt: new Date(Date.now() - 30 * 86_400_000) }), search, profile).ok, false);
  assert.equal(preFilter(job({ description: "PHP role, 6+ years required" }), search, profile).ok, false);
  assert.equal(preFilter(job({ location: "Chennai, Tamil Nadu" }), search, profile).ok, false);
  assert.equal(preFilter(job({ location: "Chennai", remote: true }), search, profile).ok, true);
});

test("keywordScore ranks PHP/Laravel above Python", () => {
  const good = keywordScore(job(), search, profile);
  const bad = keywordScore(job({ title: "Python Developer", description: "Django, Flask, AWS" }), search, profile);
  assert.ok(good.score >= 70, `good score ${good.score}`);
  assert.ok(bad.score < 35, `bad score ${bad.score}`);
  assert.ok(good.matched.includes("Laravel"));
});

test("extractEmails prefers hr@, drops junk", () => {
  const e = extractEmails("Contact john@acme.in or careers@acme.in. Not noreply@acme.in or x@example.com or a@linkedin.com");
  assert.deepEqual(e, ["careers@acme.in", "john@acme.in"]);
});

test("template render: placeholders, empty fields cleaned", () => {
  const vars = buildVars({
    profile: { ...profile, phone: "", linkedin: "https://linkedin.com/in/x", github: "" },
    job: { title: "Laravel Developer", company: "Acme", location: "Pune", remote: false, hrName: null, matchedSkills: ["PHP", "Laravel"] },
    aiIntro: null,
  });
  const out = render("Hi {hr_name},\n\n{ai_intro}\n\n{relocation_line}\n\n• Phone: {phone}\n\nRegards,\n{name}\n{phone} | {linkedin} | {github}", vars);
  assert.ok(out.startsWith("Hi Hiring Team,"));
  assert.ok(out.includes("open to relocating to Pune"));
  assert.ok(!out.includes("• Phone:"), out);
  assert.ok(out.endsWith("Abhay Bajpai\nhttps://linkedin.com/in/x"), JSON.stringify(out));
  assert.ok(!/\n{3,}/.test(out));
  // Same city / remote -> no relocation line
  const v2 = buildVars({ profile, job: { title: "x", company: "y", location: "Lucknow", remote: false, hrName: "Priya", matchedSkills: [] } });
  assert.equal(v2.relocation_line, "");
  assert.equal(v2.hr_name, "Priya");
});

test("pickByTags picks tagged, else default", () => {
  const items = [
    { name: "php", tags: ["php", "laravel"], isDefault: true },
    { name: "fs", tags: ["react", "node"], isDefault: false },
  ];
  assert.equal(pickByTags(items, "React Node.js developer")?.name, "fs");
  assert.equal(pickByTags(items, "Golang developer")?.name, "php");
});

test("timezone helpers (Asia/Kolkata)", () => {
  const d = new Date("2026-12-23T20:00:00Z"); // IST 01:30 next day
  const n = nowInTz("Asia/Kolkata", d);
  assert.equal(n.date, "2026-12-24");
  assert.equal(n.hour, 1);
  assert.equal(n.day, 4); // Thursday
  assert.equal(startOfTodayInTz("Asia/Kolkata", d).toISOString(), "2026-12-23T18:30:00.000Z");
});

test("stripHtml", () => {
  assert.equal(stripHtml("<p>Hello&nbsp;<b>PHP</b></p><ul><li>Laravel</li></ul>"), "Hello PHP\nLaravel");
});

console.log(`\nAll ${passed} tests passed`);
