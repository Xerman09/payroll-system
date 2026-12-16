"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { eachDayOfInterval, format, isValid, parseISO, subMonths } from "date-fns";
import {
  CalendarRange,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Inbox,
  LayoutGrid,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Table as TableIcon,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { getLoggedUser } from "@/lib/auth";

type CutoffUser = {
  user_id: number;
  user_fname: string;
  user_lname: string;
  employee_name: string;
  department_id: number | null;
  department_name: string | null;
  is_deleted: boolean;
  is_flexible_schedule: boolean;
};

type CutoffDepartment = {
  department_id: number;
  department_name: string;
};

type DeptSchedule = {
  schedule_id?: number;
  department_id: number;
  work_start?: string | null;
  work_end?: string | null;
  lunch_start?: string | null;
  lunch_end?: string | null;
  break_start?: string | null;
  break_end?: string | null;
};

type AttendanceLogItem = {
  log_id: number;
  user_id: number;
  department_id: number;
  log_date: string;
  time_in: string | null;
  lunch_start: string | null;
  lunch_end: string | null;
  break_start: string | null;
  break_end: string | null;
  time_out: string | null;
  status?: string | null;
  approve_status?: string | null;
};

type ApprovalItem = {
  approval_id?: number;
  id?: number;
  employee_id: number;
  date_schedule: string;
  work_minutes: number;
  late_minutes: number;
  undertime_minutes: number;
  overtime_minutes: number;
  remarks?: string | null;
  status?: string | null;
};

type OvertimeItem = {
  overtime_id: number;
  user_id: number;
  request_date: string;
  duration_minutes: number;
  status: string;
};

type DayEditValues = {
  work_minutes: number;
  late_minutes: number;
  undertime_minutes: number;
  overtime_minutes: number;
  remarks: string;
};

function clampNonNegInt(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.trunc(n));
}

function parseMinutesOfDay(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  let s = String(timeStr).trim();
  if (s.includes("T")) s = s.split("T")[1] || "";
  if (s.includes(" ")) s = s.split(" ").pop() || "";
  s = s.replace(/Z$/i, "").replace(/[+-]\d{2}:\d{2}$/, "");
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (isNaN(hh) || isNaN(mm)) return null;
  return hh * 60 + mm;
}

