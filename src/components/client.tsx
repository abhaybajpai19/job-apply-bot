"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useActionState, useEffect, useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PdfPages, PdfThumb } from "./pdf";

/** Render overlays at <body> level so no sticky/stacking parent (e.g. the sidebar) can trap them under the page. */
function Portal({ children }: { children: ReactNode }) {
  return typeof document === "undefined" ? null : createPortal(children, document.body);
}
import type { ActionResult } from "@/app/actions";

/* ---------- Form that runs a server action and shows the result ---------- */

export function ActionForm({
  action,
  children,
  submitLabel = "Save",
  className = "",
  submitClassName = "btn-primary",
  extraButtons,
  resetOnSuccess = false,
}: {
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
  children: ReactNode;
  submitLabel?: string;
  className?: string;
  submitClassName?: string;
  extraButtons?: ReactNode;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [, startTransition] = useTransition();
  return (
    <form
      className={className}
      // onSubmit instead of action={}: React resets the form even on error, losing the user's input
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        startTransition(async () => {
          formAction(fd);
          if (resetOnSuccess) form.reset();
        });
      }}
    >
      {children}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={submitClassName}>
          {pending ? "Working…" : submitLabel}
        </button>
        {extraButtons}
        <ResultMsg state={state} />
      </div>
    </form>
  );
}

export function ResultMsg({ state }: { state: ActionResult }) {
  if (!state?.message) return null;
  return <span className={`text-sm ${state.ok ? "text-emerald-600" : "text-red-600"}`}>{state.message}</span>;
}

/* ---------- One-click button (bound server action) ---------- */

export function ActionButton({
  action,
  children,
  className = "btn-secondary btn-sm",
  confirm,
  showResult = true,
}: {
  action: () => Promise<ActionResult>;
  children: ReactNode;
  className?: string;
  confirm?: string;
  showResult?: boolean;
}) {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<ActionResult>(null);
  const [asking, setAsking] = useState(false);
  const run = () => start(async () => setRes(await action()));
  const danger = className.includes("btn-danger");
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" disabled={pending} className={className} onClick={() => (confirm ? setAsking(true) : run())}>
        {pending ? "…" : children}
      </button>
      {showResult && res?.message && <span className={`text-xs ${res.ok ? "text-emerald-600" : "text-red-600"}`}>{res.message}</span>}
      {asking && confirm && (
        <ConfirmDialog
          title={confirm}
          confirmLabel={danger ? "Delete" : "Confirm"}
          danger={danger}
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            run();
          }}
        />
      )}
    </span>
  );
}

/* ---------- Confirmation popup ---------- */

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirm",
  danger = false,
  pending = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  message?: string;
  confirmLabel?: string;
  danger?: boolean;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <Portal>
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-4" onClick={onCancel} role="presentation">
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="card w-full max-w-sm p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h3 id="confirm-title" className="text-sm font-semibold text-slate-900">
          {title}
        </h3>
        {message && <p className="mt-1.5 text-sm text-slate-500">{message}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onCancel} autoFocus>
            Cancel
          </button>
          <button
            type="button"
            disabled={pending}
            className={danger ? "btn bg-red-600 text-white hover:bg-red-700" : "btn-primary"}
            onClick={onConfirm}
          >
            {pending ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
    </Portal>
  );
}

/* ---------- Logout with confirmation ---------- */

export function LogoutButton({ action }: { action: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full rounded-md px-3 py-1.5 text-left text-xs text-slate-500 hover:bg-white/5 hover:text-slate-300"
      >
        Logout
      </button>
      {open && (
        <ConfirmDialog
          title="Log out?"
          message="The bot keeps running in the background. You'll need your password to log back in."
          confirmLabel="Log out"
          danger
          pending={pending}
          onCancel={() => setOpen(false)}
          onConfirm={() => start(async () => action())}
        />
      )}
    </>
  );
}

/* ---------- Button that sends the surrounding form's current (unsaved) values to an action ---------- */

export function FormActionButton({
  action,
  children,
  className = "btn-secondary",
}: {
  action: (fd: FormData) => Promise<ActionResult>;
  children: ReactNode;
  className?: string;
}) {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<ActionResult>(null);
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        className={className}
        onClick={(e) => {
          const form = e.currentTarget.form;
          const fd = form ? new FormData(form) : new FormData();
          setRes(null);
          start(async () => setRes(await action(fd)));
        }}
      >
        {pending ? "Testing…" : children}
      </button>
      {res?.message && <span className={`max-w-md text-xs ${res.ok ? "text-emerald-600" : "text-red-600"}`}>{res.message}</span>}
    </span>
  );
}

/* ---------- Resume viewer (PDF + parsed text) ---------- */

