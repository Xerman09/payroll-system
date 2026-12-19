"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Download,
  Eye,
  FileEdit,
  FileText,
  Inbox,
  Layers,
  Loader2,
  Paperclip,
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

type ChangeRequestFile = {
  id: number;
  attendance_change_request_id: number;
  directus_files_id:
    | {
        id: string;
        filename_download: string;
      }
    | string;
};

type UnifiedChangeRequestRow = {
  row_key: string;
  company_id: string;
  company_name: string;
  company_color: string;
  id: number;
  user_id: number;
  user_fname: string;
  user_lname: string;
  department_id: number | null;
  department_name: string | null;
  log_date: string;
  reason: string | null;
  status: "pending" | "approved" | "rejected" | string;
  old_time_in?: string | null;
  old_lunch_start?: string | null;
  old_lunch_end?: string | null;
  old_break_start?: string | null;
  old_break_end?: string | null;
  old_time_out?: string | null;
  time_in: string | null;
  lunch_start: string | null;
  lunch_end: string | null;
  break_start: string | null;
  break_end: string | null;
  time_out: string | null;
  date_created?: string | null;
  attendance_change_request_files?: ChangeRequestFile[];
};

type CompanyMeta = {
  id: string;
  name: string;
  color: string;
  status: "ok" | "unavailable" | "offline";
  pendingCount: number;
  count: number;
  error?: string;
};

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

function formatTime12h(timeString?: string | null): string {
  if (!timeString) return "--:--";
  if (timeString.includes("T")) {
    const date = new Date(timeString);
    if (!isValid(date)) return "--:--";
    return format(date, "hh:mm a");
  }
  const [hours, minutes] = timeString.split(":");
  if (hours && minutes) {
    const h = parseInt(hours, 10);
    if (isNaN(h)) return "--:--";
    const ampm = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 || 12;
    return `${h12.toString().padStart(2, "0")}:${minutes.slice(0, 2)} ${ampm}`;
  }
  return "--:--";
}

function isImageFile(filename: string): boolean {
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(filename);
}

function TimeComparison({
  label,
  oldTime,
  newTime,
}: {
  label: string;
  oldTime?: string | null;
  newTime?: string | null;
}) {
  if (!newTime && !oldTime) return null;
  return (
    <div className="flex items-center justify-between p-3 rounded-xl bg-muted/50 border border-border/50">
      <span className="text-sm font-semibold text-muted-foreground w-1/3">{label}</span>
      <div className="flex items-center gap-3 flex-1 justify-end">
        <span className="text-sm font-medium line-through text-muted-foreground/70">
          {formatTime12h(oldTime)}
        </span>
        <ArrowRight className="h-4 w-4 text-primary/50" />
        <span className="text-sm font-bold text-primary">{formatTime12h(newTime)}</span>
      </div>
    </div>
  );
}

