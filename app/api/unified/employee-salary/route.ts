import { NextRequest, NextResponse } from "next/server";
import { COMPANIES, CompanyConfig } from "@/lib/companies";
import { buildForwardHeaders } from "@/lib/api-helper";
import { decryptNumber } from "@/lib/encryption";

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

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

export type UnifiedEmployeeSalaryRow = {
  row_key: string;
  company_id: string;
  company_name: string;
  user_id: number;
  employee_name: string;
  department_name: string;
  position: string;
  date_of_hire: string | null;
  is_active: boolean;
  payment_method: "BANK" | "CASH";
  working_days_per_month: number;
  daily_rate: number;
  monthly_rate: number;
  semi_monthly_rate: number;
  rate_source: "WAGE_PROFILE" | "LATEST_PAYROLL" | "NONE";
};

async function fetchCompanySalaries(company: CompanyConfig, req: NextRequest) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const headers = buildForwardHeaders(req, company, { forceServiceToken: true });

    const [resUsers, resDepts, resWages] = await Promise.all([
      fetch(
        joinUrl(
          company.apiBase,
          "/items/user?limit=3000&fields=user_id,user_fname,user_mname,user_lname,user_department,user_position,user_dateOfHire,is_deleted,is_employee",
        ),
        { headers, cache: "no-store", signal: controller.signal },
      ),
      fetch(
        joinUrl(company.apiBase, "/items/department?limit=500&fields=department_id,department_name"),
        { headers, cache: "no-store", signal: controller.signal },
      ),
      fetch(
        joinUrl(
          company.apiBase,
          "/items/user_wage_management?limit=3000&fields=id,user_id,monthly_rate,daily_wage,encrypted_daily_wage,working_days_per_month,isCard",
        ),
        { headers, cache: "no-store", signal: controller.signal },
      ),
    ]);

    if (!resUsers.ok) {
      throw new Error(`Users API returned HTTP ${resUsers.status}`);
    }

    const [jUsers, jDepts, jWages] = await Promise.all([
      resUsers.json().catch(() => null),
      resDepts.ok ? resDepts.json().catch(() => null) : Promise.resolve(null),
      resWages.ok ? resWages.json().catch(() => null) : Promise.resolve(null),
    ]);

    const users = pickArray(jUsers);
    const depts = pickArray(jDepts);
    const wages = pickArray(jWages);

    const deptMap = new Map<number, string>();
    for (const d of depts) {
      const id = toNum(d.department_id ?? d.id);
      if (id) deptMap.set(id, String(d.department_name ?? d.name ?? "General").trim() || "General");
    }

    // Parse wages with per-company decryption short-circuit
    const wageMap = new Map<
      number,
      { monthly: number; daily: number; workingDays: number; payment: "BANK" | "CASH" }
    >();
    let decryptionDisabled = false;
    let needsFallbackCount = 0;

    for (const w of wages) {
      const uid = toNum(w.user_id);
      if (!uid) continue;

      const monthly = toNum(w.monthly_rate);
      let daily = toNum(w.daily_wage);
      const workingDays = toNum(w.working_days_per_month) || 26;

      if (
        !decryptionDisabled &&
        monthly <= 0 &&
        daily <= 0 &&
        w.encrypted_daily_wage &&
        typeof w.encrypted_daily_wage === "string"
      ) {
        const dec = decryptNumber(w.encrypted_daily_wage);
        if (dec > 0) {
          daily = dec;
        } else {
          decryptionDisabled = true;
        }
      }

      if (monthly <= 0 && daily <= 0) {
        needsFallbackCount++;
      }

      const isCard = w.isCard;
      const payment: "BANK" | "CASH" =
        isCard === 0 || isCard === false || isCard === "0" ? "CASH" : "BANK";

      wageMap.set(uid, { monthly, daily, workingDays, payment });
    }

    // Fallback to latest posted payroll_run_employee rates ONLY if some users lack plain rates
    const latestRunRateMap = new Map<number, { daily: number; monthly: number }>();
    if (needsFallbackCount > 0 || wages.length === 0) {
      try {
        const resRuns = await fetch(
          joinUrl(
            company.apiBase,
            "/items/payroll_run_employee?limit=3000&sort=-cutoff_end,-id&filter[payroll_run_id][status][_eq]=POSTED&fields=user_id,daily_rate,monthly_rate",
          ),
          { headers, cache: "no-store", signal: controller.signal },
        );
        if (resRuns.ok) {
          const jRuns = await resRuns.json().catch(() => null);
          for (const r of pickArray(jRuns)) {
            const uid = toNum(r.user_id);
            if (!uid || latestRunRateMap.has(uid)) continue;
            const d = toNum(r.daily_rate);
            const m = toNum(r.monthly_rate);
            if (d > 0 || m > 0) {
              latestRunRateMap.set(uid, { daily: d, monthly: m });
            }
          }
        }
      } catch {
        // Ignore fallback failure
      }
    }

    const rows: UnifiedEmployeeSalaryRow[] = [];

    for (const u of users) {
      const uid = toNum(u.user_id ?? u.id);
      if (!uid) continue;

      // Skip non-employee system accounts if they also have no wage profile
      const hasWageProfile = wageMap.has(uid);
      const isEmployee = u.is_employee === undefined ? true : isTruthyFlag(u.is_employee);
      if (!isEmployee && !hasWageProfile) continue;

      const isDeleted = isTruthyFlag(u.is_deleted);
      const isActive = !isDeleted;

      const fullName = [u.user_fname, u.user_mname, u.user_lname]
        .map((p) => String(p ?? "").trim())
        .filter(Boolean)
        .join(" ");

      const deptId = toNum(u.user_department);
      const deptName = deptMap.get(deptId) || "General";
      const position = String(u.user_position ?? "").trim() || "—";
      const dateOfHire = u.user_dateOfHire ? String(u.user_dateOfHire).trim() : null;

      const w = wageMap.get(uid);
      const workingDays = w?.workingDays || 26;
      let daily = w?.daily || 0;
      let monthly = w?.monthly || 0;
      let rateSource: UnifiedEmployeeSalaryRow["rate_source"] =
        daily > 0 || monthly > 0 ? "WAGE_PROFILE" : "NONE";

      if (daily <= 0 && monthly <= 0) {
        const fb = latestRunRateMap.get(uid);
        if (fb) {
          daily = fb.daily;
          monthly = fb.monthly;
          rateSource = "LATEST_PAYROLL";
        }
      }

      if (monthly <= 0 && daily > 0) {
        monthly = Math.round(daily * workingDays * 100) / 100;
      } else if (daily <= 0 && monthly > 0) {
        daily = Math.round((monthly / workingDays) * 100) / 100;
      }

      const semiMonthly = Math.round((monthly / 2) * 100) / 100;

      rows.push({
        row_key: `${company.id}-${uid}`,
        company_id: company.id,
        company_name: company.name,
        user_id: uid,
        employee_name: fullName || `Employee #${uid}`,
        department_name: deptName,
        position,
        date_of_hire: dateOfHire,
        is_active: isActive,
        payment_method: w?.payment || "CASH",
        working_days_per_month: workingDays,
        daily_rate: Math.round(daily * 100) / 100,
        monthly_rate: Math.round(monthly * 100) / 100,
        semi_monthly_rate: semiMonthly,
        rate_source: rateSource,
      });
    }

    rows.sort((a, b) => a.employee_name.localeCompare(b.employee_name));

    return {
      companyId: company.id,
      companyName: company.name,
      ok: true,
      error: null as string | null,
      rows,
    };
  } catch (err) {
    return {
      companyId: company.id,
      companyName: company.name,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      rows: [] as UnifiedEmployeeSalaryRow[],
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const companiesParam = searchParams.get("companies");
    const selectedIds = companiesParam
      ? new Set(companiesParam.split(",").map((s) => s.trim()).filter(Boolean))
      : null;

    const targetCompanies = COMPANIES.filter(
      (c) => Boolean(c.apiBase) && (!selectedIds || selectedIds.has(c.id)),
    );

    const results = await Promise.all(targetCompanies.map((c) => fetchCompanySalaries(c, req)));

    const allRows = results.flatMap((r) => r.rows);
    allRows.sort((a, b) => {
      const cmpComp = a.company_name.localeCompare(b.company_name);
      if (cmpComp !== 0) return cmpComp;
      return a.employee_name.localeCompare(b.employee_name);
    });

    return NextResponse.json({
      data: allRows,
      meta: {
        companies: COMPANIES.filter((c) => Boolean(c.apiBase)).map((c) => ({
          id: c.id,
          name: c.name,
        })),
        companyStatuses: results.map((r) => ({
          companyId: r.companyId,
          companyName: r.companyName,
          ok: r.ok,
          count: r.rows.length,
          error: r.error,
        })),
        totalRecords: allRows.length,
      },
    });
  } catch (error) {
    console.error("Unified Employee Salary API error:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch unified employee salaries",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}
