"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileEdit,
  Inbox,
  Loader2,
  RefreshCw,
  Search,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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

type UnifiedAttendanceLogRow = {
  row_key: string;
  company_id: string;
  company_name: string;
  company_color: string;
  log_id: number;
  user_id: number;
  user_fname: string;
  user_lname: string;
  department_id: number | null;
  department_name: string | null;
  log_date: string;
  time_in: string | null;
  lunch_start: string | null;
  lunch_end: string | null;
  break_start: string | null;
  break_end: string | null;
  time_out: string | null;
  status: string | null;
  approve_status: string | null;
  is_flexible_schedule: boolean;
  work_minutes: number;
  late_minutes: number;
  undertime_minutes: number;
  overtime_minutes: number;
};

type CompanyMeta = {
  id: string;
  name: string;
  color: string;
  status: "ok" | "unavailable" | "offline";
  pendingCount: number;
  error?: string;
};

function clampNonNegInt(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.trunc(n));
}

function formatSafeDate(dateStr?: string | null, pattern = "MMM dd, yyyy"): string {
  if (!dateStr) return "—";
  try {
    const parsed = parseISO(dateStr);
    if (isValid(parsed)) return format(parsed, pattern);
    const fallback = new Date(dateStr);
    if (isValid(fallback)) return format(fallback, pattern);
    return "—";
  } catch {
    return "—";
  }
}

function formatTime12h(timeStr?: string | null): string {
  if (!timeStr) return "--:--";
  try {
    if (timeStr.includes("T")) {
      const d = new Date(timeStr);
      if (isValid(d)) return format(d, "hh:mm a");
    }
    const parts = timeStr.split(":");
    if (parts.length >= 2) {
      const h = parseInt(parts[0], 10);
      const m = parts[1].slice(0, 2);
      if (!isNaN(h)) {
        const ampm = h >= 12 ? "PM" : "AM";
        const h12 = h % 12 || 12;
        return `${String(h12).padStart(2, "0")}:${m} ${ampm}`;
      }
    }
    return timeStr;
  } catch {
    return timeStr;
  }
}

