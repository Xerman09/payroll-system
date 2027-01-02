import { NextRequest, NextResponse } from "next/server";
import { COMPANIES, CompanyConfig } from "@/lib/companies";
import { buildForwardHeaders, joinUrl } from "@/lib/api-helper";
import { decryptNumber } from "@/lib/encryption";
import {
  PAYROLL_EXCLUDED_DEPARTMENTS_KEY,
  parseExcludedDepartmentIds,
} from "@/lib/payroll-departments";
import { computeAnnualWorkingDays } from "@/lib/working-days";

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

function formatLastFirstMiddle(
  lname: unknown,
  fname: unknown,
  mname: unknown,
  fallbackId: number
): string {
  const last = String(lname ?? "").trim();
  const first = String(fname ?? "").trim();
  const middle = String(mname ?? "").trim();

  const firstAndMiddle = [first, middle].filter(Boolean).join(" ");
  if (last && firstAndMiddle) return `${last}, ${firstAndMiddle}`;
  if (last) return last;
  if (firstAndMiddle) return firstAndMiddle;
  return `Employee #${fallbackId}`;
}

export interface PayrollRunV2HoldRecord {
  reason: string;
  held_at: string;
  held_by?: string | null;
}

export interface PayrollRunV2CutoffOption {
  key: string;
  start_date: string;
  end_date: string;
  cutoff_type: string | null;
  payout_date: string | null;
  month: number | null;
  year: number | null;
  company_cutoff_ids: Record<string, number>;
}

export interface PayrollRunV2EmployeeRow {
  row_key: string;
  company_id: string;
  company_name: string;
  company_color: string;
  user_id: number;
  last_name: string;
  first_name: string;
  middle_name: string;
  employee_name: string;
  department_id: number;
  department_name: string;
  position: string;
  monthly_salary: number;
  cutoff_rate: number;
  daily_rate: number;
  hourly_rate: number;
  annual_working_days: number;
  working_days_per_month: number;
  payment_method: "BANK" | "CASH";
  rate_source: "WAGE_PROFILE" | "LATEST_PAYROLL" | "NONE";
  on_hold: boolean;
  hold_reason: string | null;
  held_at: string | null;
  held_by: string | null;
}

export interface PayrollRunV2CompanyStatus {
  company_id: string;
  company_name: string;
  company_color: string;
  ok: boolean;
  employee_count: number;
  error: string | null;
}

export interface PayrollRunV2EmployeesResponse {
  generated_at: string;
  selected_cutoff_key: string | null;
  cutoffs: PayrollRunV2CutoffOption[];
  summary: {
    total_employees: number;
    active_employees: number;
    on_hold_count: number;
    online_companies: number;
    total_companies: number;
    total_monthly_salary: number;
    active_monthly_salary: number;
  };
  companies: PayrollRunV2CompanyStatus[];
  rows: PayrollRunV2EmployeeRow[];
}

function parseHoldMap(raw: unknown): Record<string, PayrollRunV2HoldRecord> {
  if (!raw) return {};
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, PayrollRunV2HoldRecord>;
    }
  } catch {
    // ignore malformed json
  }
  return {};
}

