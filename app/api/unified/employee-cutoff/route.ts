// app/api/unified/employee-cutoff/route.ts
import { NextRequest, NextResponse } from "next/server";
import { format } from "date-fns";
import { COMPANIES, CompanyConfig } from "@/lib/companies";
import { buildForwardHeaders, joinUrl, parseJsonSafe } from "@/lib/api-helper";
import type {
  AvailableCutoffPeriod,
  UnifiedCompanyStatus,
  UnifiedCutoffLineItem,
  UnifiedEmployeeCutoffGroup,
  UnifiedEmployeeCutoffResponse,
} from "@/modules/unified/employee-cutoff/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function round2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function toNum(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const n = Number(v.replace(/,/g, ""));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function isDeletedFlag(val: unknown): boolean {
  const inner =
    typeof val === "object" && val !== null && "data" in val
      ? (val as { data?: unknown[] }).data?.[0]
      : val;
  return inner === 1 || inner === true || inner === "1" || Number(inner) === 1;
}

function isLeaveManualText(text: string): boolean {
  if (!text) return false;
  return /leave/i.test(text) || /\b(vl|sl|sil|spl)\b/i.test(text);
}

/**
 * Extracts leave-related manual addition amounts from payroll_run_employee.breakdown_json.
 */
function extractManualLeavePay(breakdownRaw: unknown): number {
  if (!breakdownRaw) return 0;
  let obj: Record<string, unknown> | null = null;
  if (typeof breakdownRaw === "string") {
    try {
      obj = JSON.parse(breakdownRaw);
    } catch {
      return 0;
    }
  } else if (typeof breakdownRaw === "object") {
    obj = breakdownRaw as Record<string, unknown>;
  }
  if (!obj) return 0;

  const earnings = (obj.earnings ?? {}) as Record<string, unknown>;
  const manualItems = Array.isArray(earnings.manual_addition_items)
    ? (earnings.manual_addition_items as Record<string, unknown>[])
    : [];

  let sum = 0;
  for (const item of manualItems) {
    const desc = String(item.description ?? item.label ?? item.desc ?? item.code ?? "").trim();
    const cat = String(item.category ?? "").trim();
    if (isLeaveManualText(desc) || isLeaveManualText(cat)) {
      const amt = toNum(item.amount);
      if (amt > 0) sum += amt;
    }
  }
  return round2(sum);
}

function formatCutoffLabel(startStr: string, endStr: string, fallback?: string): string {
  try {
    if (startStr && endStr) {
      const s = startStr.slice(0, 10).split("-").map(Number);
      const e = endStr.slice(0, 10).split("-").map(Number);
      if (s.length === 3 && e.length === 3) {
        const sd = new Date(s[0], s[1] - 1, s[2]);
        const ed = new Date(e[0], e[1] - 1, e[2]);
        if (!isNaN(sd.getTime()) && !isNaN(ed.getTime())) {
          return `${format(sd, "MMM dd")} – ${format(ed, "MMM dd, yyyy")}`;
        }
      }
    }
  } catch {
    // fallback below
  }
  return fallback || `${startStr} – ${endStr}`;
}

interface FetchOpts {
  startDate: string;
  endDate: string;
  selectedCutoffSet: Set<string>;
  includeInactive: boolean;
}

