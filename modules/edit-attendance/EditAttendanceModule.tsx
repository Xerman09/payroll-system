"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  addDays,
  eachDayOfInterval,
  format,
  isValid,
  parseISO,
  subDays,
  subMonths,
} from "date-fns";
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Clock,
  Eraser,
  Eye,
  EyeOff,
  Inbox,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  User,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

type EmployeeMeta = {
  user_id: number;
  user_fname: string;
  user_lname: string;
  employee_name: string;
  department_id: number | null;
  department_name: string | null;
  is_deleted: boolean;
};

type DepartmentMeta = {
  department_id: number;
  department_name: string;
};

type AttendanceLogRaw = {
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

type TimeFields = {
  time_in: string;
  lunch_start: string;
  lunch_end: string;
  break_start: string;
  break_end: string;
  time_out: string;
  time_out_next_day: boolean;
};

const EMPTY_TIMES: TimeFields = {
  time_in: "",
  lunch_start: "",
  lunch_end: "",
  break_start: "",
  break_end: "",
  time_out: "",
  time_out_next_day: false,
};

function isNextDayDateTime(logDate: string, src: string | null | undefined): boolean {
  if (!src || !logDate) return false;
  const s = String(src).trim();
  const baseDate = String(logDate).split("T")[0];
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[T\s]/);
  if (!m) return false;
  return m[1] > baseDate;
}

function buildLocalDateTime(
  logDate: string,
  hhmm: string,
  nextDay = false
): string | null {
  if (!hhmm) return null;
  const base = parseISO(logDate);
  const datePart = nextDay && isValid(base) ? format(addDays(base, 1), "yyyy-MM-dd") : logDate;
  return `${datePart}T${hhmm}:00`;
}

function normalizeToHHMM(src: string | null | undefined): string {
  if (!src) return "";
  let s = String(src).trim();
  if (s.includes("T")) s = s.split("T")[1] || "";
  if (s.includes(" ")) s = s.split(" ").pop() || "";
  s = s.replace(/Z$/i, "").replace(/[+-]\d{2}:\d{2}$/, "");
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d{1,3})?)?$/);
  if (m) return `${m[1].padStart(2, "0")}:${m[2].padStart(2, "0")}`;
  return "";
}

function hasAnyTime(t: TimeFields): boolean {
  return Boolean(
    t.time_in ||
      t.lunch_start ||
      t.lunch_end ||
      t.break_start ||
      t.break_end ||
      t.time_out
  );
}

