// Run: node --experimental-test-module-mocks --import ./scripts/node-test-hooks.mjs --test app/api/auth/login/route.test.ts
// Directus and Next's request cookies are replaced by fakes; no server or network is used.
import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { hash } from "bcryptjs";
import { jwtVerify } from "jose";

const SECRET = "test-secret-for-the-session-cookie";
process.env.API_BASE_XII = "http://directus.test";
process.env.API_BASE_ID_XII = "xii";
process.env.API_DEPT_ID_XII = "2";
process.env.API_BASE_TOKEN_XII = "company-token";

mock.module("next/headers", {
  namedExports: { cookies: async () => ({ get: (name: string) => (name === "selected_company_id" ? { value: "xii" } : undefined) }) },
});

const originalFetch = globalThis.fetch;
let directusCalls = 0;
let POST: (req: Request) => Promise<Response>;

before(async () => {
  const passwordHash = await hash("correct-password", 4);
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    directusCalls += 1;
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("/items/user")) {
      return Response.json({ data: [{ user_id: 7, user_fname: "Test", user_lname: "User", user_email: "hr@example.test",
        hash_password: passwordHash, role: "USER", user_department: 2, user_position: "HR Officer" }] });
    }
    if (url.includes("/items/payroll_settings")) return Response.json({ data: [{ checker_id: 99, approver_id: 98 }] });
    return Response.json({ data: [] });
  }) as typeof fetch;
  ({ POST } = await import("./route"));
});

after(() => {
  globalThis.fetch = originalFetch;
});

beforeEach(() => {
  directusCalls = 0;
  process.env.JWT_SECRET = SECRET;
});

const signIn = (password = "correct-password") =>
  POST(new Request("http://localhost:3000/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "hr@example.test", password }),
  }));

function sessionCookie(res: Response) {
  return (res.headers.get("set-cookie") ?? "").split(/,(?=\s*\w+=)/).find((c) => c.trim().startsWith("payroll_session="));
}

test("a successful sign-in sets an httpOnly session cookie for the selected company", async () => {
  const res = await signIn();
  assert.equal(res.status, 200);
  const cookie = sessionCookie(res);
  assert.ok(cookie, "no payroll_session cookie was set");
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=lax/i);
  assert.match(cookie, /Path=\//);
  const token = cookie.split(";")[0].slice("payroll_session=".length);
  const { payload } = await jwtVerify(token, new TextEncoder().encode(SECRET));
  assert.equal(payload.company_id, "xii");
  assert.equal(payload.user_id, 7);
});

test("a wrong password sets no session cookie", async () => {
  const res = await signIn("wrong-password");
  assert.equal(res.status, 401);
  assert.equal(sessionCookie(res), undefined);
});

test("without JWT_SECRET sign-in is refused before Directus is asked", async () => {
  delete process.env.JWT_SECRET;
  const res = await signIn();
  assert.equal(res.status, 503);
  assert.equal(directusCalls, 0, "Directus was called although sign-in cannot work");
  assert.equal(sessionCookie(res), undefined);
});
