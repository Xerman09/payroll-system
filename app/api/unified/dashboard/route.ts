import { NextRequest, NextResponse } from "next/server";
import { COMPANIES, CompanyConfig } from "@/lib/companies";
import { buildForwardHeaders, joinUrl, parseJsonSafe } from "@/lib/api-helper";
import {
  PAYROLL_EXCLUDED_DEPARTMENTS_KEY,
  parseExcludedDepartmentIds,
} from "@/lib/payroll-departments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface CompanyDashboardMetrics {
  company_id: string;
  company_name: string;
  company_color: string;
  online: boolean;
  active_employees: number;
  departments_total: number;
  departments_completed: number;
  cutoff_progress_pct: number;
  latest_cutoff_start: string | null;
  latest_cutoff_end: string | null;
  latest_cutoff_type: string | null;
  latest_payroll_net: number;
  latest_payroll_gross: number;
  latest_runs_count: number;
  pending_attendance: number;
  pending_overtime: number;
  pending_leave: number;
  pending_undertime: number;
  pending_change_requests: number;
  total_pending_approvals: number;
}

export interface UnifiedDashboardResponse {
  generated_at: string;
  summary: {
    total_companies: number;
    online_companies: number;
    total_employees: number;
    total_payroll_net: number;
    total_payroll_gross: number;
    departments_completed: number;
    departments_total: number;
    cutoff_progress_pct: number;
    total_pending_approvals: number;
    pending_attendance: number;
    pending_overtime: number;
    pending_leave: number;
    pending_undertime: number;
    pending_change_requests: number;
  };
  companies: CompanyDashboardMetrics[];
}

