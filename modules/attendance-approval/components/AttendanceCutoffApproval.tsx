"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { eachDayOfInterval, format, isValid, parseISO, subMonths } from "date-fns";
import {
  CalendarDays,
  CalendarRange,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Hourglass,
  Inbox,
  Info,
  LayoutGrid,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Table as TableIcon,
  Timer,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  grace_period?: number | null;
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
  sched_timeout?: string | null;
  ot_from?: string | null;
  ot_to?: string | null;
  duration_minutes: number;
  purpose?: string | null;
  remarks?: string | null;
  status: string;
  filed_at?: string | null;
  approved_at?: string | null;
};

type UndertimeItem = {
  undertime_id: number;
  user_id: number;
  request_date: string;
  sched_timeout?: string | null;
  actual_timeout?: string | null;
  duration_minutes: number;
  reason?: string | null;
  remarks?: string | null;
  status: string;
  filed_at?: string | null;
  approved_at?: string | null;
};

type LeaveItem = {
  leave_id: number;
  user_id: number;
  leave_type: string;
  leave_start: string;
  leave_end: string;
  total_days?: string | number | null;
  reason?: string | null;
  remarks?: string | null;
  status: string;
  is_paid?: number | boolean | null;
  filed_at?: string | null;
  approved_at?: string | null;
};

type RequestDetailModalState =
  | { kind: "ot"; item: OvertimeItem; employeeName: string }
  | { kind: "ut"; item: UndertimeItem; employeeName: string }
  | { kind: "leave"; item: LeaveItem; employeeName: string }
  | null;

function formatDateTimeDisplay(iso?: string | null): string {
  if (!iso) return "—";
  try {
    const p = parseISO(String(iso));
    if (isValid(p)) return format(p, "MMM dd, yyyy • hh:mm a");
    const fallback = new Date(String(iso));
    if (isValid(fallback)) return format(fallback, "MMM dd, yyyy • hh:mm a");
    return String(iso);
  } catch {
    return String(iso);
  }
}

