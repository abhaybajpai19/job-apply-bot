import { Suspense } from "react";
import { connection } from "next/server";
import { logout, toggleBot } from "../actions";
import { ActionButton, LogoutButton, Nav } from "@/components/client";
import { getSection } from "@/lib/config";
import { timeAgo } from "@/components/ui";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip md:flex-row">
      <aside className="flex shrink-0 flex-col gap-4 bg-slate-900 p-4 md:sticky md:top-0 md:h-screen md:w-60">
        <div className="flex items-center gap-2 px-2 pt-1">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-indigo-500 text-sm font-bold text-white">J</span>
          <span className="text-sm font-semibold text-white">Job Apply Bot</span>
        </div>
        <Nav />
        <div className="mt-auto hidden space-y-3 md:block">
          <Suspense fallback={<div className="h-16" />}>
            <BotStatus />
          </Suspense>
          <LogoutButton action={logout} />
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}

async function BotStatus() {
  await connection();
  const [bot, state] = await Promise.all([getSection("bot"), getSection("state")]);
  return (
    <div className="rounded-lg bg-white/5 p-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-xs font-medium text-slate-200">
          <span className={`h-2 w-2 rounded-full ${bot.enabled ? "bg-emerald-400" : "bg-slate-500"}`} />
          Bot {bot.enabled ? "ON" : "OFF"}
        </span>
        <ActionButton action={toggleBot} showResult={false} className="rounded bg-white/10 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-white/20">
          {bot.enabled ? "Turn off" : "Turn on"}
        </ActionButton>
      </div>
      <div className="mt-1.5 text-[11px] text-slate-500">
        {bot.reviewMode ? "Review mode" : "Auto send"} · last run {timeAgo(state.lastRunAt)}
      </div>
    </div>
  );
}