function toNum(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const n = Number(v.replace(/,/g, ""));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function extractAggregateCount(json: unknown): number {
  if (!json || typeof json !== "object") return 0;
  const data = (json as { data?: unknown }).data;
  if (!Array.isArray(data) || data.length === 0) return 0;
  const first = data[0] as Record<string, unknown> | undefined;
  if (!first) return 0;
  return toNum(first.count ?? first["count(*)"] ?? 0);
}

async function fetchCompanyMetrics(
  company: CompanyConfig,
  req: NextRequest
): Promise<CompanyDashboardMetrics> {
  const headers = buildForwardHeaders(req, company, { forceServiceToken: true });
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 7000);

  const safeGet = async (path: string): Promise<{ ok: boolean; json: unknown }> => {
    try {
      const res = await fetch(joinUrl(company.apiBase, path), {
        method: "GET",
        headers,
        signal: controller.signal,
        cache: "no-store",
      });
      const json = await parseJsonSafe(res);
      return { ok: res.ok, json };
    } catch {
      return { ok: false, json: null };
    }
  };

  try {
    const empFilter = JSON.stringify({
      _and: [
        { is_employee: { _eq: 1 } },
        { _or: [{ is_deleted: { _null: true } }, { is_deleted: { _eq: 0 } }] },
      ],
    });
    const pendingAttFilter = JSON.stringify({
      _or: [
        { approve_status: { _eq: "pending" } },
        { approve_status: { _null: true } },
      ],
    });

    const [
      empRes,
      deptRes,
      excludedDeptRes,
      cutoffsRes,
      runsRes,
      pendingAttRes,
      pendingOtRes,
      pendingLeaveRes,
      pendingUtRes,
      pendingCrRes,
    ] = await Promise.all([
      safeGet(`/items/user?filter=${encodeURIComponent(empFilter)}&aggregate[count]=*`),
      safeGet(`/items/department?limit=500&filter[is_delete][_neq]=1&fields=department_id,id,is_delete`),
      safeGet(
        `/items/general_setting?filter[setting_key][_eq]=${encodeURIComponent(PAYROLL_EXCLUDED_DEPARTMENTS_KEY)}&limit=1&fields=setting_value`
      ),
      safeGet(`/items/cutoff_settings?sort=-start_date&limit=2&fields=id,start_date,end_date,cutoff_type,month,year`),
      safeGet(
        `/items/payroll_run?sort=-created_at&limit=150&fields=payroll_run_id,id,status,department_id,cutoff_id,cutoff_start,cutoff_end,total_gross,total_net`
      ),
      safeGet(`/items/attendance_log?filter=${encodeURIComponent(pendingAttFilter)}&aggregate[count]=*`),
      safeGet(`/items/overtime_request?filter[status][_eq]=pending&aggregate[count]=*`),
      safeGet(`/items/leave_request?filter[status][_eq]=pending&aggregate[count]=*`),
      safeGet(`/items/undertime_request?filter[status][_eq]=pending&aggregate[count]=*`),
      safeGet(`/items/attendance_change_request?filter[status][_eq]=pending&aggregate[count]=*`),
    ]);

    clearTimeout(timeoutId);

    const online = empRes.ok || deptRes.ok || cutoffsRes.ok || runsRes.ok;
    if (!online) {
      return {
        company_id: company.id,
        company_name: company.name,
        company_color: company.color,
        online: false,
        active_employees: 0,
        departments_total: 0,
        departments_completed: 0,
        cutoff_progress_pct: 0,
        latest_cutoff_start: null,
        latest_cutoff_end: null,
        latest_cutoff_type: null,
        latest_payroll_net: 0,
        latest_payroll_gross: 0,
        latest_runs_count: 0,
        pending_attendance: 0,
        pending_overtime: 0,
        pending_leave: 0,
        pending_undertime: 0,
        pending_change_requests: 0,
        total_pending_approvals: 0,
      };
    }

    const activeEmployees = extractAggregateCount(empRes.json);

    const excludedSettingRows: Array<Record<string, unknown>> = Array.isArray(
      (excludedDeptRes.json as { data?: unknown })?.data
    )
      ? ((excludedDeptRes.json as { data: Array<Record<string, unknown>> }).data ?? [])
      : [];
    const excludedDeptIds = parseExcludedDepartmentIds(excludedSettingRows[0]?.setting_value);

    const rawDepts: Array<Record<string, unknown>> = Array.isArray(
      (deptRes.json as { data?: unknown })?.data
    )
      ? ((deptRes.json as { data: Array<Record<string, unknown>> }).data ?? [])
      : [];
    const payrollDeptIds = new Set<number>();
    for (const d of rawDepts) {
      const del = d.is_delete as { data?: number[] } | number | boolean | string | null | undefined;
      const isDel =
        del === 1 ||
        del === true ||
        del === "1" ||
        (typeof del === "object" && del !== null && "data" in del && del.data?.[0] === 1);
      if (isDel) continue;
      const deptId = Number(d.department_id ?? d.id);
      if (Number.isFinite(deptId) && deptId > 0 && !excludedDeptIds.has(deptId)) {
        payrollDeptIds.add(deptId);
      }
    }
    const departmentsTotal = payrollDeptIds.size;

    const cutoffs: Array<Record<string, unknown>> = Array.isArray(
      (cutoffsRes.json as { data?: unknown })?.data
    )
      ? ((cutoffsRes.json as { data: Array<Record<string, unknown>> }).data ?? [])
      : [];
    const latestCutoff = cutoffs[0] ?? null;

    const latestStart = latestCutoff?.start_date
      ? String(latestCutoff.start_date).slice(0, 10)
      : null;
    const latestEnd = latestCutoff?.end_date
      ? String(latestCutoff.end_date).slice(0, 10)
      : null;
    const latestType = latestCutoff?.cutoff_type
      ? String(latestCutoff.cutoff_type)
      : null;
    const latestCutoffId = latestCutoff?.id != null ? String(latestCutoff.id) : null;

    const runs: Array<Record<string, unknown>> = Array.isArray(
      (runsRes.json as { data?: unknown })?.data
    )
      ? ((runsRes.json as { data: Array<Record<string, unknown>> }).data ?? [])
      : [];

    // Filter runs matching the latest cutoff (by cutoff_id or cutoff_start/cutoff_end)
    const latestRuns = runs.filter((r) => {
      if (latestCutoffId && r.cutoff_id != null && String(r.cutoff_id) === latestCutoffId) {
        return true;
      }
      const rStart = r.cutoff_start ? String(r.cutoff_start).slice(0, 10) : null;
      const rEnd = r.cutoff_end ? String(r.cutoff_end).slice(0, 10) : null;
      if (latestStart && latestEnd && rStart === latestStart && rEnd === latestEnd) {
        return true;
      }
      return false;
    });

    const completedDeptIds = new Set<string>();
    let latestNet = 0;
    let latestGross = 0;

    for (const r of latestRuns) {
      const st = String(r.status || "").toUpperCase();
      if (st === "REJECTED" || st === "CANCELLED" || st === "VOID") continue;
      latestNet += toNum(r.total_net);
      latestGross += toNum(r.total_gross);
      if (r.department_id != null) {
        const deptNum = Number(r.department_id);
        if (Number.isFinite(deptNum) && !excludedDeptIds.has(deptNum)) {
          completedDeptIds.add(String(deptNum));
        }
      }
    }

    const departmentsCompleted =
      departmentsTotal > 0
        ? Math.min(departmentsTotal, completedDeptIds.size)
        : completedDeptIds.size;
    const cutoffProgressPct =
      departmentsTotal > 0
        ? Math.min(100, Math.round((departmentsCompleted / departmentsTotal) * 100))
        : 0;

    const pendingAttendance = extractAggregateCount(pendingAttRes.json);
    const pendingOvertime = extractAggregateCount(pendingOtRes.json);
    const pendingLeave = extractAggregateCount(pendingLeaveRes.json);
    const pendingUndertime = extractAggregateCount(pendingUtRes.json);
    const pendingChangeRequests = pendingCrRes.ok
      ? extractAggregateCount(pendingCrRes.json)
      : 0;

    const totalPendingApprovals =
      pendingAttendance +
      pendingOvertime +
      pendingLeave +
      pendingUndertime +
      pendingChangeRequests;

    return {
      company_id: company.id,
      company_name: company.name,
      company_color: company.color,
      online: true,
      active_employees: activeEmployees,
      departments_total: departmentsTotal,
      departments_completed: departmentsCompleted,
      cutoff_progress_pct: cutoffProgressPct,
      latest_cutoff_start: latestStart,
      latest_cutoff_end: latestEnd,
      latest_cutoff_type: latestType,
      latest_payroll_net: latestNet,
      latest_payroll_gross: latestGross,
      latest_runs_count: latestRuns.length,
      pending_attendance: pendingAttendance,
      pending_overtime: pendingOvertime,
      pending_leave: pendingLeave,
      pending_undertime: pendingUndertime,
      pending_change_requests: pendingChangeRequests,
      total_pending_approvals: totalPendingApprovals,
    };
  } catch {
    clearTimeout(timeoutId);
    return {
      company_id: company.id,
      company_name: company.name,
      company_color: company.color,
      online: false,
      active_employees: 0,
      departments_total: 0,
      departments_completed: 0,
      cutoff_progress_pct: 0,
      latest_cutoff_start: null,
      latest_cutoff_end: null,
      latest_cutoff_type: null,
      latest_payroll_net: 0,
      latest_payroll_gross: 0,
      latest_runs_count: 0,
      pending_attendance: 0,
      pending_overtime: 0,
      pending_leave: 0,
      pending_undertime: 0,
      pending_change_requests: 0,
      total_pending_approvals: 0,
    };
  }
}

