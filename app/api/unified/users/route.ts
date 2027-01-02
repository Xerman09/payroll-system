import { NextRequest, NextResponse } from "next/server";
import { COMPANIES, CompanyConfig } from "@/lib/companies";
import { buildForwardHeaders, joinUrl } from "@/lib/api-helper";
import type { Department, Employee, EmploymentStatus } from "@/modules/employees/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toNum(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function isTruthyFlag(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === "object") {
    const dataObj = (v as Record<string, unknown>)?.data;
    const d0 = Array.isArray(dataObj) ? dataObj[0] : undefined;
    return d0 === 1 || d0 === "1" || d0 === true;
  }
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v === 1;
  if (typeof v === "string") return v.trim() === "1" || v.trim().toLowerCase() === "true";
  return false;
}

function pickArray(payload: unknown): Record<string, unknown>[] {
  if (payload && typeof payload === "object" && "data" in payload) {
    const d = (payload as Record<string, unknown>).data;
    if (Array.isArray(d)) return d as Record<string, unknown>[];
  }
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  return [];
}

export interface UnifiedUserRow {
  row_key: string;
  company_id: string;
  company_name: string;
  company_color: string;
  user_id: number;
  full_name: string;
  department_name: string;
  status_name: string;
  is_inactive: boolean;
  is_read_only: boolean;
  employee: Employee;
}

export interface UnifiedUsersCompanyMeta {
  company_id: string;
  company_name: string;
  company_color: string;
  ok: boolean;
  user_count: number;
  is_read_only: boolean;
  departments: Department[];
  employment_statuses: EmploymentStatus[];
  error: string | null;
}

export interface UnifiedUsersResponse {
  generated_at: string;
  summary: {
    total_users: number;
    active_users: number;
    inactive_users: number;
    online_companies: number;
    total_companies: number;
  };
  companies: UnifiedUsersCompanyMeta[];
  rows: UnifiedUserRow[];
}