async function fetchCompanyData(
  company: CompanyConfig,
  req: NextRequest,
  requestedCutoffKey: string | null
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const headers = buildForwardHeaders(req, company, { forceServiceToken: true });

    const [resUsers, resDepts, resWages, resCutoffs, resPostedRuns, resSettings] = await Promise.all([
      fetch(
        joinUrl(
          company.apiBase,
          "/items/user?limit=3000&fields=user_id,user_fname,user_mname,user_lname,user_department,user_position,is_deleted,is_employee"
        ),
        { headers, cache: "no-store", signal: controller.signal }
      ),
      fetch(
        joinUrl(
          company.apiBase,
          "/items/department?limit=500&fields=department_id,department_name,is_delete"
        ),
        { headers, cache: "no-store", signal: controller.signal }
      ),
      fetch(
        joinUrl(
          company.apiBase,
          "/items/user_wage_management?limit=3000&fields=id,user_id,monthly_rate,daily_wage,encrypted_daily_wage,working_days_per_month,isCard"
        ),
        { headers, cache: "no-store", signal: controller.signal }
      ),
      fetch(
        joinUrl(
          company.apiBase,
          "/items/cutoff_settings?sort=-start_date&limit=30&fields=id,start_date,end_date,cutoff_type,payout_date,month,year,period_status"
        ),
        { headers, cache: "no-store", signal: controller.signal }
      ).catch(() => null),
      fetch(
        joinUrl(
          company.apiBase,
          "/items/payroll_run?filter[status][_eq]=POSTED&sort=-created_at&limit=500&fields=id,cutoff_id,cutoff_start,cutoff_end,department_id,status"
        ),
        { headers, cache: "no-store", signal: controller.signal }
      ).catch(() => null),
      fetch(
        joinUrl(
          company.apiBase,
          "/items/general_setting?limit=250&filter[setting_key][_starts_with]=payroll_&fields=setting_key,setting_value"
        ),
        { headers, cache: "no-store", signal: controller.signal }
      ).catch(() => null),
    ]);

    if (!resUsers.ok) {
      throw new Error(`Users API returned HTTP ${resUsers.status}`);
    }

    const [jUsers, jDepts, jWages, jCutoffs, jPostedRuns, jSettings] = await Promise.all([
      resUsers.json().catch(() => null),
      resDepts.ok ? resDepts.json().catch(() => null) : Promise.resolve(null),
      resWages.ok ? resWages.json().catch(() => null) : Promise.resolve(null),
      resCutoffs && resCutoffs.ok ? resCutoffs.json().catch(() => null) : Promise.resolve(null),
      resPostedRuns && resPostedRuns.ok
        ? resPostedRuns.json().catch(() => null)
        : Promise.resolve(null),
      resSettings && resSettings.ok ? resSettings.json().catch(() => null) : Promise.resolve(null),
    ]);

    const users = pickArray(jUsers);
    const depts = pickArray(jDepts);
    const wages = pickArray(jWages);
    const rawCutoffs = pickArray(jCutoffs);
    const postedRuns = pickArray(jPostedRuns);
    const settingsRows = pickArray(jSettings);

    const settingsMap = new Map<string, string>();
    for (const s of settingsRows) {
      const k = String(s.setting_key ?? "").trim();
      if (k) settingsMap.set(k, String(s.setting_value ?? ""));
    }

    const excludedDeptIds = parseExcludedDepartmentIds(
      settingsMap.get(PAYROLL_EXCLUDED_DEPARTMENTS_KEY)
    );

    const configuredAnnualDays = toNum(settingsMap.get("payroll_annual_working_days"));
    const annualWorkingDays =
      configuredAnnualDays > 0
        ? configuredAnnualDays
        : computeAnnualWorkingDays(
            settingsMap.get("payroll_working_days_year"),
            settingsMap.get("payroll_workweek_days")
          ).totalWorkingDays;

    const deptMap = new Map<number, string>();
    const activePayrollDeptIds = new Set<number>();
    for (const d of depts) {
      const id = toNum(d.department_id ?? d.id);
      if (!id) continue;
      deptMap.set(id, String(d.department_name ?? d.name ?? "General").trim() || "General");
      if (!isTruthyFlag(d.is_delete) && !excludedDeptIds.has(id)) {
        activePayrollDeptIds.add(id);
      }
    }

    const companyCutoffs = rawCutoffs
      .map((c) => {
        const start = c.start_date ? String(c.start_date).slice(0, 10) : "";
        const end = c.end_date ? String(c.end_date).slice(0, 10) : "";
        const id = toNum(c.id);
        if (!start || !end || !id) return null;

        const periodStatus = String(c.period_status ?? "").trim().toUpperCase();
        const isClosed = periodStatus === "CLOSED" || periodStatus === "POSTED";

        const matchingPostedRuns = postedRuns.filter((r) => {
          const rCutoffId = toNum(r.cutoff_id);
          if (rCutoffId > 0 && rCutoffId === id) return true;
          const rStart = r.cutoff_start ? String(r.cutoff_start).slice(0, 10) : "";
          const rEnd = r.cutoff_end ? String(r.cutoff_end).slice(0, 10) : "";
          return Boolean(rStart && rEnd && rStart === start && rEnd === end);
        });

        const isConsolidatedPosted = matchingPostedRuns.some(
          (r) =>
            r.department_id == null ||
            r.department_id === "" ||
            String(r.department_id).toUpperCase() === "ALL" ||
            toNum(r.department_id) === 0
        );

        const postedDeptIds = new Set<number>();
        for (const r of matchingPostedRuns) {
          const deptId = toNum(r.department_id);
          if (deptId > 0) postedDeptIds.add(deptId);
        }

        const isAllPayrollDeptsPosted =
          activePayrollDeptIds.size > 0 &&
          Array.from(activePayrollDeptIds).every((deptId) => postedDeptIds.has(deptId));

        const isDoneOrPosted = isClosed || isConsolidatedPosted || isAllPayrollDeptsPosted;

        return {
          key: `${start}_${end}`,
          id,
          start_date: start,
          end_date: end,
          cutoff_type: c.cutoff_type ? String(c.cutoff_type) : null,
          payout_date: c.payout_date ? String(c.payout_date).slice(0, 10) : null,
          month: c.month != null ? toNum(c.month) : null,
          year: c.year != null ? toNum(c.year) : null,
          is_done_or_posted: isDoneOrPosted,
        };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);

    // Map all saved V2 hold maps by cutoff key for this company
    const holdsByCutoffKey: Record<string, Record<string, PayrollRunV2HoldRecord>> = {};
    for (const [k, v] of settingsMap.entries()) {
      if (k.startsWith("payroll_v2_holds_")) {
        const ck = k.slice("payroll_v2_holds_".length);
        holdsByCutoffKey[ck] = parseHoldMap(v);
      }
    }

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

    const latestRunRateMap = new Map<number, { daily: number; monthly: number }>();
    if (needsFallbackCount > 0 || wages.length === 0) {
      try {
        const resRuns = await fetch(
          joinUrl(
            company.apiBase,
            "/items/payroll_run_employee?limit=3000&sort=-cutoff_end,-id&filter[payroll_run_id][status][_eq]=POSTED&fields=user_id,daily_rate,monthly_rate"
          ),
          { headers, cache: "no-store", signal: controller.signal }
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
        // Ignore fallback error
      }
    }

    const rows: Omit<PayrollRunV2EmployeeRow, "on_hold" | "hold_reason" | "held_at" | "held_by">[] =
      [];

    for (const u of users) {
      const uid = toNum(u.user_id ?? u.id);
      if (!uid) continue;

      if (isTruthyFlag(u.is_deleted)) continue;

      const hasWageProfile = wageMap.has(uid);
      const isEmployee = u.is_employee === undefined ? true : isTruthyFlag(u.is_employee);
      if (!isEmployee && !hasWageProfile) continue;

      const deptId = toNum(u.user_department);
      if (deptId > 0 && excludedDeptIds.has(deptId)) continue;

      const lastName = String(u.user_lname ?? "").trim();
      const firstName = String(u.user_fname ?? "").trim();
      const middleName = String(u.user_mname ?? "").trim();
      const employeeName = formatLastFirstMiddle(lastName, firstName, middleName, uid);

      const deptName = deptMap.get(deptId) || "General";
      const position = String(u.user_position ?? "").trim() || "—";

      const w = wageMap.get(uid);
      const workingDays = w?.workingDays || 26;
      let daily = w?.daily || 0;
      let monthly = w?.monthly || 0;
      let rateSource: PayrollRunV2EmployeeRow["rate_source"] =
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
      }

      const monthlyRounded = Math.round(monthly * 100) / 100;
      const cutoffRate = Math.round((monthlyRounded / 2) * 100) / 100;
      const computedDailyRate =
        monthlyRounded > 0 && annualWorkingDays > 0
          ? Math.round(((monthlyRounded * 12) / annualWorkingDays) * 100) / 100
          : Math.round(daily * 100) / 100;
      const hourlyRate = Math.round((computedDailyRate / 8) * 100) / 100;

      rows.push({
        row_key: `${company.id}-${uid}`,
        company_id: company.id,
        company_name: company.name,
        company_color: company.color,
        user_id: uid,
        last_name: lastName,
        first_name: firstName,
        middle_name: middleName,
        employee_name: employeeName,
        department_id: deptId,
        department_name: deptName,
        position,
        monthly_salary: monthlyRounded,
        cutoff_rate: cutoffRate,
        daily_rate: computedDailyRate,
        hourly_rate: hourlyRate,
        annual_working_days: annualWorkingDays,
        working_days_per_month: workingDays,
        payment_method: w?.payment || "CASH",
        rate_source: rateSource,
      });
    }

    return {
      status: {
        company_id: company.id,
        company_name: company.name,
        company_color: company.color,
        ok: true,
        employee_count: rows.length,
        error: null,
      } satisfies PayrollRunV2CompanyStatus,
      cutoffs: companyCutoffs,
      holdsByCutoffKey,
      requestedCutoffKey,
      rows,
    };
  } catch (err) {
    return {
      status: {
        company_id: company.id,
        company_name: company.name,
        company_color: company.color,
        ok: false,
        employee_count: 0,
        error: err instanceof Error ? err.message : String(err),
      } satisfies PayrollRunV2CompanyStatus,
      cutoffs: [] as Array<{
        key: string;
        id: number;
        start_date: string;
        end_date: string;
        cutoff_type: string | null;
        payout_date: string | null;
        month: number | null;
        year: number | null;
        is_done_or_posted: boolean;
      }>,
      holdsByCutoffKey: {} as Record<string, Record<string, PayrollRunV2HoldRecord>>,
      requestedCutoffKey,
      rows: [] as Omit<
        PayrollRunV2EmployeeRow,
        "on_hold" | "hold_reason" | "held_at" | "held_by"
      >[],
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const requestedCutoffKey = searchParams.get("cutoff")?.trim() || null;

    const targetCompanies = COMPANIES.filter((c) => Boolean(c.apiBase));
    const results = await Promise.all(
      targetCompanies.map((company) => fetchCompanyData(company, req, requestedCutoffKey))
    );

    // Consolidate cutoffs across all companies by start_date_end_date,
    // excluding periods that are already closed or fully posted across companies
    const cutoffMap = new Map<
      string,
      PayrollRunV2CutoffOption & { hasOpenCompany: boolean }
    >();
    for (const res of results) {
      for (const c of res.cutoffs) {
        const existing = cutoffMap.get(c.key);
        if (existing) {
          existing.company_cutoff_ids[res.status.company_id] = c.id;
          if (!existing.cutoff_type && c.cutoff_type) existing.cutoff_type = c.cutoff_type;
          if (!existing.payout_date && c.payout_date) existing.payout_date = c.payout_date;
          if (!c.is_done_or_posted) existing.hasOpenCompany = true;
        } else {
          cutoffMap.set(c.key, {
            key: c.key,
            start_date: c.start_date,
            end_date: c.end_date,
            cutoff_type: c.cutoff_type,
            payout_date: c.payout_date,
            month: c.month,
            year: c.year,
            company_cutoff_ids: { [res.status.company_id]: c.id },
            hasOpenCompany: !c.is_done_or_posted,
          });
        }
      }
    }

    const cutoffs: PayrollRunV2CutoffOption[] = Array.from(cutoffMap.values())
      .filter((c) => c.hasOpenCompany)
      .map((c) => ({
        key: c.key,
        start_date: c.start_date,
        end_date: c.end_date,
        cutoff_type: c.cutoff_type,
        payout_date: c.payout_date,
        month: c.month,
        year: c.year,
        company_cutoff_ids: c.company_cutoff_ids,
      }))
      .sort((a, b) => b.start_date.localeCompare(a.start_date));

    const openCutoffKeys = new Set(cutoffs.map((c) => c.key));
    const selectedCutoffKey =
      requestedCutoffKey && openCutoffKeys.has(requestedCutoffKey)
        ? requestedCutoffKey
        : cutoffs[0]?.key ?? null;

    const companies = results.map((r) => r.status);
    const rows: PayrollRunV2EmployeeRow[] = results.flatMap((res) => {
      const holdMap =
        selectedCutoffKey && res.holdsByCutoffKey[selectedCutoffKey]
          ? res.holdsByCutoffKey[selectedCutoffKey]
          : {};
      return res.rows.map((row) => {
        const holdInfo = holdMap[String(row.user_id)];
        return {
          ...row,
          on_hold: Boolean(holdInfo),
          hold_reason: holdInfo?.reason ?? null,
          held_at: holdInfo?.held_at ?? null,
          held_by: holdInfo?.held_by ?? null,
        };
      });
    });

    // Sort globally by Last Name, First Name, Middle Name, then Company
    rows.sort((a, b) => {
      const nameCmp = a.employee_name.localeCompare(b.employee_name, undefined, {
        sensitivity: "base",
      });
      if (nameCmp !== 0) return nameCmp;
      return a.company_name.localeCompare(b.company_name, undefined, { sensitivity: "base" });
    });

    const onHoldCount = rows.filter((r) => r.on_hold).length;
    const totalMonthlySalary =
      Math.round(rows.reduce((sum, r) => sum + r.monthly_salary, 0) * 100) / 100;
    const activeMonthlySalary =
      Math.round(
        rows.filter((r) => !r.on_hold).reduce((sum, r) => sum + r.monthly_salary, 0) * 100
      ) / 100;

    const payload: PayrollRunV2EmployeesResponse = {
      generated_at: new Date().toISOString(),
      selected_cutoff_key: selectedCutoffKey,
      cutoffs,
      summary: {
        total_employees: rows.length,
        active_employees: rows.length - onHoldCount,
        on_hold_count: onHoldCount,
        online_companies: companies.filter((c) => c.ok).length,
        total_companies: companies.length,
        total_monthly_salary: totalMonthlySalary,
        active_monthly_salary: activeMonthlySalary,
      },
      companies,
      rows,
    };

    return NextResponse.json(payload);
  } catch (err) {
    console.error("Unified Payroll Run V2 GET error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load overall employee list" },
      { status: 500 }
    );
  }
}