export async function GET(req: NextRequest) {
  try {
    const companies = await Promise.all(
      COMPANIES.map((company) => fetchCompanyMetrics(company, req))
    );

    const onlineCompanies = companies.filter((c) => c.online).length;
    const totalEmployees = companies.reduce((acc, c) => acc + c.active_employees, 0);
    const totalPayrollNet = companies.reduce((acc, c) => acc + c.latest_payroll_net, 0);
    const totalPayrollGross = companies.reduce((acc, c) => acc + c.latest_payroll_gross, 0);
    const departmentsCompleted = companies.reduce((acc, c) => acc + c.departments_completed, 0);
    const departmentsTotal = companies.reduce((acc, c) => acc + c.departments_total, 0);
    const cutoffProgressPct =
      departmentsTotal > 0
        ? Math.min(100, Math.round((departmentsCompleted / departmentsTotal) * 100))
        : 0;

    const pendingAttendance = companies.reduce((acc, c) => acc + c.pending_attendance, 0);
    const pendingOvertime = companies.reduce((acc, c) => acc + c.pending_overtime, 0);
    const pendingLeave = companies.reduce((acc, c) => acc + c.pending_leave, 0);
    const pendingUndertime = companies.reduce((acc, c) => acc + c.pending_undertime, 0);
    const pendingChangeRequests = companies.reduce(
      (acc, c) => acc + c.pending_change_requests,
      0
    );
    const totalPendingApprovals =
      pendingAttendance +
      pendingOvertime +
      pendingLeave +
      pendingUndertime +
      pendingChangeRequests;

    const response: UnifiedDashboardResponse = {
      generated_at: new Date().toISOString(),
      summary: {
        total_companies: companies.length,
        online_companies: onlineCompanies,
        total_employees: totalEmployees,
        total_payroll_net: totalPayrollNet,
        total_payroll_gross: totalPayrollGross,
        departments_completed: departmentsCompleted,
        departments_total: departmentsTotal,
        cutoff_progress_pct: cutoffProgressPct,
        total_pending_approvals: totalPendingApprovals,
        pending_attendance: pendingAttendance,
        pending_overtime: pendingOvertime,
        pending_leave: pendingLeave,
        pending_undertime: pendingUndertime,
        pending_change_requests: pendingChangeRequests,
      },
      companies,
    };

    return NextResponse.json(response);
  } catch (error: unknown) {
    console.error("GET /api/unified/dashboard error:", error);
    const message = error instanceof Error ? error.message : "Failed to load unified dashboard";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
