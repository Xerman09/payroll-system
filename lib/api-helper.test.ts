// Run: node --experimental-test-module-mocks --import ./scripts/node-test-hooks.mjs --test lib/api-helper.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildProxyUrl } from "./api-helper";

const BASE = "http://directus.test";
const proxied = (path: string) =>
  buildProxyUrl(`http://localhost:3000/api/employees?path=${encodeURIComponent(path)}&limit=5`, BASE);

for (const path of [
  "/items/user?fields=user_id,user_fname",
  "/items/payroll_run_employee/42",
  "/items/cutoff_settings",
  "/items/general_setting?filter[setting_key][_eq]=payroll_industry",
  "/files",
]) {
  test(`a Payroll path is still forwarded: ${path}`, () => {
    const url = new URL(proxied(path));
    assert.equal(url.origin, BASE);
    assert.equal(url.pathname, path.split("?")[0]);
    assert.equal(url.searchParams.get("limit"), "5");
  });
}

for (const path of [
  "/users",
  "/users/me",
  "/roles",
  "/permissions",
  "/settings",
  "/server/info",
  "/flows",
  "/items/directus_users",
  "/items/some_unknown_table",
  "/items/payroll_run/../../users",
  "/items/payroll_run/%2e%2e/%2e%2e/users",
  "",
]) {
  test(`a path outside the Payroll tables is refused: "${path}"`, () => {
    assert.throws(() => proxied(path), (error: Error) => error.name === "ProxyPathError",
      "the path was forwarded to Directus");
  });
}
