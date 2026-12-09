// modules/thirteenth-month-basic/providers/thirteenthMonthBasicService.ts

import * as api from "./thirteenthMonthBasicApi";
import { format } from "date-fns";
import type {
  BasicThirteenthMonthHeader,
  BasicThirteenthMonthLine,
  BasicThirteenthMonthSummary,
  BasicCutoffItem,
  BasicMonthItem,
  BasicManualAdjustment,
} from "../types";

export function safeFormatDate(dStr?: string | null, pattern = "MMM dd, yyyy"): string {
  if (!dStr) return "—";
  try {
    const s = dStr.slice(0, 10);
    const parts = s.split("-");
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parseInt(parts[2], 10);
      return format(new Date(y, m, d), pattern);
    }
    return format(new Date(dStr), pattern);
  } catch {
    return String(dStr);
  }
}

export interface BasicMonthInterval {
  key: string;   // YYYY-MM
  name: string;  // "January 2026"
  short: string; // "Jan"
}

export function getMonthIntervals(startStr: string, endStr: string): BasicMonthInterval[] {
  const intervals: BasicMonthInterval[] = [];
  try {
    const sParts = startStr.slice(0, 10).split("-");
    const eParts = endStr.slice(0, 10).split("-");
    const start = new Date(Number(sParts[0]), Number(sParts[1]) - 1, Number(sParts[2]));
    const end = new Date(Number(eParts[0]), Number(eParts[1]) - 1, Number(eParts[2]));

    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return [];

    let current = new Date(start.getFullYear(), start.getMonth(), 1);
    const endMonth = new Date(end.getFullYear(), end.getMonth(), 1);

    while (current <= endMonth) {
      const y = current.getFullYear();
      const m = current.getMonth();
      const key = `${y}-${String(m + 1).padStart(2, "0")}`;
      intervals.push({
        key,
        name: format(current, "MMMM yyyy"),
        short: format(current, "MMM"),
      });
      current = new Date(y, m + 1, 1);
    }
  } catch (err) {
    console.error("Error generating month intervals:", err);
  }
  return intervals;
}

export interface BasicWorkspaceData {
  users: Record<string, unknown>[];
  departments: Record<string, unknown>[];
  wages: Record<string, unknown>[];
  postedRuns: Record<string, unknown>[];
  runEmployees: Record<string, unknown>[];
}

export async function loadBasic13thWorkspace(): Promise<BasicWorkspaceData> {
  const [users, departments, wages, postedRuns, runEmployees] = await Promise.all([
    api.fetchUsers(),
    api.fetchDepartments(),
    api.fetchWages(),
    api.fetchPostedPayrollRuns(),
    api.fetchPayrollRunEmployees(),
  ]);

  return {
    users,
    departments,
    wages,
    postedRuns,
    runEmployees,
  };
}

function round2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

/**
 * Computes 13th Month Pay strictly using the statutory DOLE PD 851 formula:
 *   13th Month Pay = Total Basic Salary Earned within Period / Divisor (12)
 */
