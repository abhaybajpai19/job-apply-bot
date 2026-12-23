import { Suspense } from "react";
import { connection } from "next/server";
import { deleteResume, saveProfile, setDefaultResume, updateResume, uploadResume } from "../../actions";
import { ActionButton, ActionForm, ResumeViewer } from "@/components/client";
import { Card, Empty, Field, PageHeader, Spinner, Toggle, fmtDate } from "@/components/ui";
import { getSection } from "@/lib/config";
import { prisma } from "@/lib/db";

export default function ProfilePage() {
  return (
    <>
      <PageHeader title="Profile & Resume" subtitle="These details are used in mail templates and AI matching" />
      <Suspense fallback={<Spinner />}>
        <Content />
      </Suspense>
    </>
  );
}

async function Content() {
  await connection();
  const [p, resumes] = await Promise.all([
    getSection("profile"),
    prisma.resume.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, name: true, fileName: true, tags: true, isDefault: true, createdAt: true, text: true } }),
  ]);

  return (
    <div className="space-y-6">
      <Card title="Resumes" description="You can keep several resumes. Tags (e.g. laravel, react) are matched against the job title/description to pick one; otherwise the default is used">
        {resumes.length === 0 ? (
          <Empty>No resume yet. Upload a PDF below</Empty>
        ) : (
          <div className="mb-5 divide-y divide-slate-100 rounded-md border border-slate-200">
            {resumes.map((r) => (
              <div key={r.id} className="flex flex-col gap-3 p-3 sm:flex-row">
                <div className="w-full shrink-0 sm:w-44">
                  <ResumeViewer id={r.id} name={r.name} fileName={r.fileName} text={r.text} thumb />
                </div>
                <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm">
                    <span className="font-medium text-slate-900">{r.name}</span>
                    {r.isDefault && <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] text-indigo-700">Default</span>}
                    <span className="ml-2 text-xs text-slate-400">
                      {r.fileName} · {fmtDate(r.createdAt)} · {r.text.length} chars parsed
                    </span>
                  </div>
                  <div className="flex gap-1.5">
                    <ResumeViewer id={r.id} name={r.name} fileName={r.fileName} text={r.text} />
                    {!r.isDefault && <ActionButton action={setDefaultResume.bind(null, r.id)}>Make default</ActionButton>}
                    <ActionButton action={deleteResume.bind(null, r.id)} className="btn-danger btn-sm" confirm="Delete this resume?">
                      Delete
                    </ActionButton>
                  </div>
                </div>
                <ActionForm action={updateResume} submitLabel="Update" submitClassName="btn-secondary btn-sm" className="mt-2">
                  <input type="hidden" name="id" value={r.id} />
                  <div className="grid gap-2 md:grid-cols-2">
                    <input name="name" defaultValue={r.name} className="input" placeholder="Name" />
                    <input name="tags" defaultValue={r.tags.join(", ")} className="input" placeholder="Tags: laravel, php" />
                  </div>
                </ActionForm>
                </div>
              </div>
            ))}
          </div>
        )}
        <ActionForm action={uploadResume} submitLabel="Upload resume" resetOnSuccess>
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="PDF file">
              <input type="file" name="file" accept="application/pdf,.pdf" required className="input py-1.5" />
            </Field>
            <Field label="Name (optional)">
              <input name="name" className="input" placeholder="PHP / Laravel resume" />
            </Field>
            <Field label="Tags (optional)" hint="Comma-separated: laravel, php, backend">
              <input name="tags" className="input" />
            </Field>
          </div>
        </ActionForm>
      </Card>

      <Card title="Profile details">
        <ActionForm action={saveProfile} submitLabel="Save profile">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Full name">
              <input name="fullName" defaultValue={p.fullName} className="input" required />
            </Field>
            <Field label="Email (signature me)">
              <input name="email" type="email" defaultValue={p.email} className="input" />
            </Field>
            <Field label="Phone">
              <input name="phone" defaultValue={p.phone} className="input" />
            </Field>
            <Field label="LinkedIn URL">
              <input name="linkedin" defaultValue={p.linkedin} className="input" />
            </Field>
            <Field label="GitHub URL">
              <input name="github" defaultValue={p.github} className="input" />
            </Field>
            <Field label="Portfolio URL">
              <input name="portfolio" defaultValue={p.portfolio} className="input" />
            </Field>
            <Field label="Current company" hint="Jobs at this company are skipped">
              <input name="currentCompany" defaultValue={p.currentCompany} className="input" />
            </Field>
            <Field label="Current designation">
              <input name="currentRole" defaultValue={p.currentRole} className="input" />
            </Field>
            <Field label="Experience (years)">
              <input name="experienceYears" type="number" step="0.5" min="0" defaultValue={p.experienceYears} className="input" />
            </Field>
            <Field label="Current CTC">
              <input name="currentCtc" defaultValue={p.currentCtc} className="input" />
            </Field>
            <Field label="Expected CTC">
              <input name="expectedCtc" defaultValue={p.expectedCtc} className="input" />
            </Field>
            <Field label="Notice period">
              <input name="noticePeriod" defaultValue={p.noticePeriod} className="input" />
            </Field>
            <Field label="Current location">
              <input name="currentLocation" defaultValue={p.currentLocation} className="input" />
            </Field>
            <Field label="Hometown">
              <input name="hometown" defaultValue={p.hometown} className="input" />
            </Field>
            <Field label="Education">
              <input name="education" defaultValue={p.education} className="input" />
            </Field>
            <Field label="Primary skills" hint="Comma-separated. These carry the most weight in matching" className="md:col-span-3">
              <input name="primarySkills" defaultValue={p.primarySkills.join(", ")} className="input" />
            </Field>
            <Field label="Secondary skills" className="md:col-span-3">
              <input name="secondarySkills" defaultValue={p.secondarySkills.join(", ")} className="input" />
            </Field>
            <Field label="Short bio" className="md:col-span-3">
              <textarea name="bio" defaultValue={p.bio} rows={2} className="input" />
            </Field>
            <Field label="Highlights / projects" hint="One per line. The AI draws on these for the personalized intro" className="md:col-span-3">
              <textarea name="highlights" defaultValue={p.highlights} rows={5} className="input" />
            </Field>
            <div className="md:col-span-3">
              <Toggle name="openToRelocation" defaultChecked={p.openToRelocation} label="Open to relocation" hint="Adds a relocation line to emails for onsite jobs in another city" />
            </div>
          </div>
        </ActionForm>
      </Card>
    </div>
  );
}
