// app/api/unified/thirteenth-month/route.ts
import { NextRequest, NextResponse } from "next/server";
import { format, eachDayOfInterval } from "date-fns";
import { COMPANIES, CompanyConfig } from "@/lib/companies";
import { buildForwardHeaders, joinUrl, parseJsonSafe } from "@/lib/api-helper";
import { decryptNumber } from "@/lib/encryption";
import type {
  Company13thSummary,
  Overall13thSummary,
  Unified13thApiResponse,
  Unified13thEmployeeRow,
  Unified13thMode,
  Unified13thMonthBreakdown,
} from "@/modules/unified/thirteenth-month/types";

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

interface MonthSlot {
  key: string;
  name: string;
  short: string;
  lastDayStr: string;
  workingDays: number;
}

function buildMonthSlots(startStr: string, endStr: string): MonthSlot[] {
  const slots: MonthSlot[] = [];
  const sParts = startStr.slice(0, 10).split("-").map(Number);
  const eParts = endStr.slice(0, 10).split("-").map(Number);
  if (sParts.length !== 3 || eParts.length !== 3) return [];

  const start = new Date(sParts[0], sParts[1] - 1, sParts[2]);
  const end = new Date(eParts[0], eParts[1] - 1, eParts[2]);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return [];

  let current = new Date(start.getFullYear(), start.getMonth(), 1);
  const endMonth = new Date(end.getFullYear(), end.getMonth(), 1);

  while (current <= endMonth) {
    const y = current.getFullYear();
    const m = current.getMonth();
    const key = `${y}-${String(m + 1).padStart(2, "0")}`;
    const firstDay = new Date(y, m, 1);
    const lastDay = new Date(y, m + 1, 0);
    const effStart = firstDay < start ? start : firstDay;
    const effEnd = lastDay > end ? end : lastDay;

    const workingDays = eachDayOfInterval({ start: effStart, end: effEnd }).filter(
      (d) => d.getDay() !== 0
    ).length;

    slots.push({
      key,
      name: format(current, "MMMM yyyy"),
      short: format(current, "MMM"),
      lastDayStr: format(lastDay, "yyyy-MM-dd"),
      workingDays,
    });
    current = new Date(y, m + 1, 1);
  }
  return slots;
}

interface ComputeOptions {
  startDate: string;
  endDate: string;
  mode: Unified13thMode;
  divisor: number;
  deductLateUt: boolean;
  includeLeave: boolean;
  forecastedSet: Set<string>;
  includeInactive: boolean;
  monthSlots: MonthSlot[];
  totalPeriodWorkingDays: number;
}