function fmtMinutes(mins: number): string {
  const total = clampNonNegInt(mins);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export default function UnifiedAttendanceApprovalModule() {
  const [rows, setRows] = useState<UnifiedAttendanceLogRow[]>([]);
  const [companies, setCompanies] = useState<CompanyMeta[]>([]);
  const [totalPending, setTotalPending] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);

  // Filters
  const [companyFilter, setCompanyFilter] = useState<string>("ALL");
  const [deptFilter, setDeptFilter] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");

  // Selection for bulk actions
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState<"approved" | "rejected" | null>(null);
  const [processing, setProcessing] = useState<boolean>(false);

  // Single Review Modal state
  const [reviewRow, setReviewRow] = useState<UnifiedAttendanceLogRow | null>(null);
  const [editWork, setEditWork] = useState<number>(0);
  const [editLate, setEditLate] = useState<number>(0);
  const [editUndertime, setEditUndertime] = useState<number>(0);
  const [editOvertime, setEditOvertime] = useState<number>(0);
  const [editRemarks, setEditRemarks] = useState<string>("");

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/unified/attendance-approval", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load unified attendance logs");
      }
      setRows(Array.isArray(json?.data) ? json.data : []);
      setCompanies(Array.isArray(json?.companies) ? json.companies : []);
      setTotalPending(Number(json?.pendingCount ?? 0));
      setSelectedKeys([]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load attendance logs";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const departments = useMemo(() => {
    const names = new Set<string>();
    for (const r of rows) {
      if (companyFilter !== "ALL" && r.company_id !== companyFilter) continue;
      if (r.department_name) names.add(r.department_name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [rows, companyFilter]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rows.filter((r) => {
      if (companyFilter !== "ALL" && r.company_id !== companyFilter) return false;
      if (deptFilter !== "ALL" && (r.department_name || "") !== deptFilter) return false;
      if (dateFrom && r.log_date && r.log_date < dateFrom) return false;
      if (dateTo && r.log_date && r.log_date > dateTo) return false;
      if (!q) return true;
      const fullName = `${r.user_fname} ${r.user_lname}`.toLowerCase();
      return (
        fullName.includes(q) ||
        r.company_name.toLowerCase().includes(q) ||
        (r.department_name || "").toLowerCase().includes(q) ||
        String(r.user_id).includes(q)
      );
    });
  }, [rows, companyFilter, deptFilter, dateFrom, dateTo, searchTerm]);

  const allSelected =
    filteredRows.length > 0 &&
    filteredRows.every((r) => selectedKeys.includes(r.row_key));

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedKeys(filteredRows.map((r) => r.row_key));
    } else {
      setSelectedKeys([]);
    }
  };

  const toggleSelectOne = (rowKey: string, checked: boolean) => {
    setSelectedKeys((prev) =>
      checked ? Array.from(new Set([...prev, rowKey])) : prev.filter((k) => k !== rowKey)
    );
  };

  const getApprovedBy = (): number => {
    const user = getLoggedUser() as { user_id?: number; id?: number } | null;
    return Number(user?.user_id ?? user?.id ?? 1) || 1;
  };

  const openReview = (row: UnifiedAttendanceLogRow) => {
    setReviewRow(row);
    setEditWork(row.work_minutes);
    setEditLate(row.late_minutes);
    setEditUndertime(row.undertime_minutes);
    setEditOvertime(row.overtime_minutes);
    setEditRemarks("");
  };

  const submitApprovals = async (
    items: Array<{
      company_id: string;
      log_id: number;
      employee_id: number;
      date_schedule: string;
      approved_by: number;
      work_minutes: number;
      late_minutes: number;
      undertime_minutes: number;
      overtime_minutes: number;
      remarks: string | null;
      status: "approved" | "rejected";
    }>,
    labelStatus: "approved" | "rejected"
  ) => {
    if (items.length === 0) return;
    setProcessing(true);
    try {
      const res = await fetch("/api/unified/attendance-approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || `Failed to ${labelStatus} attendance log(s)`);
      }
      const succeeded = Number(json?.succeeded ?? items.length);
      const failed = Number(json?.failed ?? 0);
      toast.success(
        `${succeeded} attendance log${succeeded === 1 ? "" : "s"} ${labelStatus} successfully${failed > 0 ? ` (${failed} failed)` : ""}.`
      );

      // Update local state in-place without waiting for a full cross-company reload
      const processedKeys = new Set<string>();
      const countByCompany = new Map<string, number>();
      if (Array.isArray(json?.results)) {
        for (const r of json.results as Array<{ company_id?: string; log_id?: number; ok?: boolean }>) {
          if (r.ok && r.company_id && r.log_id != null) {
            processedKeys.add(`${r.company_id}:${r.log_id}`);
            countByCompany.set(r.company_id, (countByCompany.get(r.company_id) ?? 0) + 1);
          }
        }
      } else {
        for (const it of items) {
          processedKeys.add(`${it.company_id}:${it.log_id}`);
          countByCompany.set(it.company_id, (countByCompany.get(it.company_id) ?? 0) + 1);
        }
      }

      setRows((prev) => prev.filter((r) => !processedKeys.has(r.row_key)));
      setTotalPending((prev) => Math.max(0, prev - processedKeys.size));
      setCompanies((prev) =>
        prev.map((c) => {
          const removed = countByCompany.get(c.id) ?? 0;
          return removed > 0
            ? { ...c, pendingCount: Math.max(0, c.pendingCount - removed) }
            : c;
        })
      );

      setReviewRow(null);
      setBulkAction(null);
      setSelectedKeys([]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to process approvals";
      toast.error(msg);
    } finally {
      setProcessing(false);
    }
  };

  const handleBulkConfirm = async () => {
    if (!bulkAction || selectedKeys.length === 0) return;
    const keySet = new Set(selectedKeys);
    const approvedBy = getApprovedBy();
    const items = rows
      .filter((r) => keySet.has(r.row_key))
      .map((r) => ({
        company_id: r.company_id,
        log_id: r.log_id,
        employee_id: r.user_id,
        date_schedule: r.log_date,
        approved_by: approvedBy,
        work_minutes: bulkAction === "rejected" ? 0 : r.work_minutes,
        late_minutes: bulkAction === "rejected" ? 0 : r.late_minutes,
        undertime_minutes: bulkAction === "rejected" ? 0 : r.undertime_minutes,
        overtime_minutes: bulkAction === "rejected" ? 0 : r.overtime_minutes,
        remarks: bulkAction === "rejected" ? "Rejected in Unified Attendance Approval" : null,
        status: bulkAction,
      }));
    await submitApprovals(items, bulkAction);
  };

  const onlineCompaniesCount = companies.filter((c) => c.status === "ok").length;
  const hasActiveFilters =
    companyFilter !== "ALL" ||
    deptFilter !== "ALL" ||
    searchTerm.trim() !== "" ||
    dateFrom !== "" ||
    dateTo !== "";

  return (
    <DashboardLayout>
      <div className="flex-1 space-y-6 max-w-7xl mx-auto w-full pt-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <ClipboardCheck className="h-7 w-7 text-primary" />
              Unified Attendance Approval
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Review and approve pending daily attendance logs across all connected companies from one view.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadData()}
            disabled={loading}
            className="h-9 gap-2"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh All
          </Button>
        </div>

        <Separator className="bg-gray-200 dark:bg-gray-800" />

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="p-4 border-gray-200 dark:border-gray-800 bg-white/50 dark:bg-gray-900/50">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              Total Pending Logs (All Companies)
            </div>
            <div className="mt-1 text-2xl font-bold text-amber-600">{totalPending}</div>
          </Card>
          <Card className="p-4 border-gray-200 dark:border-gray-800 bg-white/50 dark:bg-gray-900/50">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              Showing Logs
            </div>
            <div className="mt-1 text-2xl font-bold">{filteredRows.length}</div>
          </Card>
          <Card className="p-4 border-gray-200 dark:border-gray-800 bg-white/50 dark:bg-gray-900/50">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              Connected Companies
            </div>
            <div className="mt-1 text-2xl font-bold text-primary">
              {onlineCompaniesCount} / {companies.length}
            </div>
          </Card>
        </div>

        {/* Company Quick-Filter Pills */}
        {companies.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={companyFilter === "ALL" ? "default" : "outline"}
              className="h-8 text-xs gap-1.5"
              onClick={() => {
                setCompanyFilter("ALL");
                setDeptFilter("ALL");
              }}
            >
              All Companies
              <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                {totalPending}
              </Badge>
            </Button>

            {companies.map((c) => {
              const isSelected = companyFilter === c.id;
              return (
                <Button
                  key={c.id}
                  type="button"
                  size="sm"
                  variant={isSelected ? "default" : "outline"}
                  className={cn(
                    "h-8 text-xs gap-1.5",
                    c.status !== "ok" && !isSelected && "opacity-60"
                  )}
                  onClick={() => {
                    setCompanyFilter(c.id);
                    setDeptFilter("ALL");
                  }}
                  title={c.error || c.name}
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: c.color }}
                  />
                  <span>{c.name}</span>
                  {c.status === "ok" ? (
                    c.pendingCount > 0 && (
                      <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                        {c.pendingCount}
                      </Badge>
                    )
                  ) : (
                    <Badge
                      variant="outline"
                      className="px-1.5 py-0 text-[10px] text-muted-foreground"
                    >
                      {c.status === "unavailable" ? "N/A" : "Offline"}
                    </Badge>
                  )}
                </Button>
              );
            })}
          </div>
        )}

        {/* Main Card */}
        <Card className="border-gray-200 dark:border-gray-800 shadow-sm bg-white/50 dark:bg-gray-900/50 backdrop-blur-xl">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg font-medium">Pending Attendance Logs</CardTitle>
            <CardDescription>
              Work, Late, Undertime, and Overtime minutes are auto-calculated from each company&apos;s department schedule and approved OT requests. Select logs for bulk approval or click Review to adjust minutes.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Filters Bar */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search employee, company, department, or ID..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 h-9"
                />
              </div>

              <Select
                value={companyFilter}
                onValueChange={(val) => {
                  setCompanyFilter(val);
                  setDeptFilter("ALL");
                  setSelectedKeys([]);
                }}
              >
                <SelectTrigger className="w-[220px] h-9">
                  <SelectValue placeholder="All Companies" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Companies ({totalPending})</SelectItem>
                  {companies.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                      {c.status === "ok" ? ` (${c.pendingCount})` : " (Offline)"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={deptFilter} onValueChange={setDeptFilter}>
                <SelectTrigger className="w-[240px] h-9">
                  <SelectValue placeholder="All Departments" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Departments</SelectItem>
                  {departments.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-[145px] h-9 font-mono text-xs"
                  title="Log date from"
                />
                <span className="text-xs text-muted-foreground">to</span>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-[145px] h-9 font-mono text-xs"
                  title="Log date to"
                />
              </div>

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 text-xs"
                  onClick={() => {
                    setCompanyFilter("ALL");
                    setSearchTerm("");
                    setDeptFilter("ALL");
                    setDateFrom("");
                    setDateTo("");
                    setSelectedKeys([]);
                  }}
                >
                  Clear
                </Button>
              )}
            </div>

            {/* Bulk Action Bar */}
            {selectedKeys.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="px-2.5 py-0.5 font-semibold">
                    {selectedKeys.length} selected
                  </Badge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-muted-foreground"
                    onClick={() => setSelectedKeys([])}
                    disabled={processing}
                  >
                    Clear selection
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10"
                    onClick={() => setBulkAction("rejected")}
                    disabled={processing}
                  >
                    <XCircle className="h-4 w-4" />
                    Reject Selected
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => setBulkAction("approved")}
                    disabled={processing}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve Selected ({selectedKeys.length})
                  </Button>
                </div>
              </div>
            )}

            {/* Table */}
            <div className="rounded-md border overflow-x-auto">
              {loading ? (
                <div className="h-56 flex flex-col items-center justify-center text-muted-foreground">
                  <div className="h-7 w-7 rounded-full border-4 border-primary/20 border-t-primary animate-spin mb-3" />
                  <p className="text-sm font-medium">Loading pending attendance logs across companies...</p>
                </div>
              ) : filteredRows.length === 0 ? (
                <div className="h-56 flex flex-col items-center justify-center text-muted-foreground">
                  <div className="p-3 bg-muted/50 rounded-full mb-3">
                    <Inbox className="h-7 w-7 text-muted-foreground/50" />
                  </div>
                  <p className="font-medium text-foreground">No Pending Attendance Logs</p>
                  <p className="text-sm">
                    All attendance logs matching your current filter have been processed.
                  </p>
                </div>
              ) : (
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="w-[42px]">
                        <Checkbox
                          checked={allSelected}
                          disabled={filteredRows.length === 0 || processing}
                          onCheckedChange={(checked) => toggleSelectAll(checked === true)}
                          aria-label="Select all pending logs"
                        />
                      </TableHead>
                      <TableHead className="font-semibold whitespace-nowrap">Company</TableHead>
                      <TableHead className="font-semibold min-w-[190px]">Employee</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap">Log Date</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap">In / Out</TableHead>
                      <TableHead className="font-semibold text-right whitespace-nowrap">Work</TableHead>
                      <TableHead className="font-semibold text-right whitespace-nowrap">Late</TableHead>
                      <TableHead className="font-semibold text-right whitespace-nowrap">UT</TableHead>
                      <TableHead className="font-semibold text-right whitespace-nowrap">OT</TableHead>
                      <TableHead className="font-semibold text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRows.map((row) => {
                      const isChecked = selectedKeys.includes(row.row_key);
                      return (
                        <TableRow key={row.row_key} className="hover:bg-muted/30">
                          <TableCell>
                            <Checkbox
                              checked={isChecked}
                              disabled={processing}
                              onCheckedChange={(checked) =>
                                toggleSelectOne(row.row_key, checked === true)
                              }
                              aria-label={`Select log ${row.row_key}`}
                            />
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge
                              variant="outline"
                              className="gap-1.5 font-medium"
                              style={{ borderColor: `${row.company_color}55` }}
                            >
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: row.company_color }}
                              />
                              {row.company_name}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-foreground">
                                {row.user_fname} {row.user_lname}
                              </span>
                              {row.is_flexible_schedule && (
                                <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                                  Flex
                                </Badge>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {row.department_name || "No Department"}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap font-medium">
                            {formatSafeDate(row.log_date)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap font-mono text-xs">
                            <div className="flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                              {formatTime12h(row.time_in)} – {formatTime12h(row.time_out)}
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-semibold">
                            {fmtMinutes(row.work_minutes)}
                          </TableCell>
                          <TableCell
                            className={cn(
                              "text-right font-mono text-xs",
                              row.late_minutes > 0 && "text-destructive font-semibold"
                            )}
                          >
                            {row.late_minutes}m
                          </TableCell>
                          <TableCell
                            className={cn(
                              "text-right font-mono text-xs",
                              row.undertime_minutes > 0 && "text-amber-600 font-semibold"
                            )}
                          >
                            {row.undertime_minutes}m
                          </TableCell>
                          <TableCell
                            className={cn(
                              "text-right font-mono text-xs",
                              row.overtime_minutes > 0 && "text-emerald-600 font-semibold"
                            )}
                          >
                            {row.overtime_minutes}m
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="gap-1.5"
                              onClick={() => openReview(row)}
                            >
                              <FileEdit className="h-3.5 w-3.5" />
                              Review
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Single Log Review & Approve Dialog */}
      <Dialog open={!!reviewRow} onOpenChange={(open) => !open && !processing && setReviewRow(null)}>
        <DialogContent className="w-[95vw] sm:max-w-xl">
          {reviewRow && (
            <>
              <DialogHeader>
                <DialogTitle>Approve Attendance Log</DialogTitle>
                <DialogDescription className="mt-1">
                  {reviewRow.user_fname} {reviewRow.user_lname} •{" "}
                  {reviewRow.department_name || "No Department"} •{" "}
                  {formatSafeDate(reviewRow.log_date, "MMMM dd, yyyy")}
                </DialogDescription>
                <div className="mt-1.5">
                  <Badge
                    variant="outline"
                    className="gap-1.5 font-medium text-xs"
                    style={{ borderColor: `${reviewRow.company_color}55` }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: reviewRow.company_color }}
                    />
                    {reviewRow.company_name}
                  </Badge>
                </div>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg border bg-muted/30">
                    <span className="text-muted-foreground block">Time In</span>
                    <span className="font-mono font-semibold">{formatTime12h(reviewRow.time_in)}</span>
                  </div>
                  <div className="p-2.5 rounded-lg border bg-muted/30">
                    <span className="text-muted-foreground block">Lunch</span>
                    <span className="font-mono font-semibold">
                      {formatTime12h(reviewRow.lunch_start)} – {formatTime12h(reviewRow.lunch_end)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg border bg-muted/30">
                    <span className="text-muted-foreground block">Time Out</span>
                    <span className="font-mono font-semibold">{formatTime12h(reviewRow.time_out)}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground">Work (mins)</label>
                    <Input
                      type="number"
                      min={0}
                      value={editWork}
                      onChange={(e) => setEditWork(clampNonNegInt(e.target.value))}
                      className="h-9 font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground">Late (mins)</label>
                    <Input
                      type="number"
                      min={0}
                      value={editLate}
                      onChange={(e) => setEditLate(clampNonNegInt(e.target.value))}
                      className="h-9 font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground">Undertime (mins)</label>
                    <Input
                      type="number"
                      min={0}
                      value={editUndertime}
                      onChange={(e) => setEditUndertime(clampNonNegInt(e.target.value))}
                      className="h-9 font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground">Overtime (mins)</label>
                    <Input
                      type="number"
                      min={0}
                      value={editOvertime}
                      onChange={(e) => setEditOvertime(clampNonNegInt(e.target.value))}
                      className="h-9 font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase text-muted-foreground">
                    Remarks (Optional)
                  </label>
                  <Textarea
                    placeholder="Add optional remarks..."
                    value={editRemarks}
                    onChange={(e) => setEditRemarks(e.target.value)}
                    disabled={processing}
                    rows={2}
                    className="resize-none"
                  />
                </div>
              </div>

              <DialogFooter>
                <div className="flex items-center justify-end gap-2 w-full">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={processing}
                    className="border-destructive/40 text-destructive hover:bg-destructive/10"
                    onClick={() =>
                      void submitApprovals(
                        [
                          {
                            company_id: reviewRow.company_id,
                            log_id: reviewRow.log_id,
                            employee_id: reviewRow.user_id,
                            date_schedule: reviewRow.log_date,
                            approved_by: getApprovedBy(),
                            work_minutes: 0,
                            late_minutes: 0,
                            undertime_minutes: 0,
                            overtime_minutes: 0,
                            remarks: editRemarks.trim() || "Rejected by Admin",
                            status: "rejected",
                          },
                        ],
                        "rejected"
                      )
                    }
                  >
                    {processing ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                    ) : (
                      <X className="h-4 w-4 mr-1.5" />
                    )}
                    Reject
                  </Button>
                  <Button
                    type="button"
                    disabled={processing}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() =>
                      void submitApprovals(
                        [
                          {
                            company_id: reviewRow.company_id,
                            log_id: reviewRow.log_id,
                            employee_id: reviewRow.user_id,
                            date_schedule: reviewRow.log_date,
                            approved_by: getApprovedBy(),
                            work_minutes: editWork,
                            late_minutes: editLate,
                            undertime_minutes: editUndertime,
                            overtime_minutes: editOvertime,
                            remarks: editRemarks.trim() || null,
                            status: "approved",
                          },
                        ],
                        "approved"
                      )
                    }
                  >
                    {processing ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                    ) : (
                      <Check className="h-4 w-4 mr-1.5" />
                    )}
                    Approve Log
                  </Button>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Bulk Approve / Reject Confirmation */}
      <AlertDialog
        open={bulkAction !== null}
        onOpenChange={(open) => !open && !processing && setBulkAction(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {bulkAction === "approved" ? "Approve" : "Reject"} {selectedKeys.length} Attendance
              Log{selectedKeys.length === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {bulkAction === "approved"
                ? `This will approve all ${selectedKeys.length} selected attendance log${selectedKeys.length === 1 ? "" : "s"} across their respective companies using their calculated Work, Late, Undertime, and Overtime minutes.`
                : `This will reject all ${selectedKeys.length} selected attendance log${selectedKeys.length === 1 ? "" : "s"} with 0 credited minutes.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={processing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleBulkConfirm();
              }}
              disabled={processing}
              className={
                bulkAction === "approved"
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-destructive hover:bg-destructive/90 text-white"
              }
            >
              {processing && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
              {processing
                ? "Processing..."
                : bulkAction === "approved"
                  ? "Approve All Selected"
                  : "Reject All Selected"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
