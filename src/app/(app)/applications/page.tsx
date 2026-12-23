import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import type { AppStatus } from "@/generated/prisma/enums";
import { setAppStatus } from "../../actions";
import { StatusSelect } from "@/components/client";
import { Badge, Empty, PageHeader, Spinner, STATUS_LABEL, fmtDate } from "@/components/ui";
import { prisma } from "@/lib/db";

const STATUSES: AppStatus[] = ["SENT", "REPLIED", "NEED_INFO", "INTERVIEW", "REJECTED", "BOUNCED", "FAILED"];

export default function ApplicationsPage({ searchParams }: PageProps<"/applications">) {
  return (
    <>
      <PageHeader title="Applications" subtitle="Where you applied and what came back. You can also change a status by hand" />
      <Suspense fallback={<Spinner />}>
        <Applications searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Applications({ searchParams }: { searchParams: PageProps<"/applications">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const status = STATUSES.find((s) => s === sp.status);
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const [apps, counts] = await Promise.all([
    prisma.application.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(q
          ? {
              OR: [
                { toEmail: { contains: q, mode: "insensitive" } },
                { job: { company: { contains: q, mode: "insensitive" } } },
                { job: { title: { contains: q, mode: "insensitive" } } },
              ],
            }
          : {}),
      },
      include: { job: { select: { title: true, company: true, url: true, source: true } }, resume: { select: { name: true } } },
      orderBy: { sentAt: "desc" },
      take: 200,
    }),
    prisma.application.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const total = counts.reduce((s, c) => s + c._count._all, 0);
  const qs = (s?: string) => `/applications?${new URLSearchParams({ ...(s ? { status: s } : {}), ...(q ? { q } : {}) })}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <Link href={qs()} className={`rounded-full px-3 py-1 text-xs ${!status ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
            All {total}
          </Link>
          {STATUSES.map((s) => {
            const n = counts.find((c) => c.status === s)?._count._all ?? 0;
            return (
              <Link key={s} href={qs(s)} className={`rounded-full px-3 py-1 text-xs ${status === s ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
                {STATUS_LABEL[s]} {n}
              </Link>
            );
          })}
        </div>
        <form action="/applications" className="flex gap-2">
          {status && <input type="hidden" name="status" value={status} />}
          <input name="q" defaultValue={q} placeholder="Company / email / role" className="input w-56" />
        </form>
      </div>

      <div className="card overflow-x-auto">
        {apps.length === 0 ? (
          <Empty>No applications found</Empty>
        ) : (
          <table className="w-full">
            <thead className="border-b border-slate-100">
              <tr>
                <th className="th">Company / Role</th>
                <th className="th">To</th>
                <th className="th">Sent</th>
                <th className="th">Status</th>
                <th className="th">Reply</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {apps.map((a) => (
                <tr key={a.id}>
                  <td className="td">
                    <div className="font-medium text-slate-900">{a.job.company}</div>
                    <div className="text-xs text-slate-500">
                      {a.job.title} · {a.job.source}
                      {a.job.url && (
                        <>
                          {" "}
                          ·{" "}
                          <a href={a.job.url} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">
                            link
                          </a>
                        </>
                      )}
                    </div>
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-indigo-600">Email sent</summary>
                      <div className="mt-1 max-w-xl rounded bg-slate-50 p-2 text-xs text-slate-600">
                        <div className="font-medium">{a.subject}</div>
                        <pre className="mt-1 whitespace-pre-wrap font-sans">{a.body}</pre>
                        <div className="mt-1 text-slate-400">
                          Template: {a.templateName ?? "–"} · Resume: {a.resume?.name ?? "–"}
                          {a.followUpCount > 0 && ` · Follow-ups: ${a.followUpCount}`}
                        </div>
                      </div>
                    </details>
                  </td>
                  <td className="td text-xs">{a.toEmail}</td>
                  <td className="td whitespace-nowrap text-xs text-slate-500">{fmtDate(a.sentAt)}</td>
                  <td className="td">
                    <div className="flex flex-col items-start gap-1.5">
                      <Badge status={a.status} />
                      <StatusSelect value={a.status} options={STATUSES} onChange={setAppStatus.bind(null, a.id)} />
                    </div>
                  </td>
                  <td className="td max-w-xs text-xs">
                    {a.error && <div className="text-red-600">{a.error}</div>}
                    {a.replySnippet ? (
                      <details>
                        <summary className="cursor-pointer text-slate-700">
                          {fmtDate(a.repliedAt)} · {a.replySubject ?? "Reply"}
                        </summary>
                        <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 font-sans text-slate-600">{a.replySnippet}</pre>
                        <div className="text-slate-400">from {a.replyFrom}</div>
                      </details>
                    ) : (
                      !a.error && <span className="text-slate-400">–</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