async function fetchCompanyCutoffs(
  company: CompanyConfig,
  req: NextRequest,
  opts: FetchOpts
): Promise<{
  status: UnifiedCompanyStatus;
  cutoffsFound: AvailableCutoffPeriod[];
  employees: UnifiedEmployeeCutoffGroup[];
}> {
  try {
    const headers = buildForwardHeaders(req, company, { forceServiceToken: true });
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    const pathUsers =
      "/items/user?limit=1500&filter[is_employee][_eq]=1&fields=user_id,user_fname,user_mname,user_lname,user_department,user_dateOfHire,is_deleted";
    const pathDepts =
      "/items/department?limit=500&fields=department_id,department_name,is_delete";
    const pathRuns =
      "/items/payroll_run?limit=300&filter[status][_eq]=POSTED&sort=cutoff_start&fields=payroll_run_id,payroll_ref_no,status,cutoff_start,cutoff_end";
    const pathRunEmps =
      "/items/payroll_run_employee?limit=5000&filter[payroll_run_id][status][_eq]=POSTED&fields=id,payroll_run_id,user_id,cutoff_start,cutoff_end,cutoff_label,basic_pay,leave_amount,late_deduction,undertime_deduction,breakdown_json,on_hold";

    const [resUsers, resDepts, resRuns, resRunEmps] = await Promise.all([
      fetch(joinUrl(company.apiBase, pathUsers), { headers, cache: "no-store", signal: controller.signal }),
      fetch(joinUrl(company.apiBase, pathDepts), { headers, cache: "no-store", signal: controller.signal }),
      fetch(joinUrl(company.apiBase, pathRuns), { headers, cache: "no-store", signal: controller.signal }),
      fetch(joinUrl(company.apiBase, pathRunEmps), { headers, cache: "no-store", signal: controller.signal }),
    ]);

    clearTimeout(timeoutId);

    if (!resUsers.ok) {
      throw new Error(`Users API returned HTTP ${resUsers.status}`);
    }

    const [jUsers, jDepts, jRuns, jRunEmps] = await Promise.all([
      parseJsonSafe(resUsers),
      parseJsonSafe(resDepts),
      parseJsonSafe(resRuns),
      parseJsonSafe(resRunEmps),
    ]);

    const users: Record<string, unknown>[] = Array.isArray((jUsers as { data?: unknown })?.data)
      ? (jUsers as { data: Record<string, unknown>[] }).data
      : [];
    const depts: Record<string, unknown>[] = Array.isArray((jDepts as { data?: unknown })?.data)
      ? (jDepts as { data: Record<string, unknown>[] }).data
      : [];
    const runs: Record<string, unknown>[] = Array.isArray((jRuns as { data?: unknown })?.data)
      ? (jRuns as { data: Record<string, unknown>[] }).data
      : [];
    const runEmps: Record<string, unknown>[] = Array.isArray((jRunEmps as { data?: unknown })?.data)
      ? (jRunEmps as { data: Record<string, unknown>[] }).data
      : [];

    const deptMap = new Map<number, string>();
    for (const d of depts) {
      const id = toNum(d.department_id ?? d.id);
      if (id) deptMap.set(id, String(d.department_name ?? d.name ?? "General"));
    }

    const runMap = new Map<number, Record<string, unknown>>();
    for (const r of runs) {
      const rid = toNum(r.payroll_run_id ?? r.id);
      if (rid) runMap.set(rid, r);
    }

    // Track all unique cutoffs found in the requested date range
    const cutoffPeriodMap = new Map<string, AvailableCutoffPeriod>();
    const userCutoffMap = new Map<number, UnifiedCutoffLineItem[]>();

    for (const re of runEmps) {
      const uid = toNum(re.user_id);
      if (!uid) continue;
      if (isDeletedFlag(re.on_hold)) continue;

      const rid = toNum(re.payroll_run_id);
      const parent = runMap.get(rid);
      const cStart = re.cutoff_start
        ? String(re.cutoff_start).slice(0, 10)
        : parent?.cutoff_start
        ? String(parent.cutoff_start).slice(0, 10)
        : "";
      const cEnd = re.cutoff_end
        ? String(re.cutoff_end).slice(0, 10)
        : parent?.cutoff_end
        ? String(parent.cutoff_end).slice(0, 10)
        : "";

      if (!cStart && !cEnd) continue;
      const compareDate = cEnd || cStart;
      if (opts.startDate && compareDate < opts.startDate) continue;
      if (opts.endDate && (cStart || cEnd) > opts.endDate) continue;

      const cKey = `${cStart}_${cEnd}`;
      const cLabel = formatCutoffLabel(cStart, cEnd, re.cutoff_label ? String(re.cutoff_label) : undefined);

      if (!cutoffPeriodMap.has(cKey)) {
        cutoffPeriodMap.set(cKey, {
          cutoff_key: cKey,
          cutoff_start: cStart,
          cutoff_end: cEnd,
          cutoff_label: cLabel,
        });
      }

      // Apply specific cutoff filter if user selected specific cutoffs
      if (opts.selectedCutoffSet.size > 0 && !opts.selectedCutoffSet.has(cKey)) {
        continue;
      }

      const basicPay = round2(Math.max(0, toNum(re.basic_pay)));
      const leaveAmount = round2(Math.max(0, toNum(re.leave_amount)));
      const manualLeavePay = extractManualLeavePay(re.breakdown_json);
      const leavePay = round2(leaveAmount + manualLeavePay);
      const lateDed = round2(Math.max(0, toNum(re.late_deduction)));
      const utDed = round2(Math.max(0, toNum(re.undertime_deduction)));
      const dedTotal = round2(lateDed + utDed);
      const netTotal = round2(Math.max(0, basicPay + leavePay - dedTotal));

      const item: UnifiedCutoffLineItem = {
        cutoff_key: cKey,
        cutoff_label: cLabel,
        cutoff_start: cStart,
        cutoff_end: cEnd,
        run_ref: String(parent?.payroll_ref_no || `RUN-${rid}`),
        basic_pay: basicPay,
        leave_amount: leaveAmount,
        manual_leave_pay: manualLeavePay,
        leave_pay: leavePay,
        late_deduction: lateDed,
        undertime_deduction: utDed,
        deduction_late_ut: dedTotal,
        total: netTotal,
      };

      const existing = userCutoffMap.get(uid) || [];
      existing.push(item);
      userCutoffMap.set(uid, existing);
    }

    const employees: UnifiedEmployeeCutoffGroup[] = [];

    for (const u of users) {
      const uid = toNum(u.user_id ?? u.id);
      if (!uid) continue;

      const inactive = isDeletedFlag(u.is_deleted);
      if (inactive && !opts.includeInactive) continue;

      const cutoffs = (userCutoffMap.get(uid) || []).sort((a, b) =>
        a.cutoff_start.localeCompare(b.cutoff_start)
      );
      if (cutoffs.length === 0) continue;

      const fname = String(u.user_fname || "");
      const mname = u.user_mname ? ` ${u.user_mname}` : "";
      const lname = String(u.user_lname || "");
      const employeeName = `${fname}${mname} ${lname}`.trim() || `Employee #${uid}`;
      const deptId = u.user_department != null ? toNum(u.user_department) : 0;
      const departmentName = deptId ? deptMap.get(deptId) || "General" : "Unassigned";

      const totalBasic = round2(cutoffs.reduce((s, c) => s + c.basic_pay, 0));
      const totalLeave = round2(cutoffs.reduce((s, c) => s + c.leave_pay, 0));
      const totalLate = round2(cutoffs.reduce((s, c) => s + c.late_deduction, 0));
      const totalUt = round2(cutoffs.reduce((s, c) => s + c.undertime_deduction, 0));
      const totalDed = round2(cutoffs.reduce((s, c) => s + c.deduction_late_ut, 0));
      const grandTotal = round2(cutoffs.reduce((s, c) => s + c.total, 0));

      employees.push({
        row_key: `${company.id}-${uid}`,
        user_id: uid,
        employee_name: employeeName,
        department_name: departmentName,
        company_id: company.id,
        company_name: company.name,
        company_color: company.color,
        hire_date: u.user_dateOfHire ? String(u.user_dateOfHire).slice(0, 10) : null,
        is_inactive: inactive,
        cutoffs,
        total_basic_pay: totalBasic,
        total_leave_pay: totalLeave,
        total_late_deduction: totalLate,
        total_undertime_deduction: totalUt,
        total_deduction: totalDed,
        grand_total: grandTotal,
      });
    }

    employees.sort((a, b) => a.employee_name.localeCompare(b.employee_name));

    return {
      status: {
        company_id: company.id,
        company_name: company.name,
        company_color: company.color,
        online: true,
        employee_count: employees.length,
      },
      cutoffsFound: Array.from(cutoffPeriodMap.values()),
      employees,
    };
  } catch (err: unknown) {
    const msg =
      err instanceof Error
        ? err.name === "AbortError"
          ? "Request timed out (12s)"
          : err.message
        : "Unable to connect";
    return {
      status: {
        company_id: company.id,
        company_name: company.name,
        company_color: company.color,
        online: false,
        error: msg,
        employee_count: 0,
      },
      cutoffsFound: [],
      employees: [],
    };
  }
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const currentYear = new Date().getFullYear();

    const startDate = sp.get("start_date") || `${currentYear}-01-01`;
    const endDate = sp.get("end_date") || `${currentYear}-12-31`;
    const includeInactive = sp.get("include_inactive") === "1";

    const companiesRaw = sp.get("companies") || "ALL";
    const selectedCompanyIds =
      companiesRaw === "ALL" || !companiesRaw.trim()
        ? null
        : new Set(
            companiesRaw
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          );

    const cutoffsRaw = sp.get("cutoffs") || "";
    const selectedCutoffSet = new Set(
      cutoffsRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    );

    const visibleCompanies = COMPANIES.filter((c) => !c.hidden);
    const targetCompanies = selectedCompanyIds
      ? visibleCompanies.filter((c) => selectedCompanyIds.has(c.id))
      : visibleCompanies;

    const results = await Promise.all(
      targetCompanies.map((company) =>
        fetchCompanyCutoffs(company, req, {
          startDate,
          endDate,
          selectedCutoffSet,
          includeInactive,
        })
      )
    );

    // Build full company status list (keeping unselected companies visible in the picker)
    const resultStatusMap = new Map(results.map((r) => [r.status.company_id, r.status]));
    const companies: UnifiedCompanyStatus[] = visibleCompanies.map((c) => {
      const found = resultStatusMap.get(c.id);
      if (found) return found;
      return {
        company_id: c.id,
        company_name: c.name,
        company_color: c.color,
        online: true,
        employee_count: 0,
      };
    });

    // Deduplicate & sort all available cutoff periods
    const allCutoffsMap = new Map<string, AvailableCutoffPeriod>();
    for (const r of results) {
      for (const cp of r.cutoffsFound) {
        if (!allCutoffsMap.has(cp.cutoff_key)) {
          allCutoffsMap.set(cp.cutoff_key, cp);
        }
      }
    }
    const available_cutoffs = Array.from(allCutoffsMap.values()).sort((a, b) =>
      a.cutoff_start.localeCompare(b.cutoff_start)
    );

    const employees = results.flatMap((r) => r.employees);

    const overall = {
      total_employees: employees.length,
      total_cutoff_rows: employees.reduce((s, e) => s + e.cutoffs.length, 0),
      total_basic_pay: round2(employees.reduce((s, e) => s + e.total_basic_pay, 0)),
      total_leave_pay: round2(employees.reduce((s, e) => s + e.total_leave_pay, 0)),
      total_deduction: round2(employees.reduce((s, e) => s + e.total_deduction, 0)),
      grand_total: round2(employees.reduce((s, e) => s + e.grand_total, 0)),
    };

    const payload: UnifiedEmployeeCutoffResponse = {
      success: true,
      companies,
      available_cutoffs,
      employees,
      overall,
      generated_at: new Date().toISOString(),
    };

    return NextResponse.json(payload);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to load unified employee cutoff breakdown";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
