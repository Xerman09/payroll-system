import { NextRequest, NextResponse } from "next/server";
import {
  RENEW_AFTER_SECONDS,
  SESSION_COOKIE,
  isHttpsRequest,
  sessionCookieOptions,
  sessionSecret,
  signSession,
  verifySession,
} from "@/lib/session";
import { isAllowedProxyPath } from "@/lib/proxy-paths";

/** API routes used before there is a session; they return no payroll data. */
const OPEN_API_ROUTES = ["/api/auth/login", "/api/auth/logout", "/api/entities", "/api/companies"];
/** Pages that load without a session: the landing page, the company portal and the sign-in page. */
const PUBLIC_PAGES = ["/", "/portal", "/auth/login"];

/**
 * Every API route and page needs a valid session cookie for the selected company, except the open ones above.
 * Proxy routes may only reach the Payroll tables. A session older than RENEW_AFTER_SECONDS is re-issued.
 */
export async function proxy(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const page = pathname.replace(/\/+$/, "") || "/";

  if (isApi ? OPEN_API_ROUTES.some((p) => pathname === p || pathname.startsWith(`${p}/`)) : PUBLIC_PAGES.includes(page)) {
    return NextResponse.next();
  }

  const refuse = () =>
    isApi
      ? NextResponse.json({ status: "error", message: "Not signed in." }, { status: 401 })
      : NextResponse.redirect(new URL("/auth/login", req.url));

  const secret = sessionSecret();
  if (!secret) {
    console.error("[Proxy] JWT_SECRET is not set, so no session can be checked; refusing the request.");
    return refuse();
  }

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySession(token, secret) : null;
  const selectedCompany = req.cookies.get("selected_company_id")?.value;
  if (!session || !selectedCompany || session.company_id !== selectedCompany) return refuse();

  if (isApi && searchParams.has("path") && !isAllowedProxyPath(searchParams.get("path") ?? "")) {
    return NextResponse.json({ status: "error", message: "This Directus path is not available through Payroll." }, { status: 403 });
  }

  const res = NextResponse.next();
  const ageSeconds = Math.floor(Date.now() / 1000) - Number(session.iat ?? 0);
  if (ageSeconds > RENEW_AFTER_SECONDS) {
    const claims = Object.fromEntries(Object.entries(session).filter(([key]) => key !== "iat" && key !== "exp"));
    res.cookies.set(SESSION_COOKIE, await signSession(claims, secret), sessionCookieOptions(isHttpsRequest(req)));
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|css|js|map|txt|woff2?)$).*)"],
};
