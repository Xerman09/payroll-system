// Run: node --experimental-test-module-mocks --import ./scripts/node-test-hooks.mjs --test app/api/auth/logout/route.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";

test("signing out clears the session cookie", async () => {
  const { POST } = await import("./route");
  const res = await POST();
  assert.equal(res.status, 200);
  const cookie = res.headers.get("set-cookie") ?? "";
  assert.match(cookie, /payroll_session=;/, "session cookie not cleared");
  assert.match(cookie, /(Max-Age=0|Expires=Thu, 01 Jan 1970)/i);
});