export function ResumeViewer({ id, name, fileName, text, thumb = false }: { id: string; name: string; fileName: string; text: string; thumb?: boolean }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"pdf" | "text">("pdf");
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <>
      {thumb ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="Open resume"
          className="group relative block h-40 w-full overflow-hidden rounded-md border border-slate-200 bg-white text-left shadow-sm transition hover:border-indigo-300 hover:shadow"
        >
          <PdfThumb url={`/api/resume/${id}`} />
          <span className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-white to-transparent" />
          <span className="absolute bottom-2 right-2 rounded bg-slate-900/75 px-2 py-0.5 text-[11px] text-white opacity-0 transition group-hover:opacity-100">
            Click to view
          </span>
        </button>
      ) : (
        <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(true)}>
          View
        </button>
      )}
      {open && (
        <Portal>
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-3 md:p-6" onClick={() => setOpen(false)} role="presentation">
          <div role="dialog" aria-modal="true" aria-label={`Resume: ${name}`} className="card flex h-full max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-slate-900">{name}</div>
                <div className="truncate text-xs text-slate-400">{fileName}</div>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex rounded-md bg-slate-100 p-0.5 text-xs">
                  {(["pdf", "text"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTab(t)}
                      className={`rounded px-2.5 py-1 ${tab === t ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-500"}`}
                    >
                      {t === "pdf" ? "PDF" : "Parsed text (what the AI reads)"}
                    </button>
                  ))}
                </div>
                <a href={`/api/resume/${id}?download=1`} className="btn-secondary btn-sm">
                  Download
                </a>
                <a href={`/api/resume/${id}`} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">
                  New tab ↗
                </a>
                <button type="button" className="btn-secondary btn-sm" onClick={() => setOpen(false)} aria-label="Close">
                  ✕
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 bg-slate-100">
              {tab === "pdf" ? (
                <PdfPages url={`/api/resume/${id}`} />
              ) : (
                <pre className="h-full overflow-auto whitespace-pre-wrap bg-white p-5 font-sans text-sm leading-relaxed text-slate-700">
                  {text || "(No text could be extracted from this PDF. It may be a scanned image, so AI matching will be less accurate.)"}
                </pre>
              )}
            </div>
          </div>
        </div>
        </Portal>
      )}
    </>
  );
}

/* ---------- Sidebar nav ---------- */

const NAV = [
  { href: "/", label: "Dashboard", icon: "▦" },
  { href: "/jobs", label: "Jobs", icon: "⌕" },
  { href: "/applications", label: "Applications", icon: "✉" },
  { href: "/profile", label: "Profile & Resume", icon: "☺" },
  { href: "/templates", label: "Mail Templates", icon: "✎" },
  { href: "/settings", label: "Settings", icon: "⚙" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="flex flex-row gap-1 overflow-x-auto md:flex-col">
      {NAV.map((n) => {
        const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            className={`flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-sm transition ${
              active ? "bg-white/10 font-medium text-white" : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
            }`}
          >
            <span className="w-4 text-center opacity-80">{n.icon}</span>
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}

/* ---------- Mail preview (what will be sent for a job) ---------- */

type Preview = { subject: string; body: string; template: string; resume: string };

export function MailPreview({ load }: { load: () => Promise<ActionResult> }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [res, setRes] = useState<ActionResult>(null);
  return (
    <>
      <button
        type="button"
        className="btn-secondary btn-sm"
        onClick={() => {
          setOpen(true);
          start(async () => setRes(await load()));
        }}
      >
        Preview
      </button>
      {open && (
        <Portal>
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setOpen(false)}>
          <div className="card max-h-[85vh] w-full max-w-2xl overflow-auto p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Mail preview</h3>
              <button className="btn-secondary btn-sm" onClick={() => setOpen(false)}>
                Close
              </button>
            </div>
            {pending && <p className="text-sm text-slate-400">Loading…</p>}
            {res && !res.ok && <p className="text-sm text-red-600">{res.message}</p>}
            {res?.ok && res.data ? (
              <div className="space-y-3 text-sm">
                <div className="text-xs text-slate-500">
                  Template: <b>{(res.data as Preview).template}</b> · Resume: <b>{(res.data as Preview).resume}</b>
                </div>
                <div>
                  <span className="label">Subject</span>
                  <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">{(res.data as Preview).subject}</div>
                </div>
                <div>
                  <span className="label">Body</span>
                  <pre className="whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 px-3 py-2 font-sans">{(res.data as Preview).body}</pre>
                </div>
              </div>
            ) : null}
          </div>
        </div>
        </Portal>
      )}
    </>
  );
}

/* ---------- Status dropdown (applications) ---------- */

export function StatusSelect({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => Promise<ActionResult> }) {
  const [pending, start] = useTransition();
  const [v, setV] = useState(value);
  return (
    <select
      className="rounded border border-slate-300 bg-white px-1.5 py-1 text-xs"
      value={v}
      disabled={pending}
      onChange={(e) => {
        const nv = e.target.value;
        setV(nv);
        start(async () => {
          await onChange(nv);
        });
      }}
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

/* ---------- Insert placeholders in the template editor ---------- */

export function PlaceholderChips({ items, targetId }: { items: { key: string; desc: string }[]; targetId: string }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((p) => (
        <button
          key={p.key}
          type="button"
          title={p.desc}
          className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 hover:border-indigo-300 hover:text-indigo-700"
          onClick={() => {
            const el = document.getElementById(targetId) as HTMLTextAreaElement | null;
            if (!el) return;
            const token = `{${p.key}}`;
            const s = el.selectionStart ?? el.value.length;
            const e = el.selectionEnd ?? el.value.length;
            el.setRangeText(token, s, e, "end");
            el.focus();
          }}
        >
          {`{${p.key}}`}
        </button>
      ))}
    </div>
  );
}