export default function UnifiedChangeRequestsModule() {
  const [rows, setRows] = useState<UnifiedChangeRequestRow[]>([]);
  const [companies, setCompanies] = useState<CompanyMeta[]>([]);
  const [totalPending, setTotalPending] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>("pending");
  const [companyFilter, setCompanyFilter] = useState<string>("ALL");
  const [deptFilter, setDeptFilter] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState<string>("");

  // Selection for bulk approve/reject
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState<"approved" | "rejected" | null>(null);
  const [processing, setProcessing] = useState<boolean>(false);

  // Review & Attachment Preview Modals
  const [reviewRow, setReviewRow] = useState<UnifiedChangeRequestRow | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<{
    url: string;
    filename: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const sp = new URLSearchParams({ status: statusFilter });
      const res = await fetch(`/api/unified/change-requests?${sp.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load unified change requests");
      }
      setRows(Array.isArray(json?.data) ? json.data : []);
      setCompanies(Array.isArray(json?.companies) ? json.companies : []);
      setTotalPending(Number(json?.pendingCount ?? 0));
      setSelectedKeys([]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load change requests";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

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
      if (!q) return true;
      const fullName = `${r.user_fname} ${r.user_lname}`.toLowerCase();
      return (
        fullName.includes(q) ||
        r.company_name.toLowerCase().includes(q) ||
        (r.department_name || "").toLowerCase().includes(q) ||
        (r.reason || "").toLowerCase().includes(q)
      );
    });
  }, [rows, companyFilter, deptFilter, searchTerm]);

  const pendingInView = useMemo(
    () => filteredRows.filter((r) => String(r.status).toLowerCase() === "pending"),
    [filteredRows]
  );

  const allPendingSelected =
    pendingInView.length > 0 &&
    pendingInView.every((r) => selectedKeys.includes(r.row_key));

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedKeys(pendingInView.map((r) => r.row_key));
    } else {
      setSelectedKeys([]);
    }
  };

  const toggleSelectOne = (rowKey: string, checked: boolean) => {
    setSelectedKeys((prev) =>
      checked ? Array.from(new Set([...prev, rowKey])) : prev.filter((k) => k !== rowKey)
    );
  };

  const submitPatch = async (
    items: Array<{ company_id: string; id: number }>,
    status: "approved" | "rejected"
  ) => {
    if (items.length === 0) return;
    setProcessing(true);
    try {
      const res = await fetch("/api/unified/change-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items, status }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || `Failed to ${status} change request(s)`);
      }
      const succeeded = Number(json?.succeeded ?? items.length);
      const failed = Number(json?.failed ?? 0);
      toast.success(
        `${succeeded} change request${succeeded === 1 ? "" : "s"} ${status} successfully${failed > 0 ? ` (${failed} failed)` : ""}.`
      );
      setReviewRow(null);
      setBulkAction(null);
      setSelectedKeys([]);
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to process request";
      toast.error(msg);
    } finally {
      setProcessing(false);
    }
  };

  const handleBulkConfirm = async () => {
    if (!bulkAction || selectedKeys.length === 0) return;
    const keySet = new Set(selectedKeys);
    const items = rows
      .filter((r) => keySet.has(r.row_key))
      .map((r) => ({ company_id: r.company_id, id: r.id }));
    await submitPatch(items, bulkAction);
  };

  const getStatusBadge = (status: string) => {
    switch (String(status || "").toLowerCase()) {
      case "approved":
        return (
          <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20">
            Approved
          </Badge>
        );
      case "rejected":
        return (
          <Badge className="bg-destructive/10 text-destructive border-destructive/20">
            Rejected
          </Badge>
        );
      default:
        return (
          <Badge className="bg-amber-500/10 text-amber-600 border-amber-500/20">
            Pending
          </Badge>
        );
    }
  };

  const onlineCompaniesCount = companies.filter((c) => c.status === "ok").length;

  return (
    <DashboardLayout>
      <div className="flex-1 space-y-6 max-w-7xl mx-auto w-full pt-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <Layers className="h-7 w-7 text-primary" />
              Unified Change Request Approval
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Review, approve, or reject attendance modification requests across all connected companies from one view.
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
              Total Pending (All Companies)
            </div>
            <div className="mt-1 text-2xl font-bold text-amber-600">{totalPending}</div>
          </Card>
          <Card className="p-4 border-gray-200 dark:border-gray-800 bg-white/50 dark:bg-gray-900/50">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              Showing Requests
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
                      <Badge
                        variant="secondary"
                        className="px-1.5 py-0 text-[10px]"
                      >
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
            <CardTitle className="text-lg font-medium">
              Attendance Change Requests
            </CardTitle>
            <CardDescription>
              Approving a request updates that employee&apos;s attendance log in their company&apos;s Directus instance and resets it to pending for payroll verification.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Filters Bar */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search employee, company, department, or reason..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 h-9"
                />
              </div>

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[155px] h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pending Only</SelectItem>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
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
                  <p className="text-sm font-medium">Loading change requests across companies...</p>
                </div>
              ) : filteredRows.length === 0 ? (
                <div className="h-56 flex flex-col items-center justify-center text-muted-foreground">
                  <div className="p-3 bg-muted/50 rounded-full mb-3">
                    <Inbox className="h-7 w-7 text-muted-foreground/50" />
                  </div>
                  <p className="font-medium text-foreground">No Change Requests Found</p>
                  <p className="text-sm">
                    There are no attendance change requests matching your current filter.
                  </p>
                </div>
              ) : (
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="w-[42px]">
                        <Checkbox
                          checked={allPendingSelected}
                          disabled={pendingInView.length === 0 || processing}
                          onCheckedChange={(checked) => toggleSelectAll(checked === true)}
                          aria-label="Select all pending change requests"
                        />
                      </TableHead>
                      <TableHead className="font-semibold whitespace-nowrap">Company</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap">Employee</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap">Log Date</TableHead>
                      <TableHead className="font-semibold min-w-[220px]">Reason</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap">Status</TableHead>
                      <TableHead className="font-semibold text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRows.map((req) => {
                      const isPending = String(req.status).toLowerCase() === "pending";
                      const isChecked = selectedKeys.includes(req.row_key);

                      return (
                        <TableRow key={req.row_key} className="hover:bg-muted/30">
                          <TableCell>
                            <Checkbox
                              checked={isChecked}
                              disabled={!isPending || processing}
                              onCheckedChange={(checked) =>
                                toggleSelectOne(req.row_key, checked === true)
                              }
                              aria-label={`Select change request ${req.row_key}`}
                            />
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge
                              variant="outline"
                              className="gap-1.5 font-medium"
                              style={{ borderColor: `${req.company_color}55` }}
                            >
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: req.company_color }}
                              />
                              {req.company_name}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="font-semibold text-foreground">
                              {req.user_fname} {req.user_lname}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {req.department_name || "No Department"}
                            </div>
                          </TableCell>
                          <TableCell className="font-medium whitespace-nowrap">
                            {formatSafeDate(req.log_date)}
                          </TableCell>
                          <TableCell>
                            <p className="text-sm text-muted-foreground line-clamp-2 max-w-md">
                              {req.reason || "—"}
                            </p>
                          </TableCell>
                          <TableCell>{getStatusBadge(req.status)}</TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setReviewRow(req)}
                              className="gap-1.5"
                            >
                              <FileEdit className="h-3.5 w-3.5" />
                              {isPending ? "Review" : "View"}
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

      {/* Single Request Review Modal */}
      <Dialog
        open={!!reviewRow}
        onOpenChange={(open) => {
          if (!open) {
            setReviewRow(null);
            setPreviewAttachment(null);
          }
        }}
      >
        <DialogContent className="w-[95vw] sm:max-w-2xl p-0 overflow-hidden border shadow-2xl">
          {reviewRow && (
            <>
              <DialogHeader className="p-6 pb-0">
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-primary/10 rounded-xl">
                      <FileText className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <DialogTitle className="text-xl">
                        Review Attendance Change Request
                      </DialogTitle>
                      <p className="text-sm text-muted-foreground mt-1">
                        Requested by{" "}
                        <span className="font-semibold text-foreground">
                          {reviewRow.user_fname} {reviewRow.user_lname}
                        </span>{" "}
                        for{" "}
                        <span className="font-semibold text-foreground">
                          {formatSafeDate(reviewRow.log_date, "MMMM dd, yyyy")}
                        </span>
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-muted-foreground">
                        <Badge
                          variant="outline"
                          className="gap-1.5 font-medium"
                          style={{ borderColor: `${reviewRow.company_color}55` }}
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: reviewRow.company_color }}
                          />
                          {reviewRow.company_name}
                        </Badge>
                        {reviewRow.department_name && (
                          <span className="flex items-center gap-1">
                            <Building2 className="h-3.5 w-3.5" />
                            {reviewRow.department_name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="mr-6">{getStatusBadge(reviewRow.status)}</div>
                </div>
              </DialogHeader>

              <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    Reason
                  </h3>
                  <div className="p-4 bg-muted/30 rounded-xl border border-border/50 text-sm whitespace-pre-wrap">
                    {reviewRow.reason || "No reason provided."}
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    Requested Time Changes
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <TimeComparison label="Time In" oldTime={reviewRow.old_time_in} newTime={reviewRow.time_in} />
                    <TimeComparison label="Lunch Start" oldTime={reviewRow.old_lunch_start} newTime={reviewRow.lunch_start} />
                    <TimeComparison label="Lunch End" oldTime={reviewRow.old_lunch_end} newTime={reviewRow.lunch_end} />
                    <TimeComparison label="Break Start" oldTime={reviewRow.old_break_start} newTime={reviewRow.break_start} />
                    <TimeComparison label="Break End" oldTime={reviewRow.old_break_end} newTime={reviewRow.break_end} />
                    <TimeComparison label="Time Out" oldTime={reviewRow.old_time_out} newTime={reviewRow.time_out} />
                  </div>
                </div>

                {reviewRow.attendance_change_request_files &&
                  reviewRow.attendance_change_request_files.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                        Attached Proofs
                      </h3>
                      <div className="flex flex-wrap gap-3">
                        {reviewRow.attendance_change_request_files.map((file) => {
                          const fileData =
                            typeof file.directus_files_id === "object" &&
                            file.directus_files_id !== null
                              ? file.directus_files_id
                              : {
                                  id: String(file.directus_files_id),
                                  filename_download: "Attachment",
                                };
                          const fileUrl = `/api/unified/change-requests/asset?companyId=${encodeURIComponent(
                            reviewRow.company_id
                          )}&fileId=${encodeURIComponent(fileData.id)}`;

                          return (
                            <button
                              key={file.id}
                              type="button"
                              onClick={() =>
                                setPreviewAttachment({
                                  url: fileUrl,
                                  filename: fileData.filename_download,
                                })
                              }
                              className="flex items-center gap-2 p-3 bg-muted/30 hover:bg-primary/5 hover:border-primary/30 border border-border/50 rounded-xl transition-all group cursor-pointer text-left"
                            >
                              <Eye className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
                              <span className="text-sm font-medium">
                                {fileData.filename_download}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
              </div>

              <div className="p-6 pt-3 border-t flex items-center justify-end gap-3">
                {String(reviewRow.status).toLowerCase() === "pending" ? (
                  <>
                    <Button
                      variant="outline"
                      onClick={() =>
                        void submitPatch(
                          [{ company_id: reviewRow.company_id, id: reviewRow.id }],
                          "rejected"
                        )
                      }
                      disabled={processing}
                      className="rounded-xl border-destructive/30 text-destructive hover:bg-destructive/10"
                    >
                      {processing ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      ) : (
                        <X className="h-4 w-4 mr-2" />
                      )}
                      Reject
                    </Button>
                    <Button
                      onClick={() =>
                        void submitPatch(
                          [{ company_id: reviewRow.company_id, id: reviewRow.id }],
                          "approved"
                        )
                      }
                      disabled={processing}
                      className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      {processing ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      ) : (
                        <Check className="h-4 w-4 mr-2" />
                      )}
                      Approve Request
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => setReviewRow(null)}
                    className="rounded-xl"
                  >
                    Close
                  </Button>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Attachment Preview Modal */}
      <Dialog
        open={!!previewAttachment}
        onOpenChange={(isOpen) => !isOpen && setPreviewAttachment(null)}
      >
        <DialogContent className="w-[95vw] sm:max-w-4xl md:max-w-5xl p-0 overflow-hidden border shadow-2xl">
          <DialogHeader className="px-6 py-4 border-b flex flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 bg-primary/10 rounded-lg shrink-0">
                <Paperclip className="h-4 w-4 text-primary" />
              </div>
              <DialogTitle className="text-base font-semibold truncate">
                {previewAttachment?.filename || "Attachment Preview"}
              </DialogTitle>
            </div>
            {previewAttachment && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="mr-6 shrink-0 gap-1.5"
              >
                <a href={previewAttachment.url} download={previewAttachment.filename}>
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
              </Button>
            )}
          </DialogHeader>

          <div className="p-4 bg-muted/20 flex items-center justify-center min-h-[320px] max-h-[80vh] overflow-auto">
            {previewAttachment &&
              (isImageFile(previewAttachment.filename) ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={previewAttachment.url}
                  alt={previewAttachment.filename}
                  className="max-h-[72vh] max-w-full object-contain rounded-lg shadow-sm"
                />
              ) : (
                <iframe
                  src={previewAttachment.url}
                  title={previewAttachment.filename}
                  className="w-full h-[72vh] rounded-lg border bg-white"
                />
              ))}
          </div>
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
              {bulkAction === "approved" ? "Approve" : "Reject"} {selectedKeys.length} Change
              Request{selectedKeys.length === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {bulkAction === "approved"
                ? `This will approve all ${selectedKeys.length} selected pending change request${selectedKeys.length === 1 ? "" : "s"} across their respective companies, apply their requested times to attendance logs, and reset those logs to pending for payroll verification.`
                : `This will reject all ${selectedKeys.length} selected pending change request${selectedKeys.length === 1 ? "" : "s"} across their respective companies.`}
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
