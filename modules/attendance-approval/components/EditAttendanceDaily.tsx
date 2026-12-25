"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { addDays, format, isValid, parseISO, subDays } from "date-fns";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Inbox,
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
import type {
  DailyApprovalDepartment,
  DailyApprovalRow,
  SaveDailyApprovalPayload,
} from "../types";
import {
  fetchDailyApprovals,
  saveDailyApprovals,
} from "../providers/attendanceApi";

type RowEditState = {
  work_minutes: number;
  late_minutes: number;
  undertime_minutes: number;
  overtime_minutes: number;
  remarks: string;
  status: "approved" | "rejected";
};

function clampNonNegInt(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.trunc(n));
}

function formatHeaderDate(ymd: string): string {
  try {
    const parsed = parseISO(ymd);
    if (isValid(parsed)) return format(parsed, "EEEE • MMM dd, yyyy");
    return ymd;
  } catch {
    return ymd;
  }
}

export function EditAttendanceDaily() {
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    format(new Date(), "yyyy-MM-dd")
  );
  const [rows, setRows] = useState<DailyApprovalRow[]>([]);
  const [departments, setDepartments] = useState<DailyApprovalDepartment[]>([]);
  const [deptFilter, setDeptFilter] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [showInactive, setShowInactive] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(true);
  const [savingEmpId, setSavingEmpId] = useState<number | null>(null);
  const [bulkSaving, setBulkSaving] = useState<boolean>(false);

  const [editMap, setEditMap] = useState<Record<number, RowEditState>>({});

  const buildInitialEditMap = useCallback((list: DailyApprovalRow[]) => {
    const next: Record<number, RowEditState> = {};
    for (const r of list) {
      next[r.employee_id] = {
        work_minutes: clampNonNegInt(r.work_minutes),
        late_minutes: clampNonNegInt(r.late_minutes),
        undertime_minutes: clampNonNegInt(r.undertime_minutes),
        overtime_minutes: clampNonNegInt(r.overtime_minutes),
        remarks: r.remarks ?? "",
        status: r.status === "rejected" ? "rejected" : "approved",
      };
    }
    return next;
  }, []);

  const loadDay = useCallback(
    async (dateStr: string) => {
      try {
        setLoading(true);
        const res = await fetchDailyApprovals(dateStr);
        setRows(res.data);
        setDepartments(res.departments);
        setEditMap(buildInitialEditMap(res.data));
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : "Failed to load daily approvals";
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    },
    [buildInitialEditMap]
  );

  useEffect(() => {
    void loadDay(selectedDate);
  }, [selectedDate, loadDay]);

  const isRowDirty = useCallback(
    (r: DailyApprovalRow): boolean => {
      const e = editMap[r.employee_id];
      if (!e) return false;
      return (
        e.work_minutes !== clampNonNegInt(r.work_minutes) ||
        e.late_minutes !== clampNonNegInt(r.late_minutes) ||
        e.undertime_minutes !== clampNonNegInt(r.undertime_minutes) ||
        e.overtime_minutes !== clampNonNegInt(r.overtime_minutes) ||
        (e.remarks ?? "") !== (r.remarks ?? "") ||
        e.status !== (r.status === "rejected" ? "rejected" : "approved")
      );
    },
    [editMap]
  );

  const displayRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rows.filter((r) => {
      if (!showInactive && r.is_deleted) return false;
      if (deptFilter !== "ALL" && String(r.department_id ?? "") !== deptFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.employee_name.toLowerCase().includes(q) ||
        (r.department_name || "").toLowerCase().includes(q) ||
        String(r.employee_id).includes(q)
      );
    });
  }, [rows, showInactive, deptFilter, searchTerm]);

  const dirtyVisibleRows = useMemo(
    () => displayRows.filter((r) => isRowDirty(r)),
    [displayRows, isRowDirty]
  );

  const updateField = <K extends keyof RowEditState>(
    employeeId: number,
    field: K,
    value: RowEditState[K]
  ) => {
    setEditMap((prev) => ({
      ...prev,
      [employeeId]: {
        ...(prev[employeeId] ?? {
          work_minutes: 0,
          late_minutes: 0,
          undertime_minutes: 0,
          overtime_minutes: 0,
          remarks: "",
          status: "approved",
        }),
        [field]: value,
      },
    }));
  };

  const resetRow = (r: DailyApprovalRow) => {
    setEditMap((prev) => ({
      ...prev,
      [r.employee_id]: {
        work_minutes: clampNonNegInt(r.work_minutes),
        late_minutes: clampNonNegInt(r.late_minutes),
        undertime_minutes: clampNonNegInt(r.undertime_minutes),
        overtime_minutes: clampNonNegInt(r.overtime_minutes),
        remarks: r.remarks ?? "",
        status: r.status === "rejected" ? "rejected" : "approved",
      },
    }));
  };

  const getApprovedBy = (): number => {
    const user = getLoggedUser() as { user_id?: number; id?: number } | null;
    return Number(user?.user_id ?? user?.id ?? 1) || 1;
  };

  const buildPayload = (r: DailyApprovalRow): SaveDailyApprovalPayload => {
    const e = editMap[r.employee_id];
    return {
      approval_id: r.is_missing ? null : r.approval_id,
      employee_id: r.employee_id,
      date_schedule: selectedDate,
      approved_by: getApprovedBy(),
      work_minutes: clampNonNegInt(e?.work_minutes ?? r.work_minutes),
      late_minutes: clampNonNegInt(e?.late_minutes ?? r.late_minutes),
      undertime_minutes: clampNonNegInt(e?.undertime_minutes ?? r.undertime_minutes),
      overtime_minutes: clampNonNegInt(e?.overtime_minutes ?? r.overtime_minutes),
      remarks: (e?.remarks ?? "").trim() || null,
      status: e?.status === "rejected" ? "rejected" : "approved",
    };
  };

  const applySavedPayloadsLocally = (
    payloads: SaveDailyApprovalPayload[],
    results: Array<{ employee_id: number; action: "created" | "updated"; approval_id?: number }>
  ) => {
    const resultByEmp = new Map<number, number | null>();
    for (const res of results) {
      if (res.approval_id != null) {
        resultByEmp.set(Number(res.employee_id), Number(res.approval_id));
      }
    }
    const payloadByEmp = new Map<number, SaveDailyApprovalPayload>();
    for (const p of payloads) {
      payloadByEmp.set(Number(p.employee_id), p);
    }

    setRows((prev) =>
      prev.map((row) => {
        const p = payloadByEmp.get(row.employee_id);
        if (!p) return row;
        const resolvedApprovalId =
          resultByEmp.get(row.employee_id) ?? row.approval_id ?? p.approval_id ?? null;
        return {
          ...row,
          is_missing: false,
          approval_id: resolvedApprovalId,
          work_minutes: p.work_minutes,
          late_minutes: p.late_minutes,
          undertime_minutes: p.undertime_minutes,
          overtime_minutes: p.overtime_minutes,
          remarks: p.remarks ?? "",
          status: p.status === "rejected" ? "rejected" : "approved",
        };
      })
    );

    setEditMap((prev) => {
      const next = { ...prev };
      for (const p of payloads) {
        next[p.employee_id] = {
          work_minutes: p.work_minutes,
          late_minutes: p.late_minutes,
          undertime_minutes: p.undertime_minutes,
          overtime_minutes: p.overtime_minutes,
          remarks: p.remarks ?? "",
          status: p.status === "rejected" ? "rejected" : "approved",
        };
      }
      return next;
    });
  };

  const handleSaveRow = async (r: DailyApprovalRow) => {
    setSavingEmpId(r.employee_id);
    try {
      const payload = buildPayload(r);
      const results = await saveDailyApprovals([payload]);
      applySavedPayloadsLocally([payload], results);
      toast.success(
        r.is_missing
          ? `Created approval for ${r.employee_name}.`
          : `Saved approval for ${r.employee_name}.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save approval";
      toast.error(msg);
    } finally {
      setSavingEmpId(null);
    }
  };

  const handleSaveAllModified = async () => {
    if (dirtyVisibleRows.length === 0) {
      toast.info("No modified rows to save.");
      return;
    }
    setBulkSaving(true);
    try {
      const payloads = dirtyVisibleRows.map(buildPayload);
      const results = await saveDailyApprovals(payloads);
      applySavedPayloadsLocally(payloads, results);
      toast.success(
        `Saved ${payloads.length} attendance approval record${payloads.length === 1 ? "" : "s"}.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save changes";
      toast.error(msg);
    } finally {
      setBulkSaving(false);
    }
  };

  const handlePrevDay = () => {
    const parsed = parseISO(selectedDate);
    if (isValid(parsed)) {
      setSelectedDate(format(subDays(parsed, 1), "yyyy-MM-dd"));
    }
  };

  const handleNextDay = () => {
    const parsed = parseISO(selectedDate);
    if (isValid(parsed)) {
      setSelectedDate(format(addDays(parsed, 1), "yyyy-MM-dd"));
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border bg-muted/20 p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Date selector */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9"
              onClick={handlePrevDay}
              disabled={loading || bulkSaving}
              title="Previous Day"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              disabled={loading || bulkSaving}
              className="w-[165px] h-9 font-mono"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9"
              onClick={handleNextDay}
              disabled={loading || bulkSaving}
              title="Next Day"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
            <span className="text-sm font-semibold text-foreground ml-1">
              {formatHeaderDate(selectedDate)}
            </span>
          </div>

          {/* Bulk actions */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5"
              onClick={() => void loadDay(selectedDate)}
              disabled={loading || bulkSaving}
            >
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
              Refresh
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-9 gap-1.5"
              onClick={() => void handleSaveAllModified()}
              disabled={bulkSaving || loading || dirtyVisibleRows.length === 0}
            >
              {bulkSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save All Changes
              {dirtyVisibleRows.length > 0 && (
                <Badge
                  variant="secondary"
                  className="ml-1 px-1.5 py-0 text-[11px] bg-white/20 text-white"
                >
                  {dirtyVisibleRows.length}
                </Badge>
              )}
            </Button>
          </div>
        </div>

        {/* Filter row */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, department, or ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 h-9"
            />
          </div>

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

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 gap-1.5"
            onClick={() => setShowInactive((v) => !v)}
          >
            {showInactive ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" />
            )}
            {showInactive ? "Hide Inactive" : "Show Inactive"}
          </Button>

          <span className="text-xs text-muted-foreground ml-auto">
            Showing {displayRows.length} employee{displayRows.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {/* Editable Table */}
      <div className="rounded-md border overflow-x-auto">
        {loading ? (
          <div className="h-56 flex flex-col items-center justify-center text-muted-foreground">
            <div className="h-7 w-7 rounded-full border-4 border-primary/20 border-t-primary animate-spin mb-3" />
            <p className="text-sm font-medium">Loading daily attendance approvals...</p>
          </div>
        ) : displayRows.length === 0 ? (
          <div className="h-56 flex flex-col items-center justify-center text-muted-foreground">
            <div className="p-3 bg-muted/50 rounded-full mb-3">
              <Inbox className="h-7 w-7 text-muted-foreground/50" />
            </div>
            <p className="font-medium text-foreground">No Employees Found</p>
            <p className="text-sm">No employees match your current search or department filter.</p>
          </div>
        ) : (
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="min-w-[230px] font-semibold">Employee</TableHead>
                <TableHead className="w-[115px] font-semibold">Work (mins)</TableHead>
                <TableHead className="w-[115px] font-semibold">Late (mins)</TableHead>
                <TableHead className="w-[125px] font-semibold">Undertime (mins)</TableHead>
                <TableHead className="w-[125px] font-semibold">Overtime (mins)</TableHead>
                <TableHead className="min-w-[190px] font-semibold">Remarks</TableHead>
                <TableHead className="w-[130px] font-semibold">Status</TableHead>
                <TableHead className="w-[190px] text-right font-semibold">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {displayRows.map((r) => {
                const e = editMap[r.employee_id] ?? {
                  work_minutes: r.work_minutes,
                  late_minutes: r.late_minutes,
                  undertime_minutes: r.undertime_minutes,
                  overtime_minutes: r.overtime_minutes,
                  remarks: r.remarks,
                  status: r.status,
                };
                const dirty = isRowDirty(r);
                const isSavingThis = savingEmpId === r.employee_id;

                return (
                  <TableRow
                    key={r.employee_id}
                    className={cn(
                      r.is_deleted && "bg-red-50/70 dark:bg-red-950/20 opacity-80",
                      !r.is_deleted && dirty && "bg-primary/5"
                    )}
                  >
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-foreground">
                          {r.employee_name}
                        </span>
                        {r.is_flexible_schedule && (
                          <Badge
                            variant="secondary"
                            className="text-[10px] px-1.5 py-0"
                            title="Flexible Schedule"
                          >
                            Flex
                          </Badge>
                        )}
                        {r.is_missing && (
                          <Badge
                            variant="outline"
                            className="text-[10px] px-1.5 py-0 border-amber-400/60 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                          >
                            Missing
                          </Badge>
                        )}
                        {r.is_deleted && (
                          <Badge
                            variant="outline"
                            className="text-[10px] px-1.5 py-0 border-destructive/40 text-destructive"
                          >
                            Inactive
                          </Badge>
                        )}
                        {dirty && (
                          <Badge className="text-[10px] px-1.5 py-0 bg-primary/15 text-primary border-primary/30">
                            Edited
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        #{r.employee_id} • {r.department_name || "No Department"}
                      </div>
                    </TableCell>

                    <TableCell>
                      <Input
                        type="number"
                        min={0}
                        value={e.work_minutes}
                        onChange={(ev) =>
                          updateField(
                            r.employee_id,
                            "work_minutes",
                            clampNonNegInt(ev.target.value)
                          )
                        }
                        className="h-8 font-mono text-sm"
                      />
                    </TableCell>

                    <TableCell>
                      <Input
                        type="number"
                        min={0}
                        value={e.late_minutes}
                        onChange={(ev) =>
                          updateField(
                            r.employee_id,
                            "late_minutes",
                            clampNonNegInt(ev.target.value)
                          )
                        }
                        className="h-8 font-mono text-sm"
                      />
                    </TableCell>

                    <TableCell>
                      <Input
                        type="number"
                        min={0}
                        value={e.undertime_minutes}
                        onChange={(ev) =>
                          updateField(
                            r.employee_id,
                            "undertime_minutes",
                            clampNonNegInt(ev.target.value)
                          )
                        }
                        className="h-8 font-mono text-sm"
                      />
                    </TableCell>

                    <TableCell>
                      <Input
                        type="number"
                        min={0}
                        value={e.overtime_minutes}
                        onChange={(ev) =>
                          updateField(
                            r.employee_id,
                            "overtime_minutes",
                            clampNonNegInt(ev.target.value)
                          )
                        }
                        className="h-8 font-mono text-sm"
                      />
                    </TableCell>

                    <TableCell>
                      <Input
                        type="text"
                        placeholder="Optional remarks"
                        value={e.remarks}
                        onChange={(ev) =>
                          updateField(r.employee_id, "remarks", ev.target.value)
                        }
                        className="h-8 text-sm"
                      />
                    </TableCell>

                    <TableCell>
                      <Select
                        value={e.status}
                        onValueChange={(val) =>
                          updateField(
                            r.employee_id,
                            "status",
                            val === "rejected" ? "rejected" : "approved"
                          )
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="approved">approved</SelectItem>
                          <SelectItem value="rejected">rejected</SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>

                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          className="h-8 px-2.5 text-xs"
                          disabled={isSavingThis || bulkSaving}
                          onClick={() => void handleSaveRow(r)}
                        >
                          {isSavingThis ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : r.is_missing ? (
                            "Create & Save"
                          ) : (
                            "Save"
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 px-2 text-xs"
                          disabled={isSavingThis || bulkSaving || !dirty}
                          onClick={() => resetRow(r)}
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
        )}
      </div>
    </div>
  );
}