function formatStatusLabel(status?: string | null): string {
  const s = String(status || "pending").trim().toLowerCase();
  if (!s) return "Pending";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function getRequestBadgeClass(kind: "ot" | "ut" | "leave", status?: string | null): string {
  const s = String(status || "pending").toLowerCase();
  if (s === "rejected" || s === "cancelled") {
    return "bg-destructive/10 text-destructive border-destructive/30";
  }
  if (s === "pending") {
    return "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30";
  }
  if (kind === "ot") {
    return "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30";
  }
  if (kind === "ut") {
    return "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30";
  }
  return "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30";
}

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

function parseLocalDateTimeMs(
  logDateYmd: string,
  timeOrDt?: string | null
): number | null {
  if (!timeOrDt) return null;
  const s = String(timeOrDt).trim();
  if (!s) return null;

  // Full date-time string: YYYY-MM-DD[T ]HH:mm(:ss)
  const fullMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (fullMatch) {
    const y = Number(fullMatch[1]);
    const mo = Number(fullMatch[2]);
    const d = Number(fullMatch[3]);
    const hh = Number(fullMatch[4]);
    const mm = Number(fullMatch[5]);
    const ss = Number(fullMatch[6] || 0);
    return new Date(y, mo - 1, d, hh, mm, ss).getTime();
  }

  // Time-only string: HH:mm(:ss) -> combine with logDateYmd
  const baseMatch = String(logDateYmd || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  const timeMatch = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (baseMatch && timeMatch) {
    const y = Number(baseMatch[1]);
    const mo = Number(baseMatch[2]);
    const d = Number(baseMatch[3]);
    const hh = Number(timeMatch[1]);
    const mm = Number(timeMatch[2]);
    const ss = Number(timeMatch[3] || 0);
    return new Date(y, mo - 1, d, hh, mm, ss).getTime();
  }

  return null;
}

function computeMinutesForLog(args: {
  dateYmd: string;
  log: AttendanceLogItem | null;
  schedule: DeptSchedule | null;
  isFlexible: boolean;
  approvedOtMinutes: number;
  noTimeOutPenalty: number;
}): DayEditValues {
  const { dateYmd, log, schedule, isFlexible, approvedOtMinutes, noTimeOutPenalty } = args;
  const FULL_DAY_MINUTES = 480;
  const graceMinutes =
    schedule?.grace_period != null && Number.isFinite(Number(schedule.grace_period))
      ? Number(schedule.grace_period)
      : 5;

  const timeInMs = parseLocalDateTimeMs(dateYmd, log?.time_in);
  const timeOutMs = parseLocalDateTimeMs(dateYmd, log?.time_out);

  // 1. Absent guard: if no time_in, everything is 0
  if (!log || timeInMs === null) {
    return {
      work_minutes: 0,
      late_minutes: 0,
      undertime_minutes: 0,
      overtime_minutes: 0,
      remarks: "",
    };
  }

  const schedStartMs = parseLocalDateTimeMs(dateYmd, schedule?.work_start || "08:00")!;
  let schedEndMs = parseLocalDateTimeMs(dateYmd, schedule?.work_end || "17:00")!;
  if (schedEndMs <= schedStartMs) {
    // Overnight department schedule (e.g. 22:00 - 06:00)
    schedEndMs += 24 * 60 * 60 * 1000;
  }

  // 2. Work minutes: always 480 (full day) when clocked in; late/undertime are tracked separately
  const workMinutes = FULL_DAY_MINUTES;

  // 3. Late calculation (with grace period & flexible schedule exemption)
  let lateMinutes = 0;
  if (timeInMs > schedEndMs) {
    lateMinutes = isFlexible ? 0 : 240;
  } else {
    const diffMins = Math.floor((timeInMs - schedStartMs) / 60000);
    if (!isFlexible && diffMins > graceMinutes) {
      lateMinutes = diffMins;
    } else {
      lateMinutes = 0;
    }
  }

  // 4. Undertime calculation (handles next-day timeOutMs & configurable missing time-out penalty)
  let undertimeMinutes = 0;
  let remarks = "";
  if (timeOutMs !== null) {
    let effectiveOutMs = timeOutMs;
    // If time_out was stored as time-only or same-day early-morning after midnight without +1d date,
    // and is before timeInMs, wrap to next day for calculation safety
    if (effectiveOutMs < timeInMs) {
      effectiveOutMs += 24 * 60 * 60 * 1000;
    }
    if (effectiveOutMs < schedEndMs) {
      undertimeMinutes = Math.floor((schedEndMs - effectiveOutMs) / 60000);
    } else {
      undertimeMinutes = 0;
    }

    // 5. Overtime calculation: excess after scheduled work_end capped by approved OT request
    let overtimeMinutes = 0;
    if (effectiveOutMs > schedEndMs && approvedOtMinutes > 0) {
      const excessOut = Math.floor((effectiveOutMs - schedEndMs) / 60000);
      overtimeMinutes = Math.min(excessOut, clampNonNegInt(approvedOtMinutes));
    }

    return {
      work_minutes: workMinutes,
      late_minutes: clampNonNegInt(lateMinutes),
      undertime_minutes: clampNonNegInt(undertimeMinutes),
      overtime_minutes: clampNonNegInt(overtimeMinutes),
      remarks,
    };
  }

  // Missing time-out: apply configurable penalty with 480-minute cap balancing
  const penalty = clampNonNegInt(noTimeOutPenalty);
  if (lateMinutes + penalty > FULL_DAY_MINUTES) {
    undertimeMinutes = Math.max(0, FULL_DAY_MINUTES - lateMinutes);
  } else {
    undertimeMinutes = penalty;
  }
  remarks = "No time-out logged";

  return {
    work_minutes: workMinutes,
    late_minutes: clampNonNegInt(lateMinutes),
    undertime_minutes: clampNonNegInt(undertimeMinutes),
    overtime_minutes: 0,
    remarks,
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
  const [showApprovedOnly, setShowApprovedOnly] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<"cards" | "summary">("cards");
  const [cardFilter, setCardFilter] = useState<"all" | "attended" | "pending" | "approved" | "requests">("attended");

  const [loading, setLoading] = useState<boolean>(true);
  const [users, setUsers] = useState<CutoffUser[]>([]);
  const [departments, setDepartments] = useState<CutoffDepartment[]>([]);
  const [schedules, setSchedules] = useState<DeptSchedule[]>([]);
  const [logs, setLogs] = useState<AttendanceLogItem[]>([]);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [overtimeRequests, setOvertimeRequests] = useState<OvertimeItem[]>([]);
  const [undertimeRequests, setUndertimeRequests] = useState<UndertimeItem[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveItem[]>([]);
  const [noTimeOutPenalty, setNoTimeOutPenalty] = useState<number>(240);

  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | null>(null);
  const [dayEdits, setDayEdits] = useState<Record<string, DayEditValues>>({});
  const [savingDate, setSavingDate] = useState<string | null>(null);
  const [bulkSaving, setBulkSaving] = useState<boolean>(false);
  const [requestDetail, setRequestDetail] = useState<RequestDetailModalState>(null);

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
      setUndertimeRequests(Array.isArray(json?.undertimeRequests) ? json.undertimeRequests : []);
      setLeaveRequests(Array.isArray(json?.leaveRequests) ? json.leaveRequests : []);
      if (typeof json?.noTimeOutPenalty === "number" && Number.isFinite(json.noTimeOutPenalty)) {
        setNoTimeOutPenalty(clampNonNegInt(json.noTimeOutPenalty));
      }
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
      if (String(ot.status || "").toLowerCase() !== "approved") continue;
      const d = String(ot.request_date || "").split("T")[0];
      const key = `${ot.user_id}:${d}`;
      map.set(key, (map.get(key) || 0) + (Number(ot.duration_minutes) || 0));
    }
    return map;
  }, [overtimeRequests]);

  const otReqsByUserDate = useMemo(() => {
    const map = new Map<string, OvertimeItem[]>();
    for (const ot of overtimeRequests) {
      const d = String(ot.request_date || "").split("T")[0];
      const key = `${ot.user_id}:${d}`;
      const list = map.get(key) || [];
      list.push(ot);
      map.set(key, list);
    }
    return map;
  }, [overtimeRequests]);

  const utReqsByUserDate = useMemo(() => {
    const map = new Map<string, UndertimeItem[]>();
    for (const ut of undertimeRequests) {
      const d = String(ut.request_date || "").split("T")[0];
      const key = `${ut.user_id}:${d}`;
      const list = map.get(key) || [];
      list.push(ut);
      map.set(key, list);
    }
    return map;
  }, [undertimeRequests]);

  const cutoffDates = useMemo(() => {
    const start = parseISO(rangeFrom);
    const end = parseISO(rangeTo);
    if (!isValid(start) || !isValid(end) || start > end) return [];
    return eachDayOfInterval({ start, end }).map((d) => format(d, "yyyy-MM-dd"));
  }, [rangeFrom, rangeTo]);

  const leaveReqsByUserDate = useMemo(() => {
    const map = new Map<string, LeaveItem[]>();
    for (const lv of leaveRequests) {
      const startStr = String(lv.leave_start || "").split("T")[0];
      const endStr = String(lv.leave_end || startStr).split("T")[0];
      if (!startStr) continue;
      for (const d of cutoffDates) {
        if (d >= startStr && d <= endStr) {
          const key = `${lv.user_id}:${d}`;
          const list = map.get(key) || [];
          list.push(lv);
          map.set(key, list);
        }
      }
    }
    return map;
  }, [leaveRequests, cutoffDates]);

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
        let approvedDays = 0;
        let totalWork = 0;
        let totalLate = 0;
        let totalUndertime = 0;
        let totalOt = 0;
        let otReqCount = 0;
        let utReqCount = 0;
        let leaveReqCount = 0;

        for (const d of cutoffDates) {
          const key = `${u.user_id}:${d}`;
          const log = logByUserDate.get(key) ?? null;
          const appr = approvalByUserDate.get(key) ?? null;
          if ((otReqsByUserDate.get(key)?.length || 0) > 0) otReqCount += 1;
          if ((utReqsByUserDate.get(key)?.length || 0) > 0) utReqCount += 1;
          if ((leaveReqsByUserDate.get(key)?.length || 0) > 0) leaveReqCount += 1;
          const hasAttendance = Boolean(
            (log && (log.time_in || log.time_out)) || (appr && Number(appr.work_minutes) > 0)
          );
          if (hasAttendance) daysAttended += 1;

          if (appr) {
            if (String(appr.status || "").toLowerCase() === "approved") {
              approvedDays += 1;
            }
            totalWork += clampNonNegInt(appr.work_minutes);
            totalLate += clampNonNegInt(appr.late_minutes);
            totalUndertime += clampNonNegInt(appr.undertime_minutes);
            totalOt += clampNonNegInt(appr.overtime_minutes);
          } else if (log && (log.time_in || log.time_out)) {
            pendingDays += 1;
            const est = computeMinutesForLog({
              dateYmd: d,
              log,
              schedule: sched,
              isFlexible: u.is_flexible_schedule,
              approvedOtMinutes: otByUserDate.get(key) || 0,
              noTimeOutPenalty,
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
          approved_days: approvedDays,
          total_work_minutes: totalWork,
          total_late_minutes: totalLate,
          total_undertime_minutes: totalUndertime,
          total_overtime_minutes: totalOt,
          ot_req_count: otReqCount,
          ut_req_count: utReqCount,
          leave_req_count: leaveReqCount,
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
    otReqsByUserDate,
    utReqsByUserDate,
    leaveReqsByUserDate,
    noTimeOutPenalty,
  ]);

  // Left-panel list: when Show Approved is active, filter to employees with approved days;
  // otherwise sort pending first, then attended
  const leftEmployees = useMemo(() => {
    const base = showApprovedOnly
      ? employeeSummaries.filter((e) => e.approved_days > 0)
      : employeeSummaries;
    return [...base].sort((a, b) => {
      if (showApprovedOnly) {
        if (b.approved_days !== a.approved_days) return b.approved_days - a.approved_days;
        return a.employee_name.localeCompare(b.employee_name);
      }
      if (b.pending_days !== a.pending_days) return b.pending_days - a.pending_days;
      if (b.days_attended !== a.days_attended) return b.days_attended - a.days_attended;
      return a.employee_name.localeCompare(b.employee_name);
    });
  }, [employeeSummaries, showApprovedOnly]);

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
        dateYmd: d,
        log,
        schedule: selectedSchedule,
        isFlexible: selectedEmployee.is_flexible_schedule,
        approvedOtMinutes: approvedOt,
        noTimeOutPenalty,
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

      const otReqs = otReqsByUserDate.get(key) || [];
      const utReqs = utReqsByUserDate.get(key) || [];
      const leaveReqs = leaveReqsByUserDate.get(key) || [];
      const hasRequests = otReqs.length > 0 || utReqs.length > 0 || leaveReqs.length > 0;

      return {
        date: d,
        log,
        approval: appr,
        approval_id: appr ? Number(appr.approval_id ?? appr.id ?? 0) || null : null,
        hasAttendance,
        isPending,
        hasRequests,
        otReqs,
        utReqs,
        leaveReqs,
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
    otReqsByUserDate,
    utReqsByUserDate,
    leaveReqsByUserDate,
    selectedSchedule,
    noTimeOutPenalty,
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
  const approvedDayCount = useMemo(
    () => allSelectedDayRows.filter((r) => String(r.status || "").toLowerCase() === "approved").length,
    [allSelectedDayRows]
  );
  const requestsDayCount = useMemo(
    () => allSelectedDayRows.filter((r) => r.hasRequests).length,
    [allSelectedDayRows]
  );

  const visibleDayRows = useMemo(() => {
    if (cardFilter === "attended") return allSelectedDayRows.filter((r) => r.hasAttendance);
    if (cardFilter === "pending") return allSelectedDayRows.filter((r) => r.isPending);
    if (cardFilter === "approved") {
      return allSelectedDayRows.filter((r) => String(r.status || "").toLowerCase() === "approved");
    }
    if (cardFilter === "requests") return allSelectedDayRows.filter((r) => r.hasRequests);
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

            <Button
              type="button"
              variant={showApprovedOnly ? "default" : "outline"}
              size="sm"
              className={cn(
                "h-9 gap-1.5",
                showApprovedOnly && "bg-emerald-600 hover:bg-emerald-700 text-white"
              )}
              onClick={() => {
                setShowApprovedOnly((prev) => {
                  const next = !prev;
                  setCardFilter(next ? "approved" : "attended");
                  return next;
                });
              }}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {showApprovedOnly ? "Showing Approved" : "Show Approved"}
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
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-sm">{s.employee_name}</span>
                        {s.is_flexible_schedule && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                            Flex
                          </Badge>
                        )}
                        {s.ot_req_count > 0 && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30">
                            OT ({s.ot_req_count})
                          </Badge>
                        )}
                        {s.ut_req_count > 0 && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/30">
                            UT ({s.ut_req_count})
                          </Badge>
                        )}
                        {s.leave_req_count > 0 && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30">
                            Leave ({s.leave_req_count})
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
                        {showApprovedOnly ? (
                          <Badge className="shrink-0 bg-emerald-500/15 text-emerald-700 border-emerald-500/30 text-[10px]">
                            {emp.approved_days} approved
                          </Badge>
                        ) : emp.pending_days > 0 ? (
                          <Badge className="shrink-0 bg-amber-500/15 text-amber-600 border-amber-500/30 text-[10px]">
                            {emp.pending_days} pending
                          </Badge>
                        ) : emp.approved_days > 0 ? (
                          <Badge className="shrink-0 bg-emerald-500/15 text-emerald-700 border-emerald-500/30 text-[10px]">
                            {emp.approved_days} approved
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
                      {(emp.ot_req_count > 0 || emp.ut_req_count > 0 || emp.leave_req_count > 0) && (
                        <div className="flex flex-wrap items-center gap-1 mt-1.5">
                          {emp.ot_req_count > 0 && (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30">
                              OT {emp.ot_req_count}
                            </Badge>
                          )}
                          {emp.ut_req_count > 0 && (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/30">
                              UT {emp.ut_req_count}
                            </Badge>
                          )}
                          {emp.leave_req_count > 0 && (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30">
                              Leave {emp.leave_req_count}
                            </Badge>
                          )}
                        </div>
                      )}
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
                    <Button
                      type="button"
                      size="sm"
                      variant={cardFilter === "approved" ? "default" : "outline"}
                      className={cn(
                        "h-7 px-2.5 text-xs",
                        cardFilter === "approved" && "bg-emerald-600 hover:bg-emerald-700 text-white"
                      )}
                      onClick={() => setCardFilter("approved")}
                    >
                      Approved ({approvedDayCount})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={cardFilter === "requests" ? "default" : "outline"}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setCardFilter("requests")}
                    >
                      OT / UT / Leave ({requestsDayCount})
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

                              {row.otReqs.map((ot) => (
                                <button
                                  key={`ot-${ot.overtime_id}`}
                                  type="button"
                                  onClick={() =>
                                    setRequestDetail({
                                      kind: "ot",
                                      item: ot,
                                      employeeName: selectedEmployee.employee_name,
                                    })
                                  }
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold cursor-pointer transition-all hover:opacity-85 active:scale-95",
                                    getRequestBadgeClass("ot", ot.status)
                                  )}
                                  title="Click to view Overtime request details"
                                >
                                  <Timer className="h-3 w-3" />
                                  <span>
                                    OT: {formatStatusLabel(ot.status)}
                                    {ot.duration_minutes ? ` (${ot.duration_minutes}m)` : ""}
                                  </span>
                                  <Info className="h-2.5 w-2.5 opacity-70" />
                                </button>
                              ))}

                              {row.utReqs.map((ut) => (
                                <button
                                  key={`ut-${ut.undertime_id}`}
                                  type="button"
                                  onClick={() =>
                                    setRequestDetail({
                                      kind: "ut",
                                      item: ut,
                                      employeeName: selectedEmployee.employee_name,
                                    })
                                  }
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold cursor-pointer transition-all hover:opacity-85 active:scale-95",
                                    getRequestBadgeClass("ut", ut.status)
                                  )}
                                  title="Click to view Undertime request details"
                                >
                                  <Hourglass className="h-3 w-3" />
                                  <span>
                                    UT: {formatStatusLabel(ut.status)}
                                    {ut.duration_minutes ? ` (${ut.duration_minutes}m)` : ""}
                                  </span>
                                  <Info className="h-2.5 w-2.5 opacity-70" />
                                </button>
                              ))}

                              {row.leaveReqs.map((lv) => (
                                <button
                                  key={`lv-${lv.leave_id}`}
                                  type="button"
                                  onClick={() =>
                                    setRequestDetail({
                                      kind: "leave",
                                      item: lv,
                                      employeeName: selectedEmployee.employee_name,
                                    })
                                  }
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize cursor-pointer transition-all hover:opacity-85 active:scale-95",
                                    getRequestBadgeClass("leave", lv.status)
                                  )}
                                  title="Click to view Leave request details"
                                >
                                  <CalendarDays className="h-3 w-3" />
                                  <span>
                                    {lv.leave_type ? `${lv.leave_type} Leave` : "Leave"}:{" "}
                                    {formatStatusLabel(lv.status)}
                                  </span>
                                  <Info className="h-2.5 w-2.5 opacity-70" />
                                </button>
                              ))}
                            </div>

                            {row.log && (
                              <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
                                <Clock className="h-3.5 w-3.5" />
                                <span>In: {formatTime12h(row.log.time_in)}</span>
                                <span>•</span>
                                <span className="inline-flex items-center gap-1">
                                  Out: {formatTime12h(row.log.time_out)}
                                  {row.log.time_out &&
                                    String(row.log.time_out).match(/^(\d{4}-\d{2}-\d{2})[T\s]/)?.[1] &&
                                    String(row.log.time_out).slice(0, 10) > row.date && (
                                      <Badge
                                        variant="outline"
                                        className="text-[9px] px-1 py-0 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30"
                                        title={`Next day: ${formatDisplayDate(String(row.log.time_out).slice(0, 10))}`}
                                      >
                                        +1d
                                      </Badge>
                                    )}
                                </span>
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
                              {row.status === "approved" ? "Save Changes" : "Approve"}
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

      {/* Request Information Modal (OT / UT / Leave) */}
      <Dialog
        open={Boolean(requestDetail)}
        onOpenChange={(open) => {
          if (!open) setRequestDetail(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          {requestDetail?.kind === "ot" && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-300">
                    <Timer className="h-4 w-4" />
                  </div>
                  <div>
                    <DialogTitle className="text-base">Overtime Request Details</DialogTitle>
                    <DialogDescription className="text-xs">
                      {requestDetail.employeeName} •{" "}
                      {formatDisplayDate(String(requestDetail.item.request_date || "").split("T")[0])}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>
              <div className="space-y-3 text-sm pt-1">
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground text-xs">Status</span>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs font-semibold",
                      getRequestBadgeClass("ot", requestDetail.item.status)
                    )}
                  >
                    {formatStatusLabel(requestDetail.item.status)}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-muted-foreground block">OT Time Window</span>
                    <span className="font-mono font-semibold">
                      {formatTime12h(requestDetail.item.ot_from)} –{" "}
                      {formatTime12h(requestDetail.item.ot_to)}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Duration</span>
                    <span className="font-mono font-semibold">
                      {requestDetail.item.duration_minutes || 0} mins (
                      {fmtMinutesToHHMM(requestDetail.item.duration_minutes || 0)})
                    </span>
                  </div>
                  {requestDetail.item.sched_timeout && (
                    <div>
                      <span className="text-muted-foreground block">Scheduled Out</span>
                      <span className="font-mono font-semibold">
                        {formatTime12h(requestDetail.item.sched_timeout)}
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="text-muted-foreground block">Filed At</span>
                    <span>{formatDateTimeDisplay(requestDetail.item.filed_at)}</span>
                  </div>
                  {requestDetail.item.approved_at && (
                    <div className="col-span-2">
                      <span className="text-muted-foreground block">Reviewed At</span>
                      <span>{formatDateTimeDisplay(requestDetail.item.approved_at)}</span>
                    </div>
                  )}
                </div>
                <div className="rounded-lg bg-muted/40 p-3 text-xs space-y-1">
                  <span className="text-muted-foreground font-medium block">Purpose</span>
                  <p className="text-foreground whitespace-pre-wrap">
                    {requestDetail.item.purpose || "No purpose provided."}
                  </p>
                </div>
                {requestDetail.item.remarks && (
                  <div className="rounded-lg bg-muted/40 p-3 text-xs space-y-1">
                    <span className="text-muted-foreground font-medium block">Approver Remarks</span>
                    <p className="text-foreground whitespace-pre-wrap">
                      {requestDetail.item.remarks}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}

          {requestDetail?.kind === "ut" && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-orange-500/10 text-orange-600 dark:text-orange-300">
                    <Hourglass className="h-4 w-4" />
                  </div>
                  <div>
                    <DialogTitle className="text-base">Undertime Request Details</DialogTitle>
                    <DialogDescription className="text-xs">
                      {requestDetail.employeeName} •{" "}
                      {formatDisplayDate(String(requestDetail.item.request_date || "").split("T")[0])}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>
              <div className="space-y-3 text-sm pt-1">
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground text-xs">Status</span>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs font-semibold",
                      getRequestBadgeClass("ut", requestDetail.item.status)
                    )}
                  >
                    {formatStatusLabel(requestDetail.item.status)}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-muted-foreground block">Scheduled Timeout</span>
                    <span className="font-mono font-semibold">
                      {formatTime12h(requestDetail.item.sched_timeout)}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Actual Timeout</span>
                    <span className="font-mono font-semibold">
                      {formatTime12h(requestDetail.item.actual_timeout)}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Duration</span>
                    <span className="font-mono font-semibold">
                      {requestDetail.item.duration_minutes || 0} mins (
                      {fmtMinutesToHHMM(requestDetail.item.duration_minutes || 0)})
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Filed At</span>
                    <span>{formatDateTimeDisplay(requestDetail.item.filed_at)}</span>
                  </div>
                  {requestDetail.item.approved_at && (
                    <div className="col-span-2">
                      <span className="text-muted-foreground block">Reviewed At</span>
                      <span>{formatDateTimeDisplay(requestDetail.item.approved_at)}</span>
                    </div>
                  )}
                </div>
                <div className="rounded-lg bg-muted/40 p-3 text-xs space-y-1">
                  <span className="text-muted-foreground font-medium block">Reason</span>
                  <p className="text-foreground whitespace-pre-wrap">
                    {requestDetail.item.reason || "No reason provided."}
                  </p>
                </div>
                {requestDetail.item.remarks && (
                  <div className="rounded-lg bg-muted/40 p-3 text-xs space-y-1">
                    <span className="text-muted-foreground font-medium block">Approver Remarks</span>
                    <p className="text-foreground whitespace-pre-wrap">
                      {requestDetail.item.remarks}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}

          {requestDetail?.kind === "leave" && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-300">
                    <CalendarDays className="h-4 w-4" />
                  </div>
                  <div>
                    <DialogTitle className="text-base capitalize">
                      {requestDetail.item.leave_type || "Leave"} Leave Request Details
                    </DialogTitle>
                    <DialogDescription className="text-xs">
                      {requestDetail.employeeName}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>
              <div className="space-y-3 text-sm pt-1">
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground text-xs">Status</span>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs font-semibold",
                      getRequestBadgeClass("leave", requestDetail.item.status)
                    )}
                  >
                    {formatStatusLabel(requestDetail.item.status)}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-muted-foreground block">Leave Period</span>
                    <span className="font-medium">
                      {formatDisplayDate(String(requestDetail.item.leave_start || "").split("T")[0])} –{" "}
                      {formatDisplayDate(String(requestDetail.item.leave_end || "").split("T")[0])}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Total Days</span>
                    <span className="font-mono font-semibold">
                      {requestDetail.item.total_days ?? "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Pay Status</span>
                    <span className="font-medium">
                      {requestDetail.item.is_paid === 1 || requestDetail.item.is_paid === true
                        ? "Paid"
                        : requestDetail.item.is_paid === 0 || requestDetail.item.is_paid === false
                          ? "Unpaid"
                          : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Filed At</span>
                    <span>{formatDateTimeDisplay(requestDetail.item.filed_at)}</span>
                  </div>
                  {requestDetail.item.approved_at && (
                    <div className="col-span-2">
                      <span className="text-muted-foreground block">Reviewed At</span>
                      <span>{formatDateTimeDisplay(requestDetail.item.approved_at)}</span>
                    </div>
                  )}
                </div>
                <div className="rounded-lg bg-muted/40 p-3 text-xs space-y-1">
                  <span className="text-muted-foreground font-medium block">Reason</span>
                  <p className="text-foreground whitespace-pre-wrap">
                    {requestDetail.item.reason || "No reason provided."}
                  </p>
                </div>
                {requestDetail.item.remarks && (
                  <div className="rounded-lg bg-muted/40 p-3 text-xs space-y-1">
                    <span className="text-muted-foreground font-medium block">Approver Remarks</span>
                    <p className="text-foreground whitespace-pre-wrap">
                      {requestDetail.item.remarks}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
