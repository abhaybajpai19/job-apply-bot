import { Suspense } from "react";
import { login } from "../actions";
import { ActionForm } from "@/components/client";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-sm p-6">
        <h1 className="text-lg font-semibold">Job Apply Bot</h1>
        <p className="mb-5 mt-1 text-sm text-slate-500">Log in with the ADMIN_PASSWORD from .env</p>
        <Suspense fallback={null}>
          <LoginForm searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function LoginForm({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "/";
  return (
    <ActionForm action={login} submitLabel="Login" submitClassName="btn-primary w-full">
      <input type="hidden" name="next" value={next} />
      <label className="label" htmlFor="password">
        Password
      </label>
      <input id="password" name="password" type="password" className="input" autoFocus required />
    </ActionForm>
  );
}