function ClearableTimeInput({
  value,
  onChange,
  ariaLabel,
  className,
  showNextDayToggle,
  isNextDay,
  onToggleNextDay,
}: {
  value: string;
  onChange: (next: string) => void;
  ariaLabel?: string;
  className?: string;
  showNextDayToggle?: boolean;
  isNextDay?: boolean;
  onToggleNextDay?: () => void;
}) {
  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Input
        type="time"
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 font-mono text-xs flex-1 min-w-[104px]"
      />
      {showNextDayToggle && onToggleNextDay && (
        <Button
          type="button"
          variant={isNextDay ? "default" : "outline"}
          size="sm"
          disabled={!value}
          className={cn(
            "h-7 px-1.5 text-[10px] font-mono shrink-0",
            isNextDay
              ? "bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600"
              : "text-muted-foreground hover:text-foreground"
          )}
          onClick={onToggleNextDay}
          title={
            isNextDay
              ? "Time Out is set to Next Day (+1 day). Click to switch back to same day."
              : "Set Time Out to Next Day (+1 day) for overnight shifts"
          }
          aria-pressed={Boolean(isNextDay)}
        >
          +1d
        </Button>
      )}
      {value && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
          onClick={() => onChange("")}
          title="Clear time"
          aria-label={`Clear ${ariaLabel || "time"}`}
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}

function formatDisplayDate(ymd: string, pattern = "MMM dd, yyyy"): string {
  try {
    const parsed = parseISO(ymd);
    if (isValid(parsed)) return format(parsed, pattern);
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
    const today = new Date();
    return {
      from: format(subDays(today, 19), "yyyy-MM-dd"),
      to: format(today, "yyyy-MM-dd"),
    };
  }
  const baseDate = new Date(y, m - 1, 1);
  if (cutoff === "11-25") {
    return {
      from: `${yStr}-${mStr}-11`,
      to: `${yStr}-${mStr}-25`,
    };
  }
  // 26 of previous month to 10 of selected month
  const prevMonth = subMonths(baseDate, 1);
  const prevYm = format(prevMonth, "yyyy-MM");
  return {
    from: `${prevYm}-26`,
    to: `${yStr}-${mStr}-10`,
  };
}

function areTimesEqual(a: TimeFields, b: TimeFields): boolean {
  return (
    a.time_in === b.time_in &&
    a.lunch_start === b.lunch_start &&
    a.lunch_end === b.lunch_end &&
    a.break_start === b.break_start &&
    a.break_end === b.break_end &&
    a.time_out === b.time_out &&
    a.time_out_next_day === b.time_out_next_day
  );
}

export function EditAttendanceModule({
  embedded = false,
  companyName,
}: {
  embedded?: boolean;
  companyName?: string;
} = {}) {
  const [users, setUsers] = useState<EmployeeMeta[]>([]);
  const [departments, setDepartments] = useState<DepartmentMeta[]>([]);
  const [metaLoading, setMetaLoading] = useState(true);

  // Per-employee tab state
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number>(0);
  const [empPickerOpen, setEmpPickerOpen] = useState(false);
  const [showInactiveEmp, setShowInactiveEmp] = useState(false);
  const [cutoff, setCutoff] = useState<"26-10" | "11-25">("11-25");
  const [monthPick, setMonthPick] = useState<string>(() =>
    format(new Date(), "yyyy-MM")
  );
  const [dateFrom, setDateFrom] = useState<string>(() =>
    format(subDays(new Date(), 19), "yyyy-MM-dd")
  );
  const [dateTo, setDateTo] = useState<string>(() =>
    format(new Date(), "yyyy-MM-dd")
  );
  const [quickDay, setQuickDay] = useState<string>("");
  const [empLogs, setEmpLogs] = useState<AttendanceLogRaw[]>([]);
  const [empLogsLoading, setEmpLogsLoading] = useState(false);
  const [empEditMap, setEmpEditMap] = useState<Record<string, TimeFields>>({});
  const [empSavingKey, setEmpSavingKey] = useState<string | null>(null);
  const [empBulkSaving, setEmpBulkSaving] = useState(false);

  // Create Date Dialog state (By Employee)
  const [createDateOpen, setCreateDateOpen] = useState(false);
  const [createDateValue, setCreateDateValue] = useState<string>(() =>
    format(new Date(), "yyyy-MM-dd")
  );
  const [createTimes, setCreateTimes] = useState<TimeFields>({ ...EMPTY_TIMES });
  const [creatingDateLog, setCreatingDateLog] = useState(false);

  // By-date (Daily) tab state
  const [dailyDate, setDailyDate] = useState<string>(() =>
    format(new Date(), "yyyy-MM-dd")
  );
  const [dailyDeptFilter, setDailyDeptFilter] = useState<string>("ALL");
  const [dailySearch, setDailySearch] = useState<string>("");
  const [dailyShowInactive, setDailyShowInactive] = useState<boolean>(false);
  const [dailyLogs, setDailyLogs] = useState<AttendanceLogRaw[]>([]);
  const [dailyLoading, setDailyLoading] = useState(false);
  const [dailyEditMap, setDailyEditMap] = useState<Record<number, TimeFields>>({});
  const [dailySavingUserId, setDailySavingUserId] = useState<number | null>(null);
  const [dailyBulkSaving, setDailyBulkSaving] = useState(false);

  // Load users & departments once
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setMetaLoading(true);
        const res = await fetch("/api/attendance/edit-logs?mode=meta", {
          cache: "no-store",
        });
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(json?.error || "Failed to load employees and departments");
        }
        if (!alive) return;
        setUsers(Array.isArray(json?.users) ? json.users : []);
        setDepartments(Array.isArray(json?.departments) ? json.departments : []);
      } catch (err: unknown) {
        if (!alive) return;
        const msg = err instanceof Error ? err.message : "Failed to load metadata";
        toast.error(msg);
      } finally {
        if (alive) setMetaLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const selectableEmployees = useMemo(() => {
    return showInactiveEmp ? users : users.filter((u) => !u.is_deleted);
  }, [users, showInactiveEmp]);

  const selectedEmployee = useMemo(
    () => users.find((u) => u.user_id === selectedEmployeeId) ?? null,
    [users, selectedEmployeeId]
  );

  // Effective range for per-employee tab
  const effectiveFrom = quickDay || dateFrom;
  const effectiveTo = quickDay || dateTo;

  const syncEmpEditMapFromLogs = useCallback(
    (logs: AttendanceLogRaw[], fromStr: string, toStr: string) => {
      if (!fromStr || !toStr) {
        setEmpEditMap({});
        return;
      }
      const start = parseISO(fromStr);
      const end = parseISO(toStr);
      if (!isValid(start) || !isValid(end) || start > end) {
        setEmpEditMap({});
        return;
      }
      const byDate = new Map<string, AttendanceLogRaw>();
      for (const log of logs) {
        const d = String(log.log_date || "").split("T")[0];
        if (d) byDate.set(d, log);
      }
      const next: Record<string, TimeFields> = {};
      for (const d of eachDayOfInterval({ start, end })) {
        const ymd = format(d, "yyyy-MM-dd");
        const existing = byDate.get(ymd);
        next[ymd] = existing
          ? {
              time_in: normalizeToHHMM(existing.time_in),
              lunch_start: normalizeToHHMM(existing.lunch_start),
              lunch_end: normalizeToHHMM(existing.lunch_end),
              break_start: normalizeToHHMM(existing.break_start),
              break_end: normalizeToHHMM(existing.break_end),
              time_out: normalizeToHHMM(existing.time_out),
              time_out_next_day: isNextDayDateTime(ymd, existing.time_out),
            }
          : { ...EMPTY_TIMES };
      }
      setEmpEditMap(next);
    },
    []
  );

  const loadEmployeeLogs = useCallback(async () => {
    if (!selectedEmployeeId || !effectiveFrom || !effectiveTo) {
      setEmpLogs([]);
      setEmpEditMap({});
      return;
    }
    try {
      setEmpLogsLoading(true);
      const sp = new URLSearchParams({
        employeeId: String(selectedEmployeeId),
        from: effectiveFrom,
        to: effectiveTo,
      });
      const res = await fetch(`/api/attendance/edit-logs?${sp.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load employee attendance logs");
      }
      const fetched: AttendanceLogRaw[] = Array.isArray(json?.data) ? json.data : [];
      setEmpLogs(fetched);
      syncEmpEditMapFromLogs(fetched, effectiveFrom, effectiveTo);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load logs";
      toast.error(msg);
    } finally {
      setEmpLogsLoading(false);
    }
  }, [selectedEmployeeId, effectiveFrom, effectiveTo, syncEmpEditMapFromLogs]);

  useEffect(() => {
    void loadEmployeeLogs();
  }, [loadEmployeeLogs]);

  // Build rows for every day in [effectiveFrom, effectiveTo] (newest first)
  const employeeDayRows = useMemo(() => {
    if (!selectedEmployeeId || !effectiveFrom || !effectiveTo) return [];
    const start = parseISO(effectiveFrom);
    const end = parseISO(effectiveTo);
    if (!isValid(start) || !isValid(end) || start > end) return [];

    const byDate = new Map<string, AttendanceLogRaw>();
    for (const log of empLogs) {
      const d = String(log.log_date || "").split("T")[0];
      if (d) byDate.set(d, log);
    }

    const days = eachDayOfInterval({ start, end }).reverse();
    return days.map((d) => {
      const ymd = format(d, "yyyy-MM-dd");
      const existing = byDate.get(ymd) ?? null;
      const initial: TimeFields = existing
        ? {
            time_in: normalizeToHHMM(existing.time_in),
            lunch_start: normalizeToHHMM(existing.lunch_start),
            lunch_end: normalizeToHHMM(existing.lunch_end),
            break_start: normalizeToHHMM(existing.break_start),
            break_end: normalizeToHHMM(existing.break_end),
            time_out: normalizeToHHMM(existing.time_out),
            time_out_next_day: isNextDayDateTime(ymd, existing.time_out),
          }
        : { ...EMPTY_TIMES };

      return {
        key: ymd,
        log_date: ymd,
        log_id: existing?.log_id ?? null,
        is_missing: !existing,
        approve_status: existing?.approve_status ?? null,
        initial,
      };
    });
  }, [selectedEmployeeId, effectiveFrom, effectiveTo, empLogs]);

  const dirtyEmpRows = useMemo(() => {
    return employeeDayRows.filter((r) => {
      const cur = empEditMap[r.key];
      if (!cur) return false;
      return !areTimesEqual(cur, r.initial);
    });
  }, [employeeDayRows, empEditMap]);

  const updateEmpTime = (
    dateKey: string,
    field: Exclude<keyof TimeFields, "time_out_next_day">,
    value: string
  ) => {
    setEmpEditMap((prev) => {
      const cur = prev[dateKey] ?? EMPTY_TIMES;
      return {
        ...prev,
        [dateKey]: {
          ...cur,
          [field]: value,
          ...(field === "time_out" && !value ? { time_out_next_day: false } : {}),
        },
      };
    });
  };

  const toggleEmpNextDay = (dateKey: string) => {
    setEmpEditMap((prev) => {
      const cur = prev[dateKey] ?? EMPTY_TIMES;
      return {
        ...prev,
        [dateKey]: {
          ...cur,
          time_out_next_day: !cur.time_out_next_day,
        },
      };
    });
  };

  const resetEmpRow = (dateKey: string, initial: TimeFields) => {
    setEmpEditMap((prev) => ({
      ...prev,
      [dateKey]: { ...initial },
    }));
  };

  const clearEmpRowTimes = (dateKey: string) => {
    setEmpEditMap((prev) => ({
      ...prev,
      [dateKey]: { ...EMPTY_TIMES },
    }));
  };

  const openCreateDateDialog = () => {
    setCreateDateValue(quickDay || format(new Date(), "yyyy-MM-dd"));
    setCreateTimes({ ...EMPTY_TIMES });
    setCreateDateOpen(true);
  };

  const handleCreateDateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmployee) return;
    if (!createDateValue) {
      toast.error("Please select a date.");
      return;
    }
    setCreatingDateLog(true);
    try {
      const existing = empLogs.find(
        (l) => String(l.log_date || "").split("T")[0] === createDateValue
      );
      const res = await fetch("/api/attendance/edit-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              log_id: existing?.log_id ?? null,
              user_id: selectedEmployee.user_id,
              department_id: selectedEmployee.department_id,
              log_date: createDateValue,
              ...createTimes,
            },
          ],
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to create attendance log");
      }
      const savedResult = Array.isArray(json?.results) ? json.results[0] : null;
      const savedLogId = Number(savedResult?.log_id ?? existing?.log_id ?? 0);
      const updatedLog: AttendanceLogRaw = {
        log_id: savedLogId,
        user_id: selectedEmployee.user_id,
        department_id: Number(selectedEmployee.department_id ?? 0),
        log_date: createDateValue,
        time_in: createTimes.time_in || null,
        lunch_start: createTimes.lunch_start || null,
        lunch_end: createTimes.lunch_end || null,
        break_start: createTimes.break_start || null,
        break_end: createTimes.break_end || null,
        time_out:
          savedResult?.time_out ??
          buildLocalDateTime(createDateValue, createTimes.time_out, createTimes.time_out_next_day),
        approve_status: existing?.approve_status ?? "pending",
      };
      setEmpLogs((prev) => {
        const idx = prev.findIndex(
          (l) => String(l.log_date || "").split("T")[0] === createDateValue
        );
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = { ...copy[idx], ...updatedLog };
          return copy;
        }
        return [updatedLog, ...prev];
      });
      setEmpEditMap((prev) => ({ ...prev, [createDateValue]: { ...createTimes } }));

      // Expand visible date range if created date is outside current range
      if (quickDay && quickDay !== createDateValue) {
        setQuickDay(createDateValue);
      } else if (!quickDay) {
        if (dateFrom && createDateValue < dateFrom) setDateFrom(createDateValue);
        if (dateTo && createDateValue > dateTo) setDateTo(createDateValue);
      }

      toast.success(
        existing
          ? `Updated attendance log for ${formatDisplayDate(createDateValue)}.`
          : `Created attendance log for ${formatDisplayDate(createDateValue)}.`
      );
      setCreateDateOpen(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to create attendance log";
      toast.error(msg);
    } finally {
      setCreatingDateLog(false);
    }
  };

  const saveEmpRow = async (row: (typeof employeeDayRows)[number]) => {
    if (!selectedEmployee) return;
    const cur = empEditMap[row.key] ?? row.initial;
    setEmpSavingKey(row.key);
    try {
      const res = await fetch("/api/attendance/edit-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              log_id: row.log_id,
              user_id: selectedEmployee.user_id,
              department_id: selectedEmployee.department_id,
              log_date: row.log_date,
              ...cur,
            },
          ],
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to save attendance log");
      }
      const savedResult = Array.isArray(json?.results) ? json.results[0] : null;
      const savedLogId = Number(savedResult?.log_id ?? row.log_id ?? 0);
      const updatedLog: AttendanceLogRaw = {
        log_id: savedLogId,
        user_id: selectedEmployee.user_id,
        department_id: Number(selectedEmployee.department_id ?? 0),
        log_date: row.log_date,
        time_in: cur.time_in || null,
        lunch_start: cur.lunch_start || null,
        lunch_end: cur.lunch_end || null,
        break_start: cur.break_start || null,
        break_end: cur.break_end || null,
        time_out:
          savedResult?.time_out ??
          buildLocalDateTime(row.log_date, cur.time_out, cur.time_out_next_day),
        approve_status: row.approve_status ?? "pending",
      };
      setEmpLogs((prev) => {
        const idx = prev.findIndex((l) => String(l.log_date || "").split("T")[0] === row.log_date);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = { ...copy[idx], ...updatedLog };
          return copy;
        }
        return [updatedLog, ...prev];
      });
      setEmpEditMap((prev) => ({ ...prev, [row.key]: { ...cur } }));
      toast.success(
        row.is_missing
          ? `Created attendance log for ${formatDisplayDate(row.log_date)}.`
          : `Saved attendance log for ${formatDisplayDate(row.log_date)}.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save";
      toast.error(msg);
    } finally {
      setEmpSavingKey(null);
    }
  };

  const saveAllEmpModified = async () => {
    if (!selectedEmployee || dirtyEmpRows.length === 0) {
      toast.info("No modified rows to save.");
      return;
    }
    setEmpBulkSaving(true);
    try {
      const items = dirtyEmpRows.map((row) => ({
        log_id: row.log_id,
        user_id: selectedEmployee.user_id,
        department_id: selectedEmployee.department_id,
        log_date: row.log_date,
        ...(empEditMap[row.key] ?? row.initial),
      }));
      const res = await fetch("/api/attendance/edit-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to save attendance logs");
      }
      const resMap = new Map<string, number>();
      if (Array.isArray(json?.results)) {
        for (const r of json.results as Array<{ log_date?: string; log_id?: number }>) {
          if (r.log_date && r.log_id) resMap.set(r.log_date, Number(r.log_id));
        }
      }
      setEmpLogs((prev) => {
        const byDate = new Map<string, AttendanceLogRaw>();
        for (const l of prev) {
          byDate.set(String(l.log_date || "").split("T")[0], l);
        }
        for (const item of items) {
          const existing = byDate.get(item.log_date);
          const resolvedId = resMap.get(item.log_date) ?? item.log_id ?? existing?.log_id ?? 0;
          byDate.set(item.log_date, {
            ...(existing ?? {
              user_id: selectedEmployee.user_id,
              department_id: Number(selectedEmployee.department_id ?? 0),
              log_date: item.log_date,
              approve_status: "pending",
            }),
            log_id: resolvedId,
            time_in: item.time_in || null,
            lunch_start: item.lunch_start || null,
            lunch_end: item.lunch_end || null,
            break_start: item.break_start || null,
            break_end: item.break_end || null,
            time_out: buildLocalDateTime(item.log_date, item.time_out, item.time_out_next_day),
          });
        }
        return Array.from(byDate.values());
      });
      toast.success(
        `Saved ${items.length} attendance log${items.length === 1 ? "" : "s"}.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save changes";
      toast.error(msg);
    } finally {
      setEmpBulkSaving(false);
    }
  };

  // ==================== BY-DATE (DAILY) TAB ====================

  const syncDailyEditMap = useCallback(
    (userList: EmployeeMeta[], logs: AttendanceLogRaw[], dateStr: string) => {
      const byUser = new Map<number, AttendanceLogRaw>();
      for (const log of logs) {
        byUser.set(Number(log.user_id), log);
      }
      const next: Record<number, TimeFields> = {};
      for (const u of userList) {
        const existing = byUser.get(u.user_id);
        next[u.user_id] = existing
          ? {
              time_in: normalizeToHHMM(existing.time_in),
              lunch_start: normalizeToHHMM(existing.lunch_start),
              lunch_end: normalizeToHHMM(existing.lunch_end),
              break_start: normalizeToHHMM(existing.break_start),
              break_end: normalizeToHHMM(existing.break_end),
              time_out: normalizeToHHMM(existing.time_out),
              time_out_next_day: isNextDayDateTime(dateStr, existing.time_out),
            }
          : { ...EMPTY_TIMES };
      }
      setDailyEditMap(next);
    },
    []
  );

  const loadDailyLogs = useCallback(async () => {
    if (!dailyDate) return;
    try {
      setDailyLoading(true);
      const sp = new URLSearchParams({ date: dailyDate });
      const res = await fetch(`/api/attendance/edit-logs?${sp.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load daily attendance logs");
      }
      const fetched: AttendanceLogRaw[] = Array.isArray(json?.data) ? json.data : [];
      setDailyLogs(fetched);
      syncDailyEditMap(users, fetched, dailyDate);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load daily logs";
      toast.error(msg);
    } finally {
      setDailyLoading(false);
    }
  }, [dailyDate, users, syncDailyEditMap]);

  useEffect(() => {
    void loadDailyLogs();
  }, [loadDailyLogs]);

  const dailyCombinedRows = useMemo(() => {
    const byUser = new Map<number, AttendanceLogRaw>();
    for (const log of dailyLogs) {
      byUser.set(Number(log.user_id), log);
    }

    const q = dailySearch.trim().toLowerCase();
    return users
      .filter((u) => {
        if (!dailyShowInactive && u.is_deleted) return false;
        if (
          dailyDeptFilter !== "ALL" &&
          String(u.department_id ?? "") !== dailyDeptFilter
        ) {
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
        const existing = byUser.get(u.user_id) ?? null;
        const initial: TimeFields = existing
          ? {
              time_in: normalizeToHHMM(existing.time_in),
              lunch_start: normalizeToHHMM(existing.lunch_start),
              lunch_end: normalizeToHHMM(existing.lunch_end),
              break_start: normalizeToHHMM(existing.break_start),
              break_end: normalizeToHHMM(existing.break_end),
              time_out: normalizeToHHMM(existing.time_out),
              time_out_next_day: isNextDayDateTime(dailyDate, existing.time_out),
            }
          : { ...EMPTY_TIMES };

        return {
          ...u,
          log_id: existing?.log_id ?? null,
          is_missing: !existing,
          initial,
        };
      });
  }, [users, dailyLogs, dailyShowInactive, dailyDeptFilter, dailySearch, dailyDate]);

  const dirtyDailyRows = useMemo(() => {
    return dailyCombinedRows.filter((r) => {
      const cur = dailyEditMap[r.user_id];
      if (!cur) return false;
      return !areTimesEqual(cur, r.initial);
    });
  }, [dailyCombinedRows, dailyEditMap]);

  const updateDailyTime = (
    userId: number,
    field: Exclude<keyof TimeFields, "time_out_next_day">,
    value: string
  ) => {
    setDailyEditMap((prev) => {
      const cur = prev[userId] ?? EMPTY_TIMES;
      return {
        ...prev,
        [userId]: {
          ...cur,
          [field]: value,
          ...(field === "time_out" && !value ? { time_out_next_day: false } : {}),
        },
      };
    });
  };

  const toggleDailyNextDay = (userId: number) => {
    setDailyEditMap((prev) => {
      const cur = prev[userId] ?? EMPTY_TIMES;
      return {
        ...prev,
        [userId]: {
          ...cur,
          time_out_next_day: !cur.time_out_next_day,
        },
      };
    });
  };

  const resetDailyRow = (userId: number, initial: TimeFields) => {
    setDailyEditMap((prev) => ({
      ...prev,
      [userId]: { ...initial },
    }));
  };

  const clearDailyRowTimes = (userId: number) => {
    setDailyEditMap((prev) => ({
      ...prev,
      [userId]: { ...EMPTY_TIMES },
    }));
  };

  const saveDailyRow = async (row: (typeof dailyCombinedRows)[number]) => {
    const cur = dailyEditMap[row.user_id] ?? row.initial;
    setDailySavingUserId(row.user_id);
    try {
      const res = await fetch("/api/attendance/edit-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              log_id: row.log_id,
              user_id: row.user_id,
              department_id: row.department_id,
              log_date: dailyDate,
              ...cur,
            },
          ],
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to save attendance log");
      }
      const savedResult = Array.isArray(json?.results) ? json.results[0] : null;
      const savedLogId = Number(savedResult?.log_id ?? row.log_id ?? 0);
      const updatedLog: AttendanceLogRaw = {
        log_id: savedLogId,
        user_id: row.user_id,
        department_id: Number(row.department_id ?? 0),
        log_date: dailyDate,
        time_in: cur.time_in || null,
        lunch_start: cur.lunch_start || null,
        lunch_end: cur.lunch_end || null,
        break_start: cur.break_start || null,
        break_end: cur.break_end || null,
        time_out:
          savedResult?.time_out ??
          buildLocalDateTime(dailyDate, cur.time_out, cur.time_out_next_day),
        approve_status: "pending",
      };
      setDailyLogs((prev) => {
        const idx = prev.findIndex((l) => Number(l.user_id) === row.user_id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = { ...copy[idx], ...updatedLog };
          return copy;
        }
        return [updatedLog, ...prev];
      });
      setDailyEditMap((prev) => ({ ...prev, [row.user_id]: { ...cur } }));
      toast.success(
        row.is_missing
          ? `Created attendance log for ${row.employee_name}.`
          : `Saved attendance log for ${row.employee_name}.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save";
      toast.error(msg);
    } finally {
      setDailySavingUserId(null);
    }
  };

  const saveAllDailyModified = async () => {
    if (dirtyDailyRows.length === 0) {
      toast.info("No modified rows to save.");
      return;
    }
    setDailyBulkSaving(true);
    try {
      const items = dirtyDailyRows.map((row) => ({
        log_id: row.log_id,
        user_id: row.user_id,
        department_id: row.department_id,
        log_date: dailyDate,
        ...(dailyEditMap[row.user_id] ?? row.initial),
      }));
      const res = await fetch("/api/attendance/edit-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to save attendance logs");
      }
      const resMap = new Map<number, number>();
      if (Array.isArray(json?.results)) {
        for (const r of json.results as Array<{ user_id?: number; log_id?: number }>) {
          if (r.user_id && r.log_id) resMap.set(Number(r.user_id), Number(r.log_id));
        }
      }
      setDailyLogs((prev) => {
        const byUser = new Map<number, AttendanceLogRaw>();
        for (const l of prev) {
          byUser.set(Number(l.user_id), l);
        }
        for (const item of items) {
          const existing = byUser.get(item.user_id);
          const resolvedId = resMap.get(item.user_id) ?? item.log_id ?? existing?.log_id ?? 0;
          byUser.set(item.user_id, {
            ...(existing ?? {
              user_id: item.user_id,
              department_id: Number(item.department_id ?? 0),
              log_date: dailyDate,
              approve_status: "pending",
            }),
            log_id: resolvedId,
            time_in: item.time_in || null,
            lunch_start: item.lunch_start || null,
            lunch_end: item.lunch_end || null,
            break_start: item.break_start || null,
            break_end: item.break_end || null,
            time_out: buildLocalDateTime(dailyDate, item.time_out, item.time_out_next_day),
          });
        }
        return Array.from(byUser.values());
      });
      toast.success(
        `Saved ${items.length} attendance log${items.length === 1 ? "" : "s"}.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save changes";
      toast.error(msg);
    } finally {
      setDailyBulkSaving(false);
    }
  };

  const content = (
    <>
      <div className={embedded ? "flex-1 space-y-6 max-w-7xl mx-auto w-full px-2 sm:px-4 pb-8" : "flex-1 space-y-6 max-w-7xl mx-auto w-full pt-6"}>
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
          <div className="space-y-1">
            <h1 className={embedded ? "text-2xl font-bold tracking-tight text-gray-900 dark:text-gray-100 flex items-center gap-2" : "text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100 flex items-center gap-2"}>
              <Clock className={embedded ? "h-6 w-6 text-primary" : "h-7 w-7 text-primary"} />
              {companyName ? `${companyName} — Edit Employee Attendance` : "Edit Employee Attendance"}
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Directly edit exact employee attendance timestamps (Time In, Lunch, Break, Time Out) by employee or by date.
            </p>
          </div>
        </div>

        <Separator className="bg-gray-200 dark:bg-gray-800" />

        <Tabs defaultValue="by-employee" className="w-full space-y-4">
          <TabsList className="grid w-full max-w-md grid-cols-2">
            <TabsTrigger value="by-employee" className="gap-2">
              <User className="h-4 w-4" />
              By Employee
            </TabsTrigger>
            <TabsTrigger value="by-date" className="gap-2">
              <Users className="h-4 w-4" />
              By Date (Daily)
            </TabsTrigger>
          </TabsList>

          {/* ==================== BY EMPLOYEE TAB ==================== */}
          <TabsContent value="by-employee" className="outline-none">
            <Card className="border-gray-200 dark:border-gray-800 shadow-sm bg-white/50 dark:bg-gray-900/50 backdrop-blur-xl">
              <CardHeader className="pb-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-lg font-medium">
                      Per-Employee Attendance Time Editor
                    </CardTitle>
                    <CardDescription>
                      Select an employee and date range to edit exact Time In, Lunch, Break, and Time Out logs.
                    </CardDescription>
                  </div>
                  {selectedEmployee && (
                    <Button
                      type="button"
                      size="sm"
                      className="h-9 gap-1.5"
                      onClick={() => void saveAllEmpModified()}
                      disabled={empBulkSaving || empLogsLoading || dirtyEmpRows.length === 0}
                    >
                      {empBulkSaving ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      Save All Changes
                      {dirtyEmpRows.length > 0 && (
                        <Badge
                          variant="secondary"
                          className="ml-1 px-1.5 py-0 text-[11px] bg-white/20 text-white"
                        >
                          {dirtyEmpRows.length}
                        </Badge>
                      )}
                    </Button>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                {/* Employee & Range Controls */}
                <div className="rounded-xl border bg-muted/20 p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <Popover open={empPickerOpen} onOpenChange={setEmpPickerOpen}>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          role="combobox"
                          aria-expanded={empPickerOpen}
                          disabled={metaLoading}
                          className="w-full sm:w-[380px] justify-between h-9 font-normal"
                        >
                          {metaLoading ? (
                            <span className="text-muted-foreground">Loading employees...</span>
                          ) : selectedEmployee ? (
                            <span className="truncate">
                              <span className="font-semibold">{selectedEmployee.employee_name}</span>
                              {" — "}
                              <span className="text-muted-foreground">
                                {selectedEmployee.department_name || "No Dept"} (#{selectedEmployee.user_id})
                              </span>
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Select employee...</span>
                          )}
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-[380px] p-0" align="start">
                        <Command>
                          <CommandInput placeholder="Search employee by name, dept, or ID..." />
                          <CommandList>
                            <CommandEmpty>No employee found.</CommandEmpty>
                            <CommandGroup>
                              {selectableEmployees.map((u) => (
                                <CommandItem
                                  key={u.user_id}
                                  value={`${u.employee_name} ${u.department_name || ""} ${u.user_id}`}
                                  onSelect={() => {
                                    setSelectedEmployeeId(u.user_id);
                                    setEmpPickerOpen(false);
                                  }}
                                >
                                  <Check
                                    className={cn(
                                      "mr-2 h-4 w-4",
                                      selectedEmployeeId === u.user_id ? "opacity-100" : "opacity-0"
                                    )}
                                  />
                                  <div className="flex flex-col">
                                    <span className="font-medium">
                                      {u.employee_name}
                                      {u.is_deleted && (
                                        <span className="text-xs text-destructive ml-1.5">(Inactive)</span>
                                      )}
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                      #{u.user_id} • {u.department_name || "No Department"}
                                    </span>
                                  </div>
                                </CommandItem>
                              ))}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 gap-1.5"
                      onClick={() => setShowInactiveEmp((v) => !v)}
                    >
                      {showInactiveEmp ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      {showInactiveEmp ? "Hide Inactive" : "Show Inactive"}
                    </Button>

                    {selectedEmployee && (
                      <div className="flex items-center gap-2 ml-auto">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-9 gap-1.5"
                          onClick={openCreateDateDialog}
                          disabled={empLogsLoading || empBulkSaving}
                        >
                          <Plus className="h-4 w-4" />
                          Create Date
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-9 gap-1.5"
                          onClick={() => void loadEmployeeLogs()}
                          disabled={empLogsLoading}
                        >
                          <RefreshCw className={cn("h-4 w-4", empLogsLoading && "animate-spin")} />
                          Refresh
                        </Button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-1">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">Cutoff Preset</label>
                      <Select
                        value={cutoff}
                        disabled={!selectedEmployeeId}
                        onValueChange={(val) => {
                          const c = val === "26-10" ? "26-10" : "11-25";
                          setCutoff(c);
                          setQuickDay("");
                          const r = computeCutoffRange(c, monthPick);
                          setDateFrom(r.from);
                          setDateTo(r.to);
                        }}
                      >
                        <SelectTrigger className="h-9">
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
                        disabled={!selectedEmployeeId}
                        onChange={(e) => {
                          const m = e.target.value;
                          setMonthPick(m);
                          setQuickDay("");
                          if (m) {
                            const r = computeCutoffRange(cutoff, m);
                            setDateFrom(r.from);
                            setDateTo(r.to);
                          }
                        }}
                        className="h-9 font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">From</label>
                      <Input
                        type="date"
                        value={dateFrom}
                        disabled={!selectedEmployeeId}
                        onChange={(e) => {
                          setQuickDay("");
                          setDateFrom(e.target.value);
                        }}
                        className="h-9 font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">To</label>
                      <Input
                        type="date"
                        value={dateTo}
                        disabled={!selectedEmployeeId}
                        onChange={(e) => {
                          setQuickDay("");
                          setDateTo(e.target.value);
                        }}
                        className="h-9 font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-muted-foreground">Quick Day</label>
                      <Input
                        type="date"
                        value={quickDay}
                        disabled={!selectedEmployeeId}
                        onChange={(e) => setQuickDay(e.target.value)}
                        className="h-9 font-mono"
                      />
                    </div>

                    <div className="flex items-end gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 flex-1 text-xs"
                        disabled={!selectedEmployeeId}
                        onClick={() => {
                          setQuickDay("");
                          const today = new Date();
                          setDateFrom(format(subDays(today, 19), "yyyy-MM-dd"));
                          setDateTo(format(today, "yyyy-MM-dd"));
                        }}
                      >
                        Last 20 Days
                      </Button>
                      {quickDay && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-9 px-2 text-xs"
                          onClick={() => setQuickDay("")}
                        >
                          Clear
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Per-employee table */}
                {!selectedEmployee ? (
                  <div className="h-56 rounded-md border flex flex-col items-center justify-center text-muted-foreground">
                    <div className="p-3 bg-muted/50 rounded-full mb-3">
                      <Calendar className="h-7 w-7 text-muted-foreground/50" />
                    </div>
                    <p className="font-medium text-foreground">Select an Employee</p>
                    <p className="text-sm">Choose an employee above to view and edit their exact attendance times.</p>
                  </div>
                ) : empLogsLoading ? (
                  <div className="h-56 rounded-md border flex flex-col items-center justify-center text-muted-foreground">
                    <div className="h-7 w-7 rounded-full border-4 border-primary/20 border-t-primary animate-spin mb-3" />
                    <p className="text-sm font-medium">Loading attendance logs...</p>
                  </div>
                ) : employeeDayRows.length === 0 ? (
                  <div className="h-56 rounded-md border flex flex-col items-center justify-center text-muted-foreground">
                    <div className="p-3 bg-muted/50 rounded-full mb-3">
                      <Inbox className="h-7 w-7 text-muted-foreground/50" />
                    </div>
                    <p className="font-medium text-foreground">Invalid Date Range</p>
                    <p className="text-sm">Ensure the From date is earlier than or equal to the To date.</p>
                  </div>
                ) : (
                  <div className="rounded-md border overflow-x-auto">
                    <Table>
                      <TableHeader className="bg-muted/40">
                        <TableRow>
                          <TableHead className="min-w-[175px] font-semibold">Date</TableHead>
                          <TableHead className="w-[130px] font-semibold">Time In</TableHead>
                          <TableHead className="w-[130px] font-semibold">Lunch Start</TableHead>
                          <TableHead className="w-[130px] font-semibold">Lunch End</TableHead>
                          <TableHead className="w-[130px] font-semibold">Break Start</TableHead>
                          <TableHead className="w-[130px] font-semibold">Break End</TableHead>
                          <TableHead className="w-[175px] font-semibold">Time Out</TableHead>
                          <TableHead className="w-[165px] text-right font-semibold">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {employeeDayRows.map((row) => {
                          const cur = empEditMap[row.key] ?? row.initial;
                          const dirty = !areTimesEqual(cur, row.initial);
                          const isSaving = empSavingKey === row.key;

                          return (
                            <TableRow
                              key={row.key}
                              className={cn(
                                dirty && "bg-primary/5",
                                row.is_missing && !dirty && "bg-muted/15"
                              )}
                            >
                              <TableCell className="whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-sm">
                                    {formatDisplayDate(row.log_date, "MMM dd, yyyy")}
                                  </span>
                                  <span className="text-xs text-muted-foreground">
                                    ({formatDisplayDate(row.log_date, "EEE")})
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  {row.is_missing ? (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] px-1.5 py-0 border-amber-400/60 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                                    >
                                      Missing
                                    </Badge>
                                  ) : (
                                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                                      {row.approve_status || "pending"}
                                    </Badge>
                                  )}
                                  {dirty && (
                                    <Badge className="text-[10px] px-1.5 py-0 bg-primary/15 text-primary border-primary/30">
                                      Edited
                                    </Badge>
                                  )}
                                </div>
                              </TableCell>

                              <TableCell>
                                <ClearableTimeInput
                                  value={cur.time_in}
                                  ariaLabel="Time In"
                                  onChange={(v) => updateEmpTime(row.key, "time_in", v)}
                                />
                              </TableCell>
                              <TableCell>
                                <ClearableTimeInput
                                  value={cur.lunch_start}
                                  ariaLabel="Lunch Start"
                                  onChange={(v) => updateEmpTime(row.key, "lunch_start", v)}
                                />
                              </TableCell>
                              <TableCell>
                                <ClearableTimeInput
                                  value={cur.lunch_end}
                                  ariaLabel="Lunch End"
                                  onChange={(v) => updateEmpTime(row.key, "lunch_end", v)}
                                />
                              </TableCell>
                              <TableCell>
                                <ClearableTimeInput
                                  value={cur.break_start}
                                  ariaLabel="Break Start"
                                  onChange={(v) => updateEmpTime(row.key, "break_start", v)}
                                />
                              </TableCell>
                              <TableCell>
                                <ClearableTimeInput
                                  value={cur.break_end}
                                  ariaLabel="Break End"
                                  onChange={(v) => updateEmpTime(row.key, "break_end", v)}
                                />
                              </TableCell>
                              <TableCell>
                                <ClearableTimeInput
                                  value={cur.time_out}
                                  ariaLabel="Time Out"
                                  showNextDayToggle
                                  isNextDay={cur.time_out_next_day}
                                  onToggleNextDay={() => toggleEmpNextDay(row.key)}
                                  onChange={(v) => updateEmpTime(row.key, "time_out", v)}
                                />
                              </TableCell>

                              <TableCell className="text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    className="h-8 px-2.5 text-xs"
                                    disabled={isSaving || empBulkSaving}
                                    onClick={() => void saveEmpRow(row)}
                                  >
                                    {isSaving ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : row.is_missing ? (
                                      "Create"
                                    ) : (
                                      "Save"
                                    )}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 px-2 text-xs text-muted-foreground hover:text-destructive"
                                    disabled={isSaving || empBulkSaving || !hasAnyTime(cur)}
                                    onClick={() => clearEmpRowTimes(row.key)}
                                    title="Clear all times in row"
                                  >
                                    <Eraser className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 px-2 text-xs"
                                    disabled={isSaving || empBulkSaving || !dirty}
                                    onClick={() => resetEmpRow(row.key, row.initial)}
                                    title="Reset row"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ==================== BY DATE (DAILY) TAB ==================== */}
          <TabsContent value="by-date" className="outline-none">
            <Card className="border-gray-200 dark:border-gray-800 shadow-sm bg-white/50 dark:bg-gray-900/50 backdrop-blur-xl">
              <CardHeader className="pb-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-lg font-medium">
                      Daily Attendance Time Editor
                    </CardTitle>
                    <CardDescription>
                      Edit exact Time In, Lunch, Break, and Time Out logs for all employees on a specific date.
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 gap-1.5"
                    onClick={() => void saveAllDailyModified()}
                    disabled={dailyBulkSaving || dailyLoading || dirtyDailyRows.length === 0}
                  >
                    {dailyBulkSaving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    Save All Changes
                    {dirtyDailyRows.length > 0 && (
                      <Badge
                        variant="secondary"
                        className="ml-1 px-1.5 py-0 text-[11px] bg-white/20 text-white"
                      >
                        {dirtyDailyRows.length}
                      </Badge>
                    )}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="rounded-xl border bg-muted/20 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-9 w-9"
                        onClick={() => {
                          const p = parseISO(dailyDate);
                          if (isValid(p)) setDailyDate(format(subDays(p, 1), "yyyy-MM-dd"));
                        }}
                        disabled={dailyLoading || dailyBulkSaving}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <Input
                        type="date"
                        value={dailyDate}
                        onChange={(e) => e.target.value && setDailyDate(e.target.value)}
                        disabled={dailyLoading || dailyBulkSaving}
                        className="w-[165px] h-9 font-mono"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-9 w-9"
                        onClick={() => {
                          const p = parseISO(dailyDate);
                          if (isValid(p)) setDailyDate(format(addDays(p, 1), "yyyy-MM-dd"));
                        }}
                        disabled={dailyLoading || dailyBulkSaving}
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                      <span className="text-sm font-semibold ml-1">
                        {formatDisplayDate(dailyDate, "EEEE • MMM dd, yyyy")}
                      </span>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 gap-1.5"
                      onClick={() => void loadDailyLogs()}
                      disabled={dailyLoading}
                    >
                      <RefreshCw className={cn("h-4 w-4", dailyLoading && "animate-spin")} />
                      Refresh
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="relative flex-1 min-w-[220px] max-w-sm">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Search by name, department, or ID..."
                        value={dailySearch}
                        onChange={(e) => setDailySearch(e.target.value)}
                        className="pl-9 h-9"
                      />
                    </div>

                    <Select value={dailyDeptFilter} onValueChange={setDailyDeptFilter}>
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

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 gap-1.5"
                      onClick={() => setDailyShowInactive((v) => !v)}
                    >
                      {dailyShowInactive ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      {dailyShowInactive ? "Hide Inactive" : "Show Inactive"}
                    </Button>

                    <span className="text-xs text-muted-foreground ml-auto">
                      Showing {dailyCombinedRows.length} employee{dailyCombinedRows.length === 1 ? "" : "s"}
                    </span>
                  </div>
                </div>

                {dailyLoading || metaLoading ? (
                  <div className="h-56 rounded-md border flex flex-col items-center justify-center text-muted-foreground">
                    <div className="h-7 w-7 rounded-full border-4 border-primary/20 border-t-primary animate-spin mb-3" />
                    <p className="text-sm font-medium">Loading attendance logs...</p>
                  </div>
                ) : dailyCombinedRows.length === 0 ? (
                  <div className="h-56 rounded-md border flex flex-col items-center justify-center text-muted-foreground">
                    <div className="p-3 bg-muted/50 rounded-full mb-3">
                      <Inbox className="h-7 w-7 text-muted-foreground/50" />
                    </div>
                    <p className="font-medium text-foreground">No Employees Found</p>
                    <p className="text-sm">No employees match the selected filters.</p>
                  </div>
                ) : (
                  <div className="rounded-md border overflow-x-auto">
                    <Table>
                      <TableHeader className="bg-muted/40">
                        <TableRow>
                          <TableHead className="min-w-[210px] font-semibold">Employee</TableHead>
                          <TableHead className="w-[130px] font-semibold">Time In</TableHead>
                          <TableHead className="w-[130px] font-semibold">Lunch Start</TableHead>
                          <TableHead className="w-[130px] font-semibold">Lunch End</TableHead>
                          <TableHead className="w-[130px] font-semibold">Break Start</TableHead>
                          <TableHead className="w-[130px] font-semibold">Break End</TableHead>
                          <TableHead className="w-[175px] font-semibold">Time Out</TableHead>
                          <TableHead className="w-[165px] text-right font-semibold">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {dailyCombinedRows.map((row) => {
                          const cur = dailyEditMap[row.user_id] ?? row.initial;
                          const dirty = !areTimesEqual(cur, row.initial);
                          const isSaving = dailySavingUserId === row.user_id;

                          return (
                            <TableRow
                              key={row.user_id}
                              className={cn(
                                row.is_deleted && "bg-red-50/70 dark:bg-red-950/20 opacity-80",
                                !row.is_deleted && dirty && "bg-primary/5"
                              )}
                            >
                              <TableCell>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-sm">{row.employee_name}</span>
                                  {row.is_missing && (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] px-1.5 py-0 border-amber-400/60 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                                    >
                                      Missing
                                    </Badge>
                                  )}
                                  {dirty && (
                                    <Badge className="text-[10px] px-1.5 py-0 bg-primary/15 text-primary border-primary/30">
                                      Edited
                                    </Badge>
                                  )}
                                </div>
                                <div className="text-xs text-muted-foreground mt-0.5">
                                  #{row.user_id} • {row.department_name || "No Department"}
                                </div>
                              </TableCell>

                              <TableCell>
                                <ClearableTimeInput
                                  value={cur.time_in}
                                  ariaLabel="Time In"
                                  onChange={(v) => updateDailyTime(row.user_id, "time_in", v)}
                                />
                              </TableCell>
                              <TableCell>
                                <ClearableTimeInput
                                  value={cur.lunch_start}
                                  ariaLabel="Lunch Start"
                                  onChange={(v) => updateDailyTime(row.user_id, "lunch_start", v)}
                                />
                              </TableCell>
                              <TableCell>
                                <ClearableTimeInput
                                  value={cur.lunch_end}
                                  ariaLabel="Lunch End"
                                  onChange={(v) => updateDailyTime(row.user_id, "lunch_end", v)}
                                />
                              </TableCell>
                              <TableCell>
                                <ClearableTimeInput
                                  value={cur.break_start}
                                  ariaLabel="Break Start"
                                  onChange={(v) => updateDailyTime(row.user_id, "break_start", v)}
                                />
                              </TableCell>
                              <TableCell>
                                <ClearableTimeInput
                                  value={cur.break_end}
                                  ariaLabel="Break End"
                                  onChange={(v) => updateDailyTime(row.user_id, "break_end", v)}
                                />
                              </TableCell>
                              <TableCell>
                                <ClearableTimeInput
                                  value={cur.time_out}
                                  ariaLabel="Time Out"
                                  showNextDayToggle
                                  isNextDay={cur.time_out_next_day}
                                  onToggleNextDay={() => toggleDailyNextDay(row.user_id)}
                                  onChange={(v) => updateDailyTime(row.user_id, "time_out", v)}
                                />
                              </TableCell>

                              <TableCell className="text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    className="h-8 px-2.5 text-xs"
                                    disabled={isSaving || dailyBulkSaving}
                                    onClick={() => void saveDailyRow(row)}
                                  >
                                    {isSaving ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : row.is_missing ? (
                                      "Create"
                                    ) : (
                                      "Save"
                                    )}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 px-2 text-xs text-muted-foreground hover:text-destructive"
                                    disabled={isSaving || dailyBulkSaving || !hasAnyTime(cur)}
                                    onClick={() => clearDailyRowTimes(row.user_id)}
                                    title="Clear all times in row"
                                  >
                                    <Eraser className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 px-2 text-xs"
                                    disabled={isSaving || dailyBulkSaving || !dirty}
                                    onClick={() => resetDailyRow(row.user_id, row.initial)}
                                    title="Reset row"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      {/* Create Attendance Date Dialog */}
      <Dialog open={createDateOpen} onOpenChange={(open) => !creatingDateLog && setCreateDateOpen(open)}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={handleCreateDateSubmit}>
            <DialogHeader>
              <DialogTitle>Create Attendance Date</DialogTitle>
              <DialogDescription>
                Create or update an attendance log for{" "}
                <span className="font-semibold text-foreground">
                  {selectedEmployee?.employee_name}
                </span>{" "}
                on any date.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <Label htmlFor="create-att-date">Attendance Date</Label>
                <Input
                  id="create-att-date"
                  type="date"
                  required
                  value={createDateValue}
                  onChange={(e) => setCreateDateValue(e.target.value)}
                  className="font-mono"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Time In</Label>
                  <ClearableTimeInput
                    value={createTimes.time_in}
                    ariaLabel="Time In"
                    onChange={(v) => setCreateTimes((p) => ({ ...p, time_in: v }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Time Out</Label>
                  <ClearableTimeInput
                    value={createTimes.time_out}
                    ariaLabel="Time Out"
                    showNextDayToggle
                    isNextDay={createTimes.time_out_next_day}
                    onToggleNextDay={() =>
                      setCreateTimes((p) => ({
                        ...p,
                        time_out_next_day: !p.time_out_next_day,
                      }))
                    }
                    onChange={(v) =>
                      setCreateTimes((p) => ({
                        ...p,
                        time_out: v,
                        ...(!v ? { time_out_next_day: false } : {}),
                      }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Lunch Start</Label>
                  <ClearableTimeInput
                    value={createTimes.lunch_start}
                    ariaLabel="Lunch Start"
                    onChange={(v) => setCreateTimes((p) => ({ ...p, lunch_start: v }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Lunch End</Label>
                  <ClearableTimeInput
                    value={createTimes.lunch_end}
                    ariaLabel="Lunch End"
                    onChange={(v) => setCreateTimes((p) => ({ ...p, lunch_end: v }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Break Start</Label>
                  <ClearableTimeInput
                    value={createTimes.break_start}
                    ariaLabel="Break Start"
                    onChange={(v) => setCreateTimes((p) => ({ ...p, break_start: v }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Break End</Label>
                  <ClearableTimeInput
                    value={createTimes.break_end}
                    ariaLabel="Break End"
                    onChange={(v) => setCreateTimes((p) => ({ ...p, break_end: v }))}
                  />
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateDateOpen(false)}
                disabled={creatingDateLog}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={creatingDateLog || !createDateValue}>
                {creatingDateLog ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                    Creating...
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4 mr-1.5" />
                    Create Date Log
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );

  if (embedded) return content;

  return <DashboardLayout>{content}</DashboardLayout>;
}