function formatTime12h(timeStr?: string | null): string {
  const mins = parseMinutesOfDay(timeStr);
  if (mins === null) return "--:--";
  const h24 = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${ampm}`;
}

function fmtMinutesToHHMM(mins: number): string {
  const total = clampNonNegInt(mins);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function formatDisplayDate(ymd: string, pattern = "MMM dd, yyyy"): string {
  try {
    const p = parseISO(ymd);
    if (isValid(p)) return format(p, pattern);
    return ymd;
  } catch {
    return ymd;
  }
}

function computeCutoffRange(
  cutoff: "26-10" | "11-25",
  monthYYYYMM: string
): { from: string; to: string } {
  const [yStr, mStr] = monthYYYYMM.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) {
    const now = new Date();
    const ym = format(now, "yyyy-MM");
    return { from: `${ym}-11`, to: `${ym}-25` };
  }
  if (cutoff === "11-25") {
    return { from: `${yStr}-${mStr}-11`, to: `${yStr}-${mStr}-25` };
  }
  const prevMonth = subMonths(new Date(y, m - 1, 1), 1);
  const prevYm = format(prevMonth, "yyyy-MM");
  return { from: `${prevYm}-26`, to: `${yStr}-${mStr}-10` };
}

function computeMinutesForLog(args: {
  log: AttendanceLogItem | null;
  schedule: DeptSchedule | null;
  isFlexible: boolean;
  approvedOtMinutes: number;
}): DayEditValues {
  const { log, schedule, isFlexible, approvedOtMinutes } = args;
  if (!log || (!log.time_in && !log.time_out)) {
    return {
      work_minutes: 0,
      late_minutes: 0,
      undertime_minutes: 0,
      overtime_minutes: clampNonNegInt(approvedOtMinutes),
      remarks: "",
    };
  }

  const schedStart = parseMinutesOfDay(schedule?.work_start) ?? 8 * 60;
  const schedEnd = parseMinutesOfDay(schedule?.work_end) ?? 17 * 60;
  const schedLunchStart = parseMinutesOfDay(schedule?.lunch_start) ?? 12 * 60;
  const schedLunchEnd = parseMinutesOfDay(schedule?.lunch_end) ?? 13 * 60;
  const lunchDuration = Math.max(0, schedLunchEnd - schedLunchStart);

  const tIn = parseMinutesOfDay(log.time_in);
  const tOut = parseMinutesOfDay(log.time_out);

  if (tIn === null) {
    return {
      work_minutes: 0,
      late_minutes: 0,
      undertime_minutes: 0,
      overtime_minutes: clampNonNegInt(approvedOtMinutes),
      remarks: "",
    };
  }

  const lateMinutes = !isFlexible && tIn > schedStart ? tIn - schedStart : 0;

  if (tOut === null) {
    // Missing timeout — default 0 work / 60m undertime penalty or let admin adjust
    return {
      work_minutes: 0,
      late_minutes: lateMinutes,
      undertime_minutes: 60,
      overtime_minutes: clampNonNegInt(approvedOtMinutes),
      remarks: "No time-out logged",
    };
  }

  let effectiveOut = tOut;
  if (effectiveOut < tIn) {
    // Overnight shift wrap
    effectiveOut += 24 * 60;
  }

  const effectiveIn = Math.max(tIn, isFlexible ? tIn : schedStart);
  const cappedRegularOut = Math.min(effectiveOut, schedEnd);
  let rawSpan = Math.max(0, cappedRegularOut - effectiveIn);

  // Deduct lunch if shift spans across lunch window
  if (effectiveIn < schedLunchStart && cappedRegularOut > schedLunchEnd) {
    rawSpan = Math.max(0, rawSpan - lunchDuration);
  } else if (log.lunch_start && log.lunch_end) {
    const ls = parseMinutesOfDay(log.lunch_start);
    const le = parseMinutesOfDay(log.lunch_end);
    if (ls !== null && le !== null && le > ls) {
      rawSpan = Math.max(0, rawSpan - (le - ls));
    }
  }

  const undertimeMinutes = effectiveOut < schedEnd ? schedEnd - effectiveOut : 0;
  const rawOtAfterShift = Math.max(0, effectiveOut - schedEnd);
  const overtimeMinutes =
    approvedOtMinutes > 0
      ? Math.min(rawOtAfterShift || approvedOtMinutes, approvedOtMinutes)
      : 0;

  return {
    work_minutes: clampNonNegInt(rawSpan),
    late_minutes: clampNonNegInt(lateMinutes),
    undertime_minutes: clampNonNegInt(undertimeMinutes),
    overtime_minutes: clampNonNegInt(overtimeMinutes),
    remarks: "",
  };
}

interface Props {
  onApprovedAny?: () => void;
}

export function AttendanceCutoffApproval({ onApprovedAny }: Props) {
  const [cutoff, setCutoff] = useState<"26-10" | "11-25">(() => {
    const day = new Date().getDate();
    return day >= 11 && day <= 25 ? "11-25" : "26-10";
  });
  const [monthPick, setMonthPick] = useState<string>(() =>
    format(new Date(), "yyyy-MM")
  );
  const [deptFilter, setDeptFilter] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [showInactive, setShowInactive] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<"cards" | "summary">("cards");
  const [cardFilter, setCardFilter] = useState<"all" | "attended" | "pending">("attended");

  const [loading, setLoading] = useState<boolean>(true);
  const [users, setUsers] = useState<CutoffUser[]>([]);
  const [departments, setDepartments] = useState<CutoffDepartment[]>([]);
  const [schedules, setSchedules] = useState<DeptSchedule[]>([]);
  const [logs, setLogs] = useState<AttendanceLogItem[]>([]);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [overtimeRequests, setOvertimeRequests] = useState<OvertimeItem[]>([]);

  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | null>(null);
  const [dayEdits, setDayEdits] = useState<Record<string, DayEditValues>>({});
  const [savingDate, setSavingDate] = useState<string | null>(null);
  const [bulkSaving, setBulkSaving] = useState<boolean>(false);

  const { from: rangeFrom, to: rangeTo } = useMemo(
    () => computeCutoffRange(cutoff, monthPick),
    [cutoff, monthPick]
  );

  const loadCutoffData = useCallback(async () => {
    try {
      setLoading(true);
      const sp = new URLSearchParams({ from: rangeFrom, to: rangeTo });
      const res = await fetch(`/api/attendance/cutoff-approvals?${sp.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load cutoff attendance data");
      }
      setUsers(Array.isArray(json?.users) ? json.users : []);
      setDepartments(Array.isArray(json?.departments) ? json.departments : []);
      setSchedules(Array.isArray(json?.schedules) ? json.schedules : []);
      setLogs(Array.isArray(json?.logs) ? json.logs : []);
      setApprovals(Array.isArray(json?.approvals) ? json.approvals : []);
      setOvertimeRequests(Array.isArray(json?.overtimeRequests) ? json.overtimeRequests : []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load cutoff data";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [rangeFrom, rangeTo]);

  useEffect(() => {
    void loadCutoffData();
  }, [loadCutoffData]);

  // Indexed lookups
  const scheduleByDept = useMemo(() => {
    const map = new Map<number, DeptSchedule>();
    for (const s of schedules) {
      map.set(Number(s.department_id), s);
    }
    return map;
  }, [schedules]);

  const logByUserDate = useMemo(() => {
    const map = new Map<string, AttendanceLogItem>();
    for (const l of logs) {
      const d = String(l.log_date || "").split("T")[0];
      map.set(`${l.user_id}:${d}`, l);
    }
    return map;
  }, [logs]);

  const approvalByUserDate = useMemo(() => {
    const map = new Map<string, ApprovalItem>();
    for (const a of approvals) {
      const d = String(a.date_schedule || "").split("T")[0];
      map.set(`${a.employee_id}:${d}`, a);
    }
    return map;
  }, [approvals]);

  const otByUserDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const ot of overtimeRequests) {
      const d = String(ot.request_date || "").split("T")[0];
      const key = `${ot.user_id}:${d}`;
      map.set(key, (map.get(key) || 0) + (Number(ot.duration_minutes) || 0));
    }
    return map;
  }, [overtimeRequests]);

  const cutoffDates = useMemo(() => {
    const start = parseISO(rangeFrom);
    const end = parseISO(rangeTo);
    if (!isValid(start) || !isValid(end) || start > end) return [];
    return eachDayOfInterval({ start, end }).map((d) => format(d, "yyyy-MM-dd"));
  }, [rangeFrom, rangeTo]);

  // Employee summaries across cutoff
  const employeeSummaries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users
      .filter((u) => {
        if (!showInactive && u.is_deleted) return false;
        if (deptFilter !== "ALL" && String(u.department_id ?? "") !== deptFilter) {
          return false;
        }
        if (!q) return true;
        return (
          u.employee_name.toLowerCase().includes(q) ||
          (u.department_name || "").toLowerCase().includes(q) ||
          String(u.user_id).includes(q)
        );
      })
      .map((u) => {
        const sched = u.department_id != null ? scheduleByDept.get(u.department_id) ?? null : null;
        let daysAttended = 0;
        let pendingDays = 0;
        let totalWork = 0;
        let totalLate = 0;
        let totalUndertime = 0;
        let totalOt = 0;

        for (const d of cutoffDates) {
          const key = `${u.user_id}:${d}`;
          const log = logByUserDate.get(key) ?? null;
          const appr = approvalByUserDate.get(key) ?? null;
          const hasAttendance = Boolean(
            (log && (log.time_in || log.time_out)) || (appr && Number(appr.work_minutes) > 0)
          );
          if (hasAttendance) daysAttended += 1;

          if (appr) {
            totalWork += clampNonNegInt(appr.work_minutes);
            totalLate += clampNonNegInt(appr.late_minutes);
            totalUndertime += clampNonNegInt(appr.undertime_minutes);
            totalOt += clampNonNegInt(appr.overtime_minutes);
          } else if (log && (log.time_in || log.time_out)) {
            pendingDays += 1;
            const est = computeMinutesForLog({
              log,
              schedule: sched,
              isFlexible: u.is_flexible_schedule,
              approvedOtMinutes: otByUserDate.get(key) || 0,
            });
            totalWork += est.work_minutes;
            totalLate += est.late_minutes;
            totalUndertime += est.undertime_minutes;
            totalOt += est.overtime_minutes;
          }
        }

        return {
          ...u,
          days_attended: daysAttended,
          pending_days: pendingDays,
          total_work_minutes: totalWork,
          total_late_minutes: totalLate,
          total_undertime_minutes: totalUndertime,
          total_overtime_minutes: totalOt,
        };
      });
  }, [
    users,
    showInactive,
    deptFilter,
    searchTerm,
    cutoffDates,
    scheduleByDept,
    logByUserDate,
    approvalByUserDate,
    otByUserDate,
  ]);

  // Left-panel list: employees with pending days first, then attended
  const leftEmployees = useMemo(() => {
    return [...employeeSummaries].sort((a, b) => {
      if (b.pending_days !== a.pending_days) return b.pending_days - a.pending_days;
      if (b.days_attended !== a.days_attended) return b.days_attended - a.days_attended;
      return a.employee_name.localeCompare(b.employee_name);
    });
  }, [employeeSummaries]);

  const pendingEmployeesCount = useMemo(
    () => employeeSummaries.filter((e) => e.pending_days > 0).length,
    [employeeSummaries]
  );

  const selectedEmployee = useMemo(
    () => users.find((u) => u.user_id === selectedEmployeeId) ?? null,
    [users, selectedEmployeeId]
  );

  const selectedSchedule = useMemo(
    () =>
      selectedEmployee?.department_id != null
        ? scheduleByDept.get(selectedEmployee.department_id) ?? null
        : null,
    [selectedEmployee, scheduleByDept]
  );

  // Build all date rows for selected employee
  const allSelectedDayRows = useMemo(() => {
    if (!selectedEmployee) return [];
    return cutoffDates.map((d) => {
      const key = `${selectedEmployee.user_id}:${d}`;
      const log = logByUserDate.get(key) ?? null;
      const appr = approvalByUserDate.get(key) ?? null;
      const approvedOt = otByUserDate.get(key) || 0;
      const computed = computeMinutesForLog({
        log,
        schedule: selectedSchedule,
        isFlexible: selectedEmployee.is_flexible_schedule,
        approvedOtMinutes: approvedOt,
      });

      const hasAttendance = Boolean(
        (log && (log.time_in || log.time_out)) || (appr && Number(appr.work_minutes) > 0)
      );
      const isPending = Boolean(hasAttendance && !appr);

      const initial: DayEditValues = appr
        ? {
            work_minutes: clampNonNegInt(appr.work_minutes),
            late_minutes: clampNonNegInt(appr.late_minutes),
            undertime_minutes: clampNonNegInt(appr.undertime_minutes),
            overtime_minutes: clampNonNegInt(appr.overtime_minutes),
            remarks: appr.remarks ? String(appr.remarks) : "",
          }
        : computed;

      return {
        date: d,
        log,
        approval: appr,
        approval_id: appr ? Number(appr.approval_id ?? appr.id ?? 0) || null : null,
        hasAttendance,
        isPending,
        status: appr?.status || (log ? "pending" : "absent"),
        computed,
        initial,
      };
    });
  }, [
    selectedEmployee,
    cutoffDates,
    logByUserDate,
    approvalByUserDate,
    otByUserDate,
    selectedSchedule,
  ]);

  // Reset edit map whenever selected employee or underlying data changes
  useEffect(() => {
    const next: Record<string, DayEditValues> = {};
    for (const row of allSelectedDayRows) {
      next[row.date] = { ...row.initial };
    }
    setDayEdits(next);
  }, [allSelectedDayRows]);

  const attendedCount = useMemo(
    () => allSelectedDayRows.filter((r) => r.hasAttendance).length,
    [allSelectedDayRows]
  );
  const pendingActionCount = useMemo(
    () => allSelectedDayRows.filter((r) => r.isPending).length,
    [allSelectedDayRows]
  );

  const visibleDayRows = useMemo(() => {
    if (cardFilter === "attended") return allSelectedDayRows.filter((r) => r.hasAttendance);
    if (cardFilter === "pending") return allSelectedDayRows.filter((r) => r.isPending);
    return allSelectedDayRows;
  }, [allSelectedDayRows, cardFilter]);

  const updateDayField = <K extends keyof DayEditValues>(
    date: string,
    field: K,
    value: DayEditValues[K]
  ) => {
    setDayEdits((prev) => ({
      ...prev,
      [date]: {
        ...(prev[date] ?? {
          work_minutes: 0,
          late_minutes: 0,
          undertime_minutes: 0,
          overtime_minutes: 0,
          remarks: "",
        }),
        [field]: value,
      },
    }));
  };

  const recomputeAll = () => {
    const next: Record<string, DayEditValues> = {};
    for (const row of allSelectedDayRows) {
      next[row.date] = { ...row.computed };
    }
    setDayEdits(next);
    toast.info("Recomputed all days from attendance logs & schedule.");
  };

  const getApprovedBy = (): number => {
    const user = getLoggedUser() as { user_id?: number; id?: number } | null;
    return Number(user?.user_id ?? user?.id ?? 1) || 1;
  };

  const saveSingleDay = async (
    row: (typeof allSelectedDayRows)[number],
    status: "approved" | "rejected"
  ) => {
    if (!selectedEmployee) return;
    const e = dayEdits[row.date] ?? row.initial;
    setSavingDate(row.date);
    try {
      const res = await fetch("/api/attendance/cutoff-approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              approval_id: row.approval_id,
              log_id: row.log?.log_id ?? null,
              employee_id: selectedEmployee.user_id,
              date_schedule: row.date,
              approved_by: getApprovedBy(),
              work_minutes: status === "rejected" ? 0 : clampNonNegInt(e.work_minutes),
              late_minutes: status === "rejected" ? 0 : clampNonNegInt(e.late_minutes),
              undertime_minutes: status === "rejected" ? 0 : clampNonNegInt(e.undertime_minutes),
              overtime_minutes: status === "rejected" ? 0 : clampNonNegInt(e.overtime_minutes),
              remarks: e.remarks,
              status,
            },
          ],
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || `Failed to ${status} day`);
      }
      toast.success(
        `${formatDisplayDate(row.date)} marked as ${status} for ${selectedEmployee.employee_name}.`
      );
      await loadCutoffData();
      onApprovedAny?.();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save approval";
      toast.error(msg);
    } finally {
      setSavingDate(null);
    }
  };

  const approveAllVisible = async () => {
    if (!selectedEmployee || visibleDayRows.length === 0) return;
    const targetRows = visibleDayRows.filter((r) => r.hasAttendance || r.approval_id);
    if (targetRows.length === 0) {
      toast.info("No attended days in the current filter to approve.");
      return;
    }
    setBulkSaving(true);
    try {
      const items = targetRows.map((row) => {
        const e = dayEdits[row.date] ?? row.initial;
        return {
          approval_id: row.approval_id,
          log_id: row.log?.log_id ?? null,
          employee_id: selectedEmployee.user_id,
          date_schedule: row.date,
          approved_by: getApprovedBy(),
          work_minutes: clampNonNegInt(e.work_minutes),
          late_minutes: clampNonNegInt(e.late_minutes),
          undertime_minutes: clampNonNegInt(e.undertime_minutes),
          overtime_minutes: clampNonNegInt(e.overtime_minutes),
          remarks: e.remarks,
          status: "approved",
        };
      });
      const res = await fetch("/api/attendance/cutoff-approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to approve cutoff days");
      }
      toast.success(
        `Approved ${items.length} day${items.length === 1 ? "" : "s"} for ${selectedEmployee.employee_name}.`
      );
      await loadCutoffData();
      onApprovedAny?.();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Bulk approval failed";
      toast.error(msg);
    } finally {
      setBulkSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Controls Bar */}
      <div className="rounded-xl border bg-muted/20 p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Cutoff</label>
            <Select
              value={cutoff}
              onValueChange={(v) => setCutoff(v === "26-10" ? "26-10" : "11-25")}
            >
              <SelectTrigger className="w-[130px] h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="26-10">26 – 10</SelectItem>
                <SelectItem value="11-25">11 – 25</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Month</label>
            <Input
              type="month"
              value={monthPick}
              onChange={(e) => e.target.value && setMonthPick(e.target.value)}
              className="w-[165px] h-9 font-mono"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Department</label>
            <Select value={deptFilter} onValueChange={setDeptFilter}>
              <SelectTrigger className="w-[240px] h-9">
                <SelectValue placeholder="All Departments" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Departments</SelectItem>
                {departments.map((d) => (
                  <SelectItem key={d.department_id} value={String(d.department_id)}>
                    {d.department_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2 px-3 h-9 rounded-md border bg-background text-xs font-medium">
            <CalendarRange className="h-3.5 w-3.5 text-primary" />
            <span>
              {formatDisplayDate(rangeFrom)} → {formatDisplayDate(rangeTo)}
            </span>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 ml-auto"
            onClick={() => void loadCutoffData()}
            disabled={loading}
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            Refresh
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search employee by name, dept, or ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 h-9"
              />
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5"
              onClick={() => setShowInactive((v) => !v)}
            >
              {showInactive ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              {showInactive ? "Hide Inactive" : "Show Inactive"}
            </Button>
          </div>

          {/* Sub-view switcher */}
          <div className="flex items-center gap-1.5 bg-background border rounded-lg p-1">
            <Button
              type="button"
              variant={viewMode === "cards" ? "default" : "ghost"}
              size="sm"
              className="h-7 px-2.5 text-xs gap-1.5"
              onClick={() => setViewMode("cards")}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Approval Cards
              {pendingEmployeesCount > 0 && (
                <Badge
                  variant="secondary"
                  className="ml-0.5 px-1.5 py-0 text-[10px]"
                >
                  {pendingEmployeesCount}
                </Badge>
              )}
            </Button>
            <Button
              type="button"
              variant={viewMode === "summary" ? "default" : "ghost"}
              size="sm"
              className="h-7 px-2.5 text-xs gap-1.5"
              onClick={() => setViewMode("summary")}
            >
              <TableIcon className="h-3.5 w-3.5" />
              Cutoff Summary ({employeeSummaries.length})
            </Button>
          </div>
        </div>
      </div>

      {/* ==================== SUMMARY TABLE VIEW ==================== */}
      {viewMode === "summary" ? (
        <div className="rounded-md border overflow-x-auto">
          {loading ? (
            <div className="h-56 flex flex-col items-center justify-center text-muted-foreground">
              <div className="h-7 w-7 rounded-full border-4 border-primary/20 border-t-primary animate-spin mb-3" />
              <p className="text-sm font-medium">Loading cutoff summary...</p>
            </div>
          ) : employeeSummaries.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center text-muted-foreground">
              <div className="p-3 bg-muted/50 rounded-full mb-3">
                <Inbox className="h-7 w-7 text-muted-foreground/50" />
              </div>
              <p className="font-medium text-foreground">No Employees Found</p>
              <p className="text-sm">Adjust your department or search filter.</p>
            </div>
          ) : (
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead className="min-w-[210px] font-semibold">Employee</TableHead>
                  <TableHead className="min-w-[150px] font-semibold">Department</TableHead>
                  <TableHead className="text-center font-semibold">Days Attended</TableHead>
                  <TableHead className="text-center font-semibold">Pending</TableHead>
                  <TableHead className="text-right font-semibold">Work</TableHead>
                  <TableHead className="text-right font-semibold">Late</TableHead>
                  <TableHead className="text-right font-semibold">Undertime</TableHead>
                  <TableHead className="text-right font-semibold">Overtime</TableHead>
                  <TableHead className="text-right font-semibold">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employeeSummaries.map((s) => (
                  <TableRow
                    key={s.user_id}
                    className={cn(
                      "hover:bg-muted/30",
                      s.is_deleted && "bg-red-50/60 dark:bg-red-950/20 opacity-75"
                    )}
                  >
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-sm">{s.employee_name}</span>
                        {s.is_flexible_schedule && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                            Flex
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">#{s.user_id}</div>
                    </TableCell>
                    <TableCell className="text-sm">{s.department_name || "—"}</TableCell>
                    <TableCell className="text-center">
                      <Badge
                        variant={s.days_attended > 0 ? "secondary" : "outline"}
                        className="font-mono"
                      >
                        {s.days_attended} {s.days_attended === 1 ? "day" : "days"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-center">
                      {s.pending_days > 0 ? (
                        <Badge className="bg-amber-500/15 text-amber-600 border-amber-500/30 font-mono">
                          {s.pending_days} pending
                        </Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">0</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm font-semibold">
                      {fmtMinutesToHHMM(s.total_work_minutes)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-mono text-sm",
                        s.total_late_minutes > 0 && "text-destructive font-semibold"
                      )}
                    >
                      {s.total_late_minutes}m
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-mono text-sm",
                        s.total_undertime_minutes > 0 && "text-amber-600 font-semibold"
                      )}
                    >
                      {s.total_undertime_minutes}m
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-mono text-sm",
                        s.total_overtime_minutes > 0 && "text-emerald-600 font-semibold"
                      )}
                    >
                      {s.total_overtime_minutes}m
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelectedEmployeeId(s.user_id);
                          setViewMode("cards");
                        }}
                      >
                        Review
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      ) : (
        /* ==================== SPLIT APPROVAL CARDS VIEW ==================== */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Panel: Employee List */}
          <div className="lg:col-span-4 rounded-xl border bg-background overflow-hidden flex flex-col h-[640px]">
            <div className="px-4 py-3 border-b bg-muted/30 flex items-center justify-between shrink-0">
              <span className="font-semibold text-sm">Employees</span>
              <Badge variant="secondary" className="text-xs">
                {leftEmployees.length} found
              </Badge>
            </div>

            {loading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                Loading employees...
              </div>
            ) : leftEmployees.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No employees match your filter.
              </div>
            ) : (
              <div className="divide-y overflow-y-auto flex-1 min-h-0">
                {leftEmployees.map((emp) => {
                  const isActive = selectedEmployeeId === emp.user_id;
                  return (
                    <button
                      key={emp.user_id}
                      type="button"
                      onClick={() => setSelectedEmployeeId(emp.user_id)}
                      className={cn(
                        "block w-full text-left px-4 py-3 transition-colors hover:bg-muted/40",
                        isActive && "bg-primary/10 border-l-4 border-l-primary pl-3"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <span className="font-semibold text-sm truncate min-w-0">
                          {emp.employee_name}
                        </span>
                        {emp.pending_days > 0 ? (
                          <Badge className="shrink-0 bg-amber-500/15 text-amber-600 border-amber-500/30 text-[10px]">
                            {emp.pending_days} pending
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="shrink-0 text-[10px]">
                            {emp.days_attended}d
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground mt-1 truncate">
                        #{emp.user_id} • {emp.department_name || "No Dept"} •{" "}
                        {emp.days_attended} {emp.days_attended === 1 ? "day" : "days"}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Panel: Day-by-Day Cutoff Cards */}
          <div className="lg:col-span-8 rounded-xl border bg-background overflow-hidden flex flex-col h-[640px]">
            {!selectedEmployee ? (
              <div className="h-72 flex flex-col items-center justify-center text-muted-foreground p-6 text-center">
                <div className="p-3 bg-muted/50 rounded-full mb-3">
                  <CalendarRange className="h-7 w-7 text-muted-foreground/50" />
                </div>
                <p className="font-medium text-foreground">Select an Employee</p>
                <p className="text-sm mt-1">
                  Pick an employee on the left to review and approve their cutoff attendance days.
                </p>
              </div>
            ) : (
              <>
                {/* Employee Header */}
                <div className="p-4 border-b bg-muted/20 space-y-3 shrink-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold">{selectedEmployee.employee_name}</h3>
                        <Badge variant="secondary">
                          {attendedCount} {attendedCount === 1 ? "Day" : "Days"} Attended
                        </Badge>
                        {selectedEmployee.is_flexible_schedule && (
                          <Badge variant="outline">Flexible Schedule</Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {selectedEmployee.department_name || "No Department"} • Schedule:{" "}
                        {formatTime12h(selectedSchedule?.work_start || "08:00")} –{" "}
                        {formatTime12h(selectedSchedule?.work_end || "17:00")}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1.5 text-xs"
                        disabled={bulkSaving}
                        onClick={recomputeAll}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Recompute All
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                        disabled={bulkSaving || visibleDayRows.length === 0}
                        onClick={() => void approveAllVisible()}
                      >
                        {bulkSaving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Approve All Visible
                      </Button>
                    </div>
                  </div>

                  {/* Day Filter Pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={cardFilter === "all" ? "default" : "outline"}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setCardFilter("all")}
                    >
                      All Cutoff Days ({allSelectedDayRows.length})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={cardFilter === "attended" ? "default" : "outline"}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setCardFilter("attended")}
                    >
                      Attended ({attendedCount})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={cardFilter === "pending" ? "default" : "outline"}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setCardFilter("pending")}
                    >
                      Pending ({pendingActionCount})
                    </Button>
                  </div>
                </div>

                {/* Day Cards List */}
                <div className="p-4 space-y-3 overflow-y-auto flex-1 min-h-0">
                  {visibleDayRows.length === 0 ? (
                    <div className="py-12 text-center text-sm text-muted-foreground">
                      No days match the selected filter.
                    </div>
                  ) : (
                    visibleDayRows.map((row) => {
                      const e = dayEdits[row.date] ?? row.initial;
                      const isSavingThis = savingDate === row.date;

                      return (
                        <div
                          key={row.date}
                          className={cn(
                            "rounded-xl border p-3.5 space-y-3",
                            row.status === "approved" && "border-emerald-500/30 bg-emerald-500/5",
                            row.status === "rejected" && "border-destructive/30 bg-destructive/5",
                            row.isPending && "border-amber-500/30 bg-amber-500/5"
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm">
                                {formatDisplayDate(row.date, "MMM dd, yyyy (EEE)")}
                              </span>
                              {row.status === "approved" ? (
                                <Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-500/30 text-[10px]">
                                  Approved
                                </Badge>
                              ) : row.status === "rejected" ? (
                                <Badge className="bg-destructive/15 text-destructive border-destructive/30 text-[10px]">
                                  Rejected
                                </Badge>
                              ) : row.hasAttendance ? (
                                <Badge className="bg-amber-500/15 text-amber-700 border-amber-500/30 text-[10px]">
                                  Pending Approval
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[10px]">
                                  No Log
                                </Badge>
                              )}
                            </div>

                            {row.log && (
                              <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
                                <Clock className="h-3.5 w-3.5" />
                                <span>In: {formatTime12h(row.log.time_in)}</span>
                                <span>•</span>
                                <span>Out: {formatTime12h(row.log.time_out)}</span>
                              </div>
                            )}
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <div className="space-y-1">
                              <label className="text-[11px] font-medium text-muted-foreground">
                                Work (mins)
                              </label>
                              <Input
                                type="number"
                                min={0}
                                value={e.work_minutes}
                                onChange={(ev) =>
                                  updateDayField(
                                    row.date,
                                    "work_minutes",
                                    clampNonNegInt(ev.target.value)
                                  )
                                }
                                className="h-8 font-mono text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[11px] font-medium text-muted-foreground">
                                Late (mins)
                              </label>
                              <Input
                                type="number"
                                min={0}
                                value={e.late_minutes}
                                onChange={(ev) =>
                                  updateDayField(
                                    row.date,
                                    "late_minutes",
                                    clampNonNegInt(ev.target.value)
                                  )
                                }
                                className="h-8 font-mono text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[11px] font-medium text-muted-foreground">
                                Undertime (mins)
                              </label>
                              <Input
                                type="number"
                                min={0}
                                value={e.undertime_minutes}
                                onChange={(ev) =>
                                  updateDayField(
                                    row.date,
                                    "undertime_minutes",
                                    clampNonNegInt(ev.target.value)
                                  )
                                }
                                className="h-8 font-mono text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[11px] font-medium text-muted-foreground">
                                Overtime (mins)
                              </label>
                              <Input
                                type="number"
                                min={0}
                                value={e.overtime_minutes}
                                onChange={(ev) =>
                                  updateDayField(
                                    row.date,
                                    "overtime_minutes",
                                    clampNonNegInt(ev.target.value)
                                  )
                                }
                                className="h-8 font-mono text-xs"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <Input
                              type="text"
                              placeholder="Optional remarks..."
                              value={e.remarks}
                              onChange={(ev) =>
                                updateDayField(row.date, "remarks", ev.target.value)
                              }
                              className="h-8 text-xs flex-1 min-w-[180px]"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8 px-2 text-xs"
                              disabled={isSavingThis || bulkSaving}
                              onClick={() =>
                                setDayEdits((prev) => ({
                                  ...prev,
                                  [row.date]: { ...row.computed },
                                }))
                              }
                              title="Recompute this day"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8 px-2.5 text-xs border-destructive/40 text-destructive hover:bg-destructive/10"
                              disabled={isSavingThis || bulkSaving}
                              onClick={() => void saveSingleDay(row, "rejected")}
                            >
                              <X className="h-3.5 w-3.5 mr-1" />
                              Reject
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              className="h-8 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                              disabled={isSavingThis || bulkSaving}
                              onClick={() => void saveSingleDay(row, "approved")}
                            >
                              {isSavingThis ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                              ) : (
                                <Check className="h-3.5 w-3.5 mr-1" />
                              )}
                              Approve
                            </Button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