async function fetchCompanyUsers(company: CompanyConfig, req: NextRequest) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const headers = buildForwardHeaders(req, company, { forceServiceToken: true });

    const [resUsers, resDepts, resStatuses, resReadOnly] = await Promise.all([
      fetch(
        joinUrl(company.apiBase, "/items/user?limit=3000&sort=user_lname,user_fname"),
        { headers, cache: "no-store", signal: controller.signal }
      ),
      fetch(
        joinUrl(
          company.apiBase,
          "/items/department?limit=500&sort=department_name&fields=department_id,department_name,is_delete"
        ),
        { headers, cache: "no-store", signal: controller.signal }
      ).catch(() => null),
      fetch(
        joinUrl(
          company.apiBase,
          "/items/employment_status?limit=200&fields=id,status_name"
        ),
        { headers, cache: "no-store", signal: controller.signal }
      ).catch(() => null),
      fetch(
        joinUrl(
          company.apiBase,
          "/items/general_setting?filter[setting_key][_eq]=payroll_employee_management_read_only&limit=1&fields=setting_value"
        ),
        { headers, cache: "no-store", signal: controller.signal }
      ).catch(() => null),
    ]);

    if (!resUsers.ok) {
      throw new Error(`Users API returned HTTP ${resUsers.status}`);
    }

    const [jUsers, jDepts, jStatuses, jReadOnly] = await Promise.all([
      resUsers.json().catch(() => null),
      resDepts && resDepts.ok ? resDepts.json().catch(() => null) : Promise.resolve(null),
      resStatuses && resStatuses.ok ? resStatuses.json().catch(() => null) : Promise.resolve(null),
      resReadOnly && resReadOnly.ok ? resReadOnly.json().catch(() => null) : Promise.resolve(null),
    ]);

    const rawUsers = pickArray(jUsers);
    const rawDepts = pickArray(jDepts);
    const rawStatuses = pickArray(jStatuses);
    const readOnlyRows = pickArray(jReadOnly);

    const readOnlyVal = String(readOnlyRows[0]?.setting_value ?? "").trim().toLowerCase();
    const isReadOnly = readOnlyVal === "1" || readOnlyVal === "true";

    const departments: Department[] = rawDepts
      .filter((d) => !isTruthyFlag(d.is_delete))
      .map((d) => ({
        department_id: toNum(d.department_id ?? d.id),
        department_name: String(d.department_name ?? d.name ?? "General").trim() || "General",
      }))
      .filter((d) => d.department_id > 0);

    const employmentStatuses: EmploymentStatus[] = rawStatuses
      .map((s) => ({
        id: toNum(s.id),
        status_name: String(s.status_name ?? "").trim(),
      }))
      .filter((s) => s.id > 0 && s.status_name !== "");

    const deptMap = new Map<number, string>();
    for (const d of departments) deptMap.set(d.department_id, d.department_name);

    const statusMap = new Map<number, string>();
    for (const s of employmentStatuses) statusMap.set(s.id, s.status_name);

    const rows: UnifiedUserRow[] = [];

    for (const u of rawUsers) {
      const uid = toNum(u.user_id ?? u.id);
      if (!uid) continue;

      const isInactive = isTruthyFlag(u.is_deleted);
      const fname = String(u.user_fname ?? "").trim();
      const mname = String(u.user_mname ?? "").trim();
      const lname = String(u.user_lname ?? "").trim();
      const firstMid = [fname, mname].filter(Boolean).join(" ");
      const fullName =
        lname && firstMid
          ? `${lname}, ${firstMid}`
          : lname || firstMid || `User #${uid}`;

      const deptId = toNum(u.user_department);
      const statusId = toNum(u.employment_status_id);

      const sanitizedRaw: Record<string, unknown> = { ...u, user_id: uid };
      delete sanitizedRaw.user_password;
      delete sanitizedRaw.hash_password;
      const safeEmployee = sanitizedRaw as unknown as Employee;

      rows.push({
        row_key: `${company.id}-${uid}`,
        company_id: company.id,
        company_name: company.name,
        company_color: company.color,
        user_id: uid,
        full_name: fullName,
        department_name: deptMap.get(deptId) || "Unassigned",
        status_name: statusMap.get(statusId) || "—",
        is_inactive: isInactive,
        is_read_only: isReadOnly,
        employee: safeEmployee,
      });
    }

    return {
      meta: {
        company_id: company.id,
        company_name: company.name,
        company_color: company.color,
        ok: true,
        user_count: rows.length,
        is_read_only: isReadOnly,
        departments,
        employment_statuses: employmentStatuses,
        error: null,
      } satisfies UnifiedUsersCompanyMeta,
      rows,
    };
  } catch (err) {
    return {
      meta: {
        company_id: company.id,
        company_name: company.name,
        company_color: company.color,
        ok: false,
        user_count: 0,
        is_read_only: false,
        departments: [] as Department[],
        employment_statuses: [] as EmploymentStatus[],
        error: err instanceof Error ? err.message : String(err),
      } satisfies UnifiedUsersCompanyMeta,
      rows: [] as UnifiedUserRow[],
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET(req: NextRequest) {
  try {
    const targetCompanies = COMPANIES.filter((c) => Boolean(c.apiBase));
    const results = await Promise.all(
      targetCompanies.map((company) => fetchCompanyUsers(company, req))
    );

    const companies = results.map((r) => r.meta);
    const rows = results.flatMap((r) => r.rows);

    rows.sort((a, b) => {
      const nameCmp = a.full_name.localeCompare(b.full_name, undefined, { sensitivity: "base" });
      if (nameCmp !== 0) return nameCmp;
      return a.company_name.localeCompare(b.company_name, undefined, { sensitivity: "base" });
    });

    const inactiveUsers = rows.filter((r) => r.is_inactive).length;

    const payload: UnifiedUsersResponse = {
      generated_at: new Date().toISOString(),
      summary: {
        total_users: rows.length,
        active_users: rows.length - inactiveUsers,
        inactive_users: inactiveUsers,
        online_companies: companies.filter((c) => c.ok).length,
        total_companies: companies.length,
      },
      companies,
      rows,
    };

    return NextResponse.json(payload);
  } catch (err) {
    console.error("Unified Users GET error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load unified users" },
      { status: 500 }
    );
  }
}
