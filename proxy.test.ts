// Run: node --experimental-test-module-mocks --import ./scripts/node-test-hooks.mjs --test proxy.test.ts
// The proxy (Next.js's request gate) is called directly with hand-made requests; no server or network is used.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { NextRequest } from "next/server";
import { SignJWT } from "jose";

const SECRET = "test-secret-for-the-session-cookie";
process.env.JWT_SECRET = SECRET;

let proxy: (req: NextRequest) => Promise<Response> | Response;

before(async () => {
  ({ proxy } = await import("./proxy"));
});

async function sessionToken(opts: { secret?: string; company?: string; issuedSecondsAgo?: number; expiresInSeconds?: number } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const iat = now - (opts.issuedSecondsAgo ?? 30);
  return new SignJWT({ user_id: 7, user_email: "hr@example.test", role: "USER", company_id: opts.company ?? "xii" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(iat)
    .setExpirationTime(now + (opts.expiresInSeconds ?? 600))
    .sign(new TextEncoder().encode(opts.secret ?? SECRET));
}

function request(path: string, cookies: Record<string, string> = {}, method = "GET") {
  const cookie = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ");
  return new NextRequest(new URL(path, "http://localhost:3000"), { method, headers: cookie ? { cookie } : undefined });
}

const signedIn = async (extra: Parameters<typeof sessionToken>[0] = {}) =>
  ({ payroll_session: await sessionToken(extra), selected_company_id: "xii" });
const passedThrough = (res: Response) => res.headers.get("x-middleware-next") === "1";

test("an /api route without a session cookie is refused with 401", async () => {
  const res = await proxy(request("/api/employees?path=/items/user", { selected_company_id: "xii" }));
  assert.equal(passedThrough(res), false, "request was let through to the route");
  assert.equal(res.status, 401);
});

test("an /api route with a valid session is let through", async () => {
  const res = await proxy(request("/api/payroll-run?resource=payroll_run", await signedIn()));
  assert.equal(passedThrough(res), true);
});

test("a token signed with the old public fallback secret is refused", async () => {
  const forged = await signedIn({ secret: "payroll_system_default_secret_key_2026" });
  const res = await proxy(request("/api/payroll-run?resource=payroll_run", forged));
  assert.equal(passedThrough(res), false, "request was let through to the route");
  assert.equal(res.status, 401);
});

test("an expired session is refused with 401", async () => {
  const res = await proxy(request("/api/payroll-run", await signedIn({ issuedSecondsAgo: 1200, expiresInSeconds: -60 })));
  assert.equal(passedThrough(res), false, "request was let through to the route");
  assert.equal(res.status, 401);
});

test("a session for one company is refused for another company", async () => {
  const cookies = { ...(await signedIn({ company: "xii" })), selected_company_id: "iii" };
  const res = await proxy(request("/api/payroll-run", cookies));
  assert.equal(passedThrough(res), false, "request was let through to the route");
  assert.equal(res.status, 401);
});

test("a session older than five minutes is renewed for another fifteen (sliding session)", async () => {
  const res = await proxy(request("/api/payroll-run", await signedIn({ issuedSecondsAgo: 400, expiresInSeconds: 500 })));
  assert.equal(passedThrough(res), true);
  assert.match(res.headers.get("set-cookie") ?? "", /payroll_session=[^;]+;.*HttpOnly/i, "renewed session not saved");
});

test("a fresh session is not renewed on every request", async () => {
  const res = await proxy(request("/api/payroll-run", await signedIn({ issuedSecondsAgo: 30 })));
  assert.equal(passedThrough(res), true);
  assert.doesNotMatch(res.headers.get("set-cookie") ?? "", /payroll_session=/);
});

for (const path of ["/api/auth/login", "/api/auth/logout", "/api/entities", "/api/companies"]) {
  test(`${path} stays open without a session`, async () => {
    const res = await proxy(request(path, {}, "POST"));
    assert.equal(passedThrough(res), true);
  });
}

test("a signed-in proxy call to a Directus area outside the Payroll tables is refused with 403", async () => {
  const res = await proxy(request(`/api/employees?path=${encodeURIComponent("/users")}`, await signedIn()));
  assert.equal(passedThrough(res), false, "request was let through to the route");
  assert.equal(res.status, 403);
});

test("a signed-in proxy call to a Payroll table is let through", async () => {
  const res = await proxy(request(`/api/employees?path=${encodeURIComponent("/items/user?limit=1")}`, await signedIn()));
  assert.equal(passedThrough(res), true);
});

test("a page without a session is sent to the sign-in page", async () => {
  const res = await proxy(request("/dashboard", { selected_company_id: "xii" }));
  assert.equal(res.status, 307);
  assert.match(res.headers.get("location") ?? "", /\/auth\/login/);
});

test("a page with a valid session loads", async () => {
  const res = await proxy(request("/dashboard", await signedIn()));
  assert.equal(passedThrough(res), true);
});

for (const path of ["/", "/portal", "/auth/login"]) {
  test(`the public page ${path} loads without a session`, async () => {
    const res = await proxy(request(path));
    assert.equal(passedThrough(res), true);
  });
}

test("without JWT_SECRET nothing is let through, even with a cookie", async () => {
  const cookies = await signedIn();
  delete process.env.JWT_SECRET;
  try {
    const res = await proxy(request("/api/payroll-run", cookies));
    assert.equal(passedThrough(res), false, "request was let through to the route");
    assert.equal(res.status, 401);
  } finally {
    process.env.JWT_SECRET = SECRET;
  }
});