async function fetchCompany13th(
  company: CompanyConfig,
  req: NextRequest,
  opts: ComputeOptions
): Promise<{ summary: Company13thSummary; employees: Unified13thEmployeeRow[] }> {
  const emptySummary: Company13thSummary = {
    company_id: company.id,
    company_name: company.name,
    company_color: company.color,
    online: false,
    active_employees: 0,
    inactive_employees: 0,
    displayed_employees: 0,
    total_basic_earned: 0,
    total_gross_13th: 0,
    total_tax_withheld: 0,
    total_net_13th: 0,
    average_payout: 0,
    bank_payout: 0,
    cash_payout: 0,
  };

  try {
    const headers = buildForwardHeaders(req, company, { forceServiceToken: true });
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    const pathUsers =
      "/items/user?limit=1500&filter[is_employee][_eq]=1&fields=user_id,user_fname,user_mname,user_lname,user_department,user_position,user_dateOfHire,is_deleted";
    const pathDepts =
      "/items/department?limit=500&fields=department_id,department_name,is_delete";
    const pathWages =
      "/items/user_wage_management?limit=1500&fields=id,user_id,monthly_rate,daily_wage,encrypted_daily_wage,isCard";
    const pathRuns =
      "/items/payroll_run?limit=300&filter[status][_eq]=POSTED&sort=-cutoff_start&fields=payroll_run_id,payroll_ref_no,status,cutoff_start,cutoff_end";
    const pathRunEmps =
      "/items/payroll_run_employee?limit=5000&filter[payroll_run_id][status][_eq]=POSTED&fields=id,payroll_run_id,user_id,cutoff_start,cutoff_end,total_days_worked,daily_rate,monthly_rate,basic_pay,late_deduction,undertime_deduction,leave_amount,on_hold";

    const [resUsers, resDepts, resWages, resRuns, resRunEmps] = await Promise.all([
      fetch(joinUrl(company.apiBase, pathUsers), { headers, cache: "no-store", signal: controller.signal }),
      fetch(joinUrl(company.apiBase, pathDepts), { headers, cache: "no-store", signal: controller.signal }),
      fetch(joinUrl(company.apiBase, pathWages), { headers, cache: "no-store", signal: controller.signal }),
      fetch(joinUrl(company.apiBase, pathRuns), { headers, cache: "no-store", signal: controller.signal }),
      fetch(joinUrl(company.apiBase, pathRunEmps), { headers, cache: "no-store", signal: controller.signal }),
    ]);

    clearTimeout(timeoutId);

    if (!resUsers.ok) {
      throw new Error(`Users API returned HTTP ${resUsers.status}`);
    }

    const [jUsers, jDepts, jWages, jRuns, jRunEmps] = await Promise.all([
      parseJsonSafe(resUsers),
      parseJsonSafe(resDepts),
      parseJsonSafe(resWages),
      parseJsonSafe(resRuns),
      parseJsonSafe(resRunEmps),
    ]);

    const users: Record<string, unknown>[] = Array.isArray((jUsers as { data?: unknown })?.data)
      ? ((jUsers as { data: Record<string, unknown>[] }).data)
      : [];
    const depts: Record<string, unknown>[] = Array.isArray((jDepts as { data?: unknown })?.data)
      ? ((jDepts as { data: Record<string, unknown>[] }).data)
      : [];
    const wages: Record<string, unknown>[] = Array.isArray((jWages as { data?: unknown })?.data)
      ? ((jWages as { data: Record<string, unknown>[] }).data)
      : [];
    const runs: Record<string, unknown>[] = Array.isArray((jRuns as { data?: unknown })?.data)
      ? ((jRuns as { data: Record<string, unknown>[] }).data)
      : [];
    const runEmps: Record<string, unknown>[] = Array.isArray((jRunEmps as { data?: unknown })?.data)
      ? ((jRunEmps as { data: Record<string, unknown>[] }).data)
      : [];

    // Department lookup
    const deptMap = new Map<number, string>();
    for (const d of depts) {
      const id = toNum(d.department_id ?? d.id);
      if (id) deptMap.set(id, String(d.department_name ?? d.name ?? "General"));
    }

    // Wage lookup (only decrypt encrypted_daily_wage when plain rates are missing,
    // and bail out per company on first key mismatch to avoid PBKDF2 overhead & log spam)
    const wageMap = new Map<number, { monthly: number; daily: number; payment: "BANK" | "CASH" }>();
    let decryptionDisabledForCompany = false;
    for (const w of wages) {
      const uid = toNum(w.user_id);
      if (!uid) continue;
      const monthly = toNum(w.monthly_rate);
      let daily = toNum(w.daily_wage);
      if (
        !decryptionDisabledForCompany &&
        monthly <= 0 &&
        daily <= 0 &&
        w.encrypted_daily_wage &&
        typeof w.encrypted_daily_wage === "string"
      ) {
        const dec = decryptNumber(w.encrypted_daily_wage);
        if (dec > 0) {
          daily = dec;
        } else {
          // Different encryption key for this entity — fall back to posted run rates instead
          decryptionDisabledForCompany = true;
        }
      }
      const isCard = w.isCard;
      const payment: "BANK" | "CASH" =
        isCard === 0 || isCard === false || isCard === "0" ? "CASH" : "BANK";
      wageMap.set(uid, { monthly, daily, payment });
    }

    // Parent run map
    const runMap = new Map<number, Record<string, unknown>>();
    for (const r of runs) {
      const rid = toNum(r.payroll_run_id ?? r.id);
      if (rid) runMap.set(rid, r);
    }

    const startMonth = opts.startDate.slice(0, 7);
    const endMonth = opts.endDate.slice(0, 7);

    // Group cutoff rows per user_id
    type UserCutoffAgg = {
      monthKey: string;
      cutoffStart: string;
      cutoffEnd: string;
      netBasic: number;
      daysWorked: number;
      monthlyRate: number;
      dailyRate: number;
    };
    const userCutoffs = new Map<number, UserCutoffAgg[]>();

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

      const mKey = cEnd ? cEnd.slice(0, 7) : cStart ? cStart.slice(0, 7) : "";
      if (!mKey || mKey < startMonth || mKey > endMonth) continue;

      const rawBasic = Math.max(0, toNum(re.basic_pay));
      const lateDed = Math.max(0, toNum(re.late_deduction));
      const utDed = Math.max(0, toNum(re.undertime_deduction));
      const leaveAmt = Math.max(0, toNum(re.leave_amount));

      let netBasic = rawBasic;
      if (opts.deductLateUt) netBasic = Math.max(0, netBasic - lateDed - utDed);
      if (opts.includeLeave) netBasic += leaveAmt;

      const list = userCutoffs.get(uid) || [];
      list.push({
        monthKey: mKey,
        cutoffStart: cStart,
        cutoffEnd: cEnd,
        netBasic: round2(netBasic),
        daysWorked: Math.max(0, toNum(re.total_days_worked)),
        monthlyRate: toNum(re.monthly_rate),
        dailyRate: toNum(re.daily_rate),
      });
      userCutoffs.set(uid, list);
    }

    let activeCount = 0;
    let inactiveCount = 0;
    const employees: Unified13thEmployeeRow[] = [];

    for (const u of users) {
      const uid = toNum(u.user_id ?? u.id);
      if (!uid) continue;

      const inactive = isDeletedFlag(u.is_deleted);
      if (inactive) inactiveCount++;
      else activeCount++;

      if (inactive && !opts.includeInactive) continue;

      const fname = String(u.user_fname || "");
      const mname = u.user_mname ? ` ${u.user_mname}` : "";
      const lname = String(u.user_lname || "");
      const employeeName = `${fname}${mname} ${lname}`.trim() || `Employee #${uid}`;
      const deptId = u.user_department != null ? toNum(u.user_department) : 0;
      const departmentName = deptId ? deptMap.get(deptId) || "General" : "Unassigned";
      const hireDate = u.user_dateOfHire ? String(u.user_dateOfHire).slice(0, 10) : null;

      const cutoffs = userCutoffs.get(uid) || [];
      const w = wageMap.get(uid) || { monthly: 0, daily: 0, payment: "BANK" as const };
      let monthlySalary = w.monthly > 0 ? w.monthly : w.daily > 0 ? w.daily * 26 : 0;
      if (monthlySalary === 0 && cutoffs.length > 0) {
        const last = cutoffs[cutoffs.length - 1];
        if (last.monthlyRate > 0) monthlySalary = last.monthlyRate;
        else if (last.dailyRate > 0) monthlySalary = last.dailyRate * 26;
      }
      monthlySalary = round2(monthlySalary);

      const payPerDay =
        opts.totalPeriodWorkingDays > 0 ? monthlySalary / opts.totalPeriodWorkingDays : 0;

      const monthlyBreakdown: Unified13thMonthBreakdown[] = opts.monthSlots.map((slot) => {
        const inMonth = cutoffs.filter((c) => c.monthKey === slot.key);
        const actualBasic = round2(inMonth.reduce((s, c) => s + c.netBasic, 0));
        const actualDays = round2(
          Math.min(slot.workingDays, inMonth.reduce((s, c) => s + c.daysWorked, 0))
        );

        const isForecasted = !inactive && opts.forecastedSet.has(slot.key);
        const hiredAfterMonth = Boolean(hireDate && hireDate > slot.lastDayStr);

        if (opts.mode === "BASIC") {
          const credited = isForecasted
            ? hiredAfterMonth
              ? 0
              : monthlySalary
            : actualBasic;
          return {
            month_key: slot.key,
            month_short: slot.short,
            month_name: slot.name,
            actual_amount: actualBasic,
            credited_amount: round2(credited),
            share_13th: round2(credited / opts.divisor),
            is_forecasted: isForecasted,
            cutoffs_count: inMonth.length,
          };
        } else {
          const creditedDays = isForecasted
            ? hiredAfterMonth
              ? 0
              : slot.workingDays
            : actualDays;
          return {
            month_key: slot.key,
            month_short: slot.short,
            month_name: slot.name,
            actual_amount: actualDays,
            credited_amount: round2(creditedDays),
            share_13th: round2(creditedDays * payPerDay),
            is_forecasted: isForecasted,
            cutoffs_count: inMonth.length,
          };
        }
      });

      const totalBasicEarned =
        opts.mode === "BASIC"
          ? round2(monthlyBreakdown.reduce((s, m) => s + m.credited_amount, 0))
          : round2(cutoffs.reduce((s, c) => s + c.netBasic, 0));

      const totalDaysWorked =
        opts.mode === "DAYS"
          ? round2(monthlyBreakdown.reduce((s, m) => s + m.credited_amount, 0))
          : round2(cutoffs.reduce((s, c) => s + c.daysWorked, 0));

      const computed13th =
        opts.mode === "BASIC"
          ? round2(totalBasicEarned / opts.divisor)
          : round2(totalDaysWorked * payPerDay);

      const taxable = Math.max(0, round2(computed13th - 90000));
      const tax = taxable > 0 ? round2(taxable * 0.15) : 0;
      const net13th = Math.max(0, round2(computed13th - tax));

      const cutoffBreakdown = cutoffs.map((c) => ({
        cutoff_key: c.cutoffStart && c.cutoffEnd ? `${c.cutoffStart}_${c.cutoffEnd}` : c.monthKey,
        cutoff_start: c.cutoffStart,
        cutoff_end: c.cutoffEnd,
        amount: opts.mode === "BASIC" ? c.netBasic : round2(c.daysWorked * payPerDay),
      }));

      employees.push({
        row_key: `${company.id}-${uid}`,
        company_id: company.id,
        company_name: company.name,
        company_color: company.color,
        user_id: uid,
        employee_name: employeeName,
        department_name: departmentName,
        position: String(u.user_position || "Staff"),
        hire_date: hireDate,
        monthly_salary: monthlySalary,
        total_basic_earned: totalBasicEarned,
        total_days_worked: totalDaysWorked,
        cutoffs_count: cutoffs.length,
        computed_13th_month: computed13th,
        taxable_amount: taxable,
        tax_withheld: tax,
        net_13th_month: net13th,
        payment_method: w.payment,
        is_inactive: inactive,
        cutoff_breakdown: cutoffBreakdown,
        monthly_breakdown: monthlyBreakdown,
      });
    }

    const totalBasic = round2(employees.reduce((s, e) => s + e.total_basic_earned, 0));
    const totalGross = round2(employees.reduce((s, e) => s + e.computed_13th_month, 0));
    const totalTax = round2(employees.reduce((s, e) => s + e.tax_withheld, 0));
    const totalNet = round2(employees.reduce((s, e) => s + e.net_13th_month, 0));
    const bankPayout = round2(
      employees.filter((e) => e.payment_method === "BANK").reduce((s, e) => s + e.net_13th_month, 0)
    );
    const cashPayout = round2(
      employees.filter((e) => e.payment_method === "CASH").reduce((s, e) => s + e.net_13th_month, 0)
    );

    return {
      summary: {
        company_id: company.id,
        company_name: company.name,
        company_color: company.color,
        online: true,
        active_employees: activeCount,
        inactive_employees: inactiveCount,
        displayed_employees: employees.length,
        total_basic_earned: totalBasic,
        total_gross_13th: totalGross,
        total_tax_withheld: totalTax,
        total_net_13th: totalNet,
        average_payout: employees.length > 0 ? round2(totalNet / employees.length) : 0,
        bank_payout: bankPayout,
        cash_payout: cashPayout,
      },
      employees,
    };
  } catch (err: unknown) {
    const msg =
      err instanceof Error
        ? err.name === "AbortError"
          ? "Request timed out (12s)"
          : err.message
        : "Unable to connect to entity server";
    return {
      summary: {
        ...emptySummary,
        online: false,
        error: msg,
      },
      employees: [],
    };
  }
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const currentYear = new Date().getFullYear();

    const year = Number(sp.get("year")) || currentYear;
    const startDate = sp.get("start_date") || `${year}-01-01`;
    const endDate = sp.get("end_date") || `${year}-12-31`;
    const modeParam = (sp.get("mode") || "BASIC").toUpperCase();
    const mode: Unified13thMode = modeParam === "DAYS" ? "DAYS" : "BASIC";
    const divisor = Math.max(1, Number(sp.get("divisor")) || 12);
    const deductLateUt = sp.get("deduct_late_ut") !== "0";
    const includeLeave = sp.get("include_leave") === "1";
    const includeInactive = sp.get("include_inactive") === "1";

    const forecastRaw = sp.get("forecast_months");
    const forecastedMonths =
      forecastRaw === null
        ? [`${year}-12`]
        : forecastRaw
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);

    const monthSlots = buildMonthSlots(startDate, endDate);
    const totalPeriodWorkingDays = Math.max(
      1,
      monthSlots.reduce((s, m) => s + m.workingDays, 0)
    );

    const opts: ComputeOptions = {
      startDate,
      endDate,
      mode,
      divisor,
      deductLateUt,
      includeLeave,
      forecastedSet: new Set(forecastedMonths),
      includeInactive,
      monthSlots,
      totalPeriodWorkingDays,
    };

    const visibleCompanies = COMPANIES.filter((c) => !c.hidden);

    const results = await Promise.all(
      visibleCompanies.map((company) => fetchCompany13th(company, req, opts))
    );

    const companies = results.map((r) => r.summary);
    const employees = results.flatMap((r) => r.employees);

    const onlineCompanies = companies.filter((c) => c.online);
    const totalActive = companies.reduce((s, c) => s + c.active_employees, 0);
    const totalInactive = companies.reduce((s, c) => s + c.inactive_employees, 0);
    const totalDisplayed = employees.length;
    const totalBasic = round2(companies.reduce((s, c) => s + c.total_basic_earned, 0));
    const totalGross = round2(companies.reduce((s, c) => s + c.total_gross_13th, 0));
    const totalTax = round2(companies.reduce((s, c) => s + c.total_tax_withheld, 0));
    const totalNet = round2(companies.reduce((s, c) => s + c.total_net_13th, 0));
    const totalBank = round2(companies.reduce((s, c) => s + c.bank_payout, 0));
    const totalCash = round2(companies.reduce((s, c) => s + c.cash_payout, 0));

    const overall: Overall13thSummary = {
      year,
      start_date: startDate,
      end_date: endDate,
      mode,
      divisor,
      deduct_late_ut: deductLateUt,
      include_leave: includeLeave,
      forecasted_months: forecastedMonths,
      include_inactive: includeInactive,
      total_companies: companies.length,
      online_companies: onlineCompanies.length,
      offline_companies: companies.length - onlineCompanies.length,
      total_active_employees: totalActive,
      total_inactive_employees: totalInactive,
      total_displayed_employees: totalDisplayed,
      total_basic_earned: totalBasic,
      total_gross_13th: totalGross,
      total_tax_withheld: totalTax,
      total_net_13th: totalNet,
      average_payout: totalDisplayed > 0 ? round2(totalNet / totalDisplayed) : 0,
      total_bank_payout: totalBank,
      total_cash_payout: totalCash,
    };

    const response: Unified13thApiResponse = {
      success: true,
      overall,
      companies,
      employees,
      generated_at: new Date().toISOString(),
    };

    return NextResponse.json(response);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to compute unified 13th month pay";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
