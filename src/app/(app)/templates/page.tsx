import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { deleteTemplate, saveTemplate, setDefaultTemplate } from "../../actions";
import { ActionButton, ActionForm, PlaceholderChips } from "@/components/client";
import { Card, Field, PageHeader, Spinner } from "@/components/ui";
import { getSection } from "@/lib/config";
import { prisma } from "@/lib/db";
import { PLACEHOLDERS, buildVars, render } from "@/lib/template";

export default function TemplatesPage({ searchParams }: PageProps<"/templates">) {
  return (
    <>
      <PageHeader title="Mail Templates" subtitle="Different templates for different roles. Tags are matched against the job title/description" />
      <Suspense fallback={<Spinner />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/templates">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const [templates, profile, mail] = await Promise.all([
    prisma.template.findMany({ orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] }),
    getSection("profile"),
    getSection("mail"),
  ]);
  const editId = typeof sp.edit === "string" ? sp.edit : templates[0]?.id ?? "new";
  const editing = templates.find((t) => t.id === editId) ?? null;

  const sampleVars = buildVars({
    profile,
    job: { title: "Laravel Developer", company: "Acme Technologies", location: "Pune", remote: false, hrName: "Priya", matchedSkills: profile.primarySkills.slice(0, 3) },
    aiIntro: "(Here the AI writes a 2-3 line personalized paragraph for each job)",
    signature: mail.signature,
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      <div className="space-y-2">
        {templates.map((t) => (
          <Link
            key={t.id}
            href={`/templates?edit=${t.id}`}
            className={`card block px-3 py-2.5 text-sm ${t.id === editing?.id ? "border-indigo-400 ring-2 ring-indigo-100" : "hover:border-slate-300"}`}
          >
            <div className="font-medium text-slate-900">
              {t.name} {t.isDefault && <span className="ml-1 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-700">Default</span>}
            </div>
            <div className="mt-0.5 truncate text-xs text-slate-400">{t.tags.join(", ") || "no tags"}</div>
          </Link>
        ))}
        <Link href="/templates?edit=new" className={`btn-secondary w-full ${!editing ? "ring-2 ring-indigo-100" : ""}`}>
          + New template
        </Link>
      </div>

      <div className="space-y-6">
        <Card
          title={editing ? `Edit: ${editing.name}` : "New template"}
          actions={
            editing && (
              <div className="flex gap-1.5">
                {!editing.isDefault && <ActionButton action={setDefaultTemplate.bind(null, editing.id)}>Make default</ActionButton>}
                <ActionButton action={deleteTemplate.bind(null, editing.id)} className="btn-danger btn-sm" confirm="Delete this template?">
                  Delete
                </ActionButton>
              </div>
            )
          }
        >
          <ActionForm action={saveTemplate} submitLabel="Save template" key={editing?.id ?? "new"}>
            <input type="hidden" name="id" value={editing?.id ?? ""} />
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Template name">
                <input name="name" defaultValue={editing?.name ?? ""} className="input" required />
              </Field>
              <Field label="Tags" hint="This template is chosen when these words appear in the job title/description, e.g. laravel, php">
                <input name="tags" defaultValue={editing?.tags.join(", ") ?? ""} className="input" />
              </Field>
              <Field label="Subject" className="md:col-span-2">
                <input name="subject" defaultValue={editing?.subject ?? "Application for {role} – {name} | {experience}+ Yrs | {notice_period} Joiner"} className="input" required />
              </Field>
              <div className="md:col-span-2">
                <span className="label">Body</span>
                <textarea id="tpl-body" name="body" rows={16} defaultValue={editing?.body ?? ""} className="input font-mono text-[13px] leading-relaxed" required />
                <div className="mt-2">
                  <span className="label">Insert a placeholder (click)</span>
                  <PlaceholderChips items={PLACEHOLDERS} targetId="tpl-body" />
                </div>
              </div>
            </div>
          </ActionForm>
        </Card>

        {editing && (
          <Card title="Preview" description="Sample job: Laravel Developer @ Acme Technologies, Pune (HR: Priya)">
            <div className="space-y-2 text-sm">
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 font-medium">{render(editing.subject, sampleVars)}</div>
              <pre className="whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 px-3 py-2 font-sans">{render(editing.body, sampleVars)}</pre>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