export function computeBasicEmployeeLines(
  header: BasicThirteenthMonthHeader,
  workspace: BasicWorkspaceData,
  manualAdjustments: Record<number, BasicManualAdjustment> = {},
  includeInactive = false
): { lines: BasicThirteenthMonthLine[]; summary: BasicThirteenthMonthSummary; inactiveCount: number } {
  const { users, departments, wages, postedRuns, runEmployees } = workspace;

  const divisor = Math.max(1, Number(header.divisor) || 12);
  const deductLateUt = header.deduct_late_undertime !== false;
  const includeLeave = Boolean(header.include_paid_leave);

  // Active departments map
  const deptMap = new Map<number, string>();
  departments.forEach((d) => {
    deptMap.set(Number(d.department_id || d.id), String(d.department_name || d.name || ""));
  });

  // Wage profile map by user_id
  const wageMap = new Map<number, { monthly_rate: number; daily_rate: number; payment_method: string }>();
  wages.forEach((w) => {
    const uId = Number(w.user_id);
    if (uId) {
      const monthly = Number(w.monthly_rate || 0);
      const daily = Number(w.daily_wage || (w as Record<string, unknown>).daily_rate || 0);
      const isCard = (w as Record<string, unknown>).isCard;
      const method = isCard === 0 || isCard === false || isCard === "0" ? "CASH" : "BANK";
      wageMap.set(uId, { monthly_rate: monthly, daily_rate: daily, payment_method: method });
    }
  });

  // Supplement wageMap from posted runs if wage table is 0
  runEmployees.forEach((re) => {
    const uId = Number(re.user_id);
    if (!uId) return;
    const existing = wageMap.get(uId);
    const mRate = Number(re.monthly_rate || 0);
    const dRate = Number(re.daily_rate || 0);
    if (!existing || (existing.monthly_rate === 0 && existing.daily_rate === 0)) {
      if (mRate > 0 || dRate > 0) {
        wageMap.set(uId, {
          monthly_rate: mRate,
          daily_rate: dRate,
          payment_method: existing?.payment_method || "BANK",
        });
      }
    }
  });

  // Lookup map for parent posted runs
  const postedRunMap = new Map<number, Record<string, unknown>>();
  postedRuns.forEach((r) => {
    postedRunMap.set(Number(r.payroll_run_id || r.id), r);
  });

  const startYmd = header.start_date.slice(0, 10);
  const endYmd = header.end_date.slice(0, 10);
  const startMonth = startYmd.slice(0, 7);
  const endMonth = endYmd.slice(0, 7);

  // Aggregate posted cutoffs per employee within the date range
  const employeeCutoffsMap = new Map<number, BasicCutoffItem[]>();
  runEmployees.forEach((re) => {
    const runId = Number(re.payroll_run_id);
    const userId = Number(re.user_id);
    if (!userId) return;

    // Skip on-hold payroll run employee lines
    const isOnHold = re.on_hold === 1 || re.on_hold === true || re.on_hold === "1";
    if (isOnHold) return;

    const parentRun = postedRunMap.get(runId);
    const cStart = re.cutoff_start
      ? String(re.cutoff_start).slice(0, 10)
      : parentRun?.cutoff_start
      ? String(parentRun.cutoff_start).slice(0, 10)
      : "";
    const cEnd = re.cutoff_end
      ? String(re.cutoff_end).slice(0, 10)
      : parentRun?.cutoff_end
      ? String(parentRun.cutoff_end).slice(0, 10)
      : "";

    const cutoffMonth = cEnd ? cEnd.slice(0, 7) : cStart ? cStart.slice(0, 7) : "";
    if (!cutoffMonth || cutoffMonth < startMonth || cutoffMonth > endMonth) return;

    const rawBasicPay = Math.max(0, Number(re.basic_pay || 0));
    const lateDed = Math.max(0, Number(re.late_deduction || 0));
    const utDed = Math.max(0, Number(re.undertime_deduction || 0));
    const leaveAmt = Math.max(0, Number(re.leave_amount || 0));

    let netBasic = rawBasicPay;
    if (deductLateUt) {
      netBasic = Math.max(0, netBasic - lateDed - utDed);
    }
    if (includeLeave) {
      netBasic += leaveAmt;
    }
    netBasic = round2(netBasic);

    const label = re.cutoff_label
      ? String(re.cutoff_label)
      : cStart && cEnd
      ? `${safeFormatDate(cStart)} – ${safeFormatDate(cEnd)}`
      : `Run #${runId}`;

    const item: BasicCutoffItem = {
      cutoff_id: runId,
      cutoff_label: label,
      cutoff_start: cStart,
      cutoff_end: cEnd,
      run_ref: String(parentRun?.payroll_ref_no || `RUN-${runId}`),
      raw_basic_pay: round2(rawBasicPay),
      late_deduction: round2(lateDed),
      undertime_deduction: round2(utDed),
      leave_amount: round2(leaveAmt),
      net_basic_earned: netBasic,
    };

    const existing = employeeCutoffsMap.get(userId) || [];
    existing.push(item);
    employeeCutoffsMap.set(userId, existing);
  });

  // Helper to detect inactive / soft-deleted user flag (handles MySQL Buffer { data: [1] } or 1/true/"1")
  const isUserInactive = (u: Record<string, unknown>): boolean => {
    const udel = u.is_deleted as unknown;
    const delVal =
      typeof udel === "object" && udel !== null && "data" in udel
        ? (udel as { data?: unknown[] }).data?.[0]
        : udel;
    return delVal === 1 || delVal === true || delVal === "1" || Number(delVal) === 1;
  };

  // Filter by department scope first
  const scopedUsers = users.filter((u) => {
    if (header.department_filter !== "ALL" && String(u.user_department) !== String(header.department_filter)) {
      return false;
    }
    return true;
  });

  const inactiveCount = scopedUsers.filter(isUserInactive).length;
  const targetUsers = includeInactive ? scopedUsers : scopedUsers.filter((u) => !isUserInactive(u));

  const monthIntervals = getMonthIntervals(startYmd, endYmd);
  const forecastedSet = new Set(header.forecasted_months || []);

  const lines: BasicThirteenthMonthLine[] = targetUsers.map((u) => {
    const isInactive = isUserInactive(u);
    const userId = Number(u.user_id || u.id);
    const fname = String(u.user_fname || "");
    const lname = String(u.user_lname || "");
    const mname = u.user_mname ? ` ${u.user_mname}` : "";
    const employeeName = `${fname}${mname} ${lname}`.trim() || `Employee #${userId}`;

    const deptId = u.user_department != null ? Number(u.user_department) : null;
    const departmentName = deptId != null ? deptMap.get(deptId) || "General" : "Unassigned";

    const wage = wageMap.get(userId) || { monthly_rate: 0, daily_rate: 0, payment_method: "BANK" };
    let monthlySalary =
      wage.monthly_rate > 0 ? wage.monthly_rate : wage.daily_rate > 0 ? wage.daily_rate * 26 : 0;

    if (monthlySalary === 0) {
      const userRuns = runEmployees.filter((re) => Number(re.user_id) === userId);
      if (userRuns.length > 0) {
        const lastRun = userRuns[userRuns.length - 1];
        const m = Number(lastRun.monthly_rate || 0);
        const d = Number(lastRun.daily_rate || 0);
        if (m > 0) monthlySalary = m;
        else if (d > 0) monthlySalary = d * 26;
      }
    }

    const cutoffBreakdown = (employeeCutoffsMap.get(userId) || []).sort((a, b) =>
      a.cutoff_start.localeCompare(b.cutoff_start)
    );
    const userManual = manualAdjustments[userId] || {};
    const monthlyOverrides = userManual.monthly_basic || {};

    const hireDateStr = u.user_dateOfHire ? String(u.user_dateOfHire).slice(0, 10) : null;

    const monthlyBreakdown: BasicMonthItem[] = monthIntervals.map((mi) => {
      const cutoffsInMonth = cutoffBreakdown.filter((item) => {
        const itemMonth = item.cutoff_end ? item.cutoff_end.slice(0, 7) : item.cutoff_start.slice(0, 7);
        return itemMonth === mi.key;
      });

      const actualBasic = round2(
        cutoffsInMonth.reduce((sum, item) => sum + item.net_basic_earned, 0)
      );

      // Fixed/forecasted month uses employee's full monthly basic salary rate
      // (skipped for inactive/resigned employees or employees hired after that month ended)
      const isForecasted = !isInactive && forecastedSet.has(mi.key);
      const [miYear, miMonth] = mi.key.split("-").map(Number);
      const monthLastDay = format(new Date(miYear, miMonth, 0), "yyyy-MM-dd");
      const hiredAfterMonth = Boolean(hireDateStr && hireDateStr > monthLastDay);
      const baselineBasic = isForecasted
        ? hiredAfterMonth
          ? 0
          : round2(monthlySalary)
        : actualBasic;

      const hasOverride =
        monthlyOverrides[mi.key] !== undefined && monthlyOverrides[mi.key] !== null;
      const effectiveBasic = hasOverride
        ? Math.max(0, round2(Number(monthlyOverrides[mi.key])))
        : baselineBasic;

      return {
        month_key: mi.key,
        month_name: mi.name,
        month_short: mi.short,
        actual_basic_earned: actualBasic,
        baseline_basic: baselineBasic,
        basic_earned: effectiveBasic,
        cutoffs_count: cutoffsInMonth.length,
        month_13th_share: round2(effectiveBasic / divisor),
        is_forecasted: isForecasted,
        is_modified: hasOverride && Math.abs(effectiveBasic - baselineBasic) > 0.009,
      };
    });

    const dbActualBasicEarned = round2(
      monthlyBreakdown.reduce((sum, m) => sum + m.actual_basic_earned, 0)
    );
    const actualBasicEarned = round2(
      monthlyBreakdown.reduce((sum, m) => sum + m.basic_earned, 0)
    );
    const adjustmentAmount = round2(Number(userManual.adjustment_amount || 0));
    const totalBasicEarned = Math.max(0, round2(actualBasicEarned + adjustmentAmount));

    // Statutory DOLE PD 851 Formula: Total Basic Salary Earned / 12
    const computed13thMonth = round2(totalBasicEarned / divisor);

    // Deductions & TRAIN Law Tax (₱90,000 ceiling)
    const advanceDeduction = Math.max(0, round2(Number(userManual.advance_deduction || 0)));
    const taxableAmount = Math.max(0, round2(computed13thMonth - 90000));
    const taxWithheld = taxableAmount > 0 ? round2(taxableAmount * 0.15) : 0;
    const net13thMonth = Math.max(0, round2(computed13thMonth - advanceDeduction - taxWithheld));

    return {
      id: `basic-line-${userId}`,
      user_id: userId,
      employee_name: employeeName,
      department_id: deptId,
      department_name: departmentName,
      position: String(u.user_position || "Staff"),
      hire_date: u.user_dateOfHire ? String(u.user_dateOfHire).slice(0, 10) : null,
      monthly_salary: round2(monthlySalary),
      actual_basic_earned: actualBasicEarned,
      db_actual_basic_earned: dbActualBasicEarned,
      adjustment_amount: adjustmentAmount,
      total_basic_earned: totalBasicEarned,
      divisor,
      computed_13th_month: computed13thMonth,
      advance_deduction: advanceDeduction,
      taxable_amount: taxableAmount,
      tax_withheld: taxWithheld,
      net_13th_month: net13thMonth,
      payment_method: wage.payment_method === "CASH" ? "CASH" : "BANK",
      is_inactive: isInactive,
      on_hold: Boolean(userManual.on_hold),
      remarks: userManual.remarks || "",
      cutoffs_count: cutoffBreakdown.length,
      cutoff_breakdown: cutoffBreakdown,
      monthly_breakdown: monthlyBreakdown,
    };
  });

  const activeLines = lines.filter((l) => !l.on_hold);
  const totalBasic = round2(activeLines.reduce((sum, l) => sum + l.total_basic_earned, 0));
  const totalGross = round2(activeLines.reduce((sum, l) => sum + l.computed_13th_month, 0));
  const totalAdv = round2(activeLines.reduce((sum, l) => sum + l.advance_deduction, 0));
  const totalTax = round2(activeLines.reduce((sum, l) => sum + l.tax_withheld, 0));
  const totalNet = round2(activeLines.reduce((sum, l) => sum + l.net_13th_month, 0));

  const summary: BasicThirteenthMonthSummary = {
    total_employees: lines.length,
    active_employees: activeLines.length,
    on_hold_employees: lines.filter((l) => l.on_hold).length,
    total_basic_earned: totalBasic,
    total_gross_13th_month: totalGross,
    total_advances: totalAdv,
    total_tax_withheld: totalTax,
    total_net_payout: totalNet,
    average_payout: activeLines.length > 0 ? round2(totalNet / activeLines.length) : 0,
  };

  return { lines, summary, inactiveCount };
}
