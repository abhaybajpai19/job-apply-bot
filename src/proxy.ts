import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, sessionToken, timingSafeEqualStr } from "@/lib/auth";

// Without login only /login, /api/cron and /api/ping are open (cron is protected by its own secret)
export async function proxy(request: NextRequest) {
  if (!process.env.ADMIN_PASSWORD) {
    return new NextResponse("ADMIN_PASSWORD env is not set. Add it to .env and restart the server.", { status: 500 });
  }
  const cookie = request.cookies.get(SESSION_COOKIE)?.value ?? "";
  if (cookie && timingSafeEqualStr(cookie, await sessionToken())) return NextResponse.next();

  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL("/login", request.url);
  url.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!login|api/cron|api/ping|_next/static|_next/image|favicon.ico|pdf\\.worker\\.min\\.mjs).*)"],
};
