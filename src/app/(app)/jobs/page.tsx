import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import type { JobStatus } from "@/generated/prisma/enums";
import { approveAllMatched, deleteJob, previewJobMail, sendJobNow, setJobEmail, setJobStatus } from "../../actions";
import { ActionButton, ActionForm, MailPreview } from "@/components/client";
import { Badge, Empty, PageHeader, ScorePill, Spinner, timeAgo } from "@/components/ui";
import { prisma } from "@/lib/db";
import { truncate } from "@/lib/util";

const TABS: { key: JobStatus; label: string; hint: string }[] = [
  { key: "MATCHED", label: "Review", hint: "Matched jobs: approve them to add them to the send queue" },
  { key: "QUEUED", label: "Queued", hint: "The bot sends these one by one during the send window" },
  { key: "NO_EMAIL", label: "Manual apply", hint: "No email found: apply through the link yourself, or add an HR email" },
  { key: "APPLIED", label: "Applied", hint: "" },
  { key: "FAILED", label: "Failed", hint: "Sending failed: see the error on the Applications page" },
  { key: "SKIPPED", label: "Skipped", hint: "Skipped by a filter, low score or company cooldown" },
];

export default function JobsPage({ searchParams }: PageProps<"/jobs">) {
  return (
    <>
      <PageHeader title="Jobs" subtitle="Jobs the bot found: score, email and status" />
      <Suspense fallback={<Spinner />}>
        <Jobs searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Jobs({ searchParams }: { searchParams: PageProps<"/jobs">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const tab = (TABS.find((t) => t.key === sp.tab)?.key ?? "MATCHED") as JobStatus;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const [counts, jobs] = await Promise.all([
    prisma.job.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.job.findMany({
      where: {
        status: tab,
        ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { company: { contains: q, mode: "insensitive" } }] } : {}),
      },
      orderBy: tab === "SKIPPED" || tab === "APPLIED" ? { updatedAt: "desc" } : [{ score: "desc" }, { createdAt: "desc" }],
      take: 100,
    }),
  ]);
  const countOf = (s: string) => counts.find((c) => c.status === s)?._count._all ?? 0;
  const current = TABS.find((t) => t.key === tab)!;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-200/60 p-1">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={`/jobs?tab=${t.key}`}
              className={`rounded-md px-3 py-1.5 text-sm ${t.key === tab ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
            >
              {t.label} <span className="ml-1 text-xs text-slate-400">{countOf(t.key)}</span>
            </Link>
          ))}
        </div>
        <form className="flex gap-2" action="/jobs">
          <input type="hidden" name="tab" value={tab} />
          <input name="q" defaultValue={q} placeholder="Company / title search" className="input w-56" />
        </form>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">{current.hint}</p>
        {tab === "MATCHED" && countOf("MATCHED") > 0 && (
          <ActionButton action={approveAllMatched} className="btn-primary btn-sm" confirm="Move all jobs in Review to the send queue?">
            Approve all
          </ActionButton>
        )}
      </div>

      {jobs.length === 0 ? (
        <div className="card">
          <Empty>No jobs in this tab</Empty>
        </div>
      ) : (
        <div className="space-y-2">
          {jobs.map((j) => (
            <div key={j.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900">{j.title}</span>
                    <Badge status={j.status} />
                    {j.remote && <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[11px] text-teal-700">Remote</span>}
                  </div>
                  <div className="mt-0.5 text-sm text-slate-600">
                    {j.company}
                    {j.location ? ` · ${j.location}` : ""} · <span className="text-slate-400">{j.source}</span> ·{" "}
                    <span className="text-slate-400">{timeAgo(j.postedAt ?? j.createdAt)}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                    <ScorePill score={j.score} />
                    {j.email && (
                      <span>
                        ✉ {j.email} <span className="text-slate-400">({j.emailSource})</span>
                      </span>
                    )}
                    {j.hrName && <span>HR: {j.hrName}</span>}
                    {j.skipReason && <span className="text-slate-400">Skip: {j.skipReason}</span>}
                  </div>
                  {j.matchReason && <p className="mt-1.5 text-xs text-slate-500">{truncate(j.matchReason, 260)}</p>}
                  <details className="mt-1.5">
                    <summary className="cursor-pointer text-xs text-indigo-600">Job description</summary>
                    <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3 font-sans text-xs text-slate-600">{j.description}</pre>
                  </details>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  {j.url && (
                    <a href={j.url} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">
                      Open ↗
                    </a>
                  )}
                  {j.email && j.status !== "APPLIED" && <MailPreview load={previewJobMail.bind(null, j.id)} />}
                  {j.status === "MATCHED" && (
                    <ActionButton action={setJobStatus.bind(null, j.id, "QUEUED")} className="btn-primary btn-sm">
                      Approve
                    </ActionButton>
                  )}
                  {j.email && ["MATCHED", "QUEUED", "FAILED"].includes(j.status) && (
                    <ActionButton action={sendJobNow.bind(null, j.id)} confirm={`Send the email to ${j.email} now?`}>
                      Send now
                    </ActionButton>
                  )}
                  {["MATCHED", "QUEUED", "NO_EMAIL", "FAILED"].includes(j.status) && (
                    <ActionButton action={setJobStatus.bind(null, j.id, "SKIPPED")}>Skip</ActionButton>
                  )}
                  {j.status === "SKIPPED" && (
                    <ActionButton action={setJobStatus.bind(null, j.id, "MATCHED")}>Move to review</ActionButton>
                  )}
                  {j.status !== "APPLIED" && (
                    <ActionButton action={deleteJob.bind(null, j.id)} className="btn-danger btn-sm" confirm="Delete this job? (it may be found again)">
                      ✕
                    </ActionButton>
                  )}
                </div>
              </div>
              {(j.status === "NO_EMAIL" || j.status === "SKIPPED") && (
                <ActionForm action={setJobEmail} submitLabel="Save email" submitClassName="btn-secondary btn-sm" className="mt-3 border-t border-slate-100 pt-3">
                  <input type="hidden" name="id" value={j.id} />
                  <div className="flex flex-wrap gap-2">
                    <input name="email" type="email" required placeholder="HR email (from a careers page / LinkedIn post)" className="input max-w-xs" defaultValue={j.email ?? ""} />
                    <input name="hrName" placeholder="HR name (optional)" className="input max-w-[180px]" />
                  </div>
                </ActionForm>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
