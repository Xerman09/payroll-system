"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Download,
  Eye,
  FileEdit,
  Inbox,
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getLoggedUser } from "@/lib/auth";

export interface LeaveRequestRow {
  leave_id: number;
  user_id: number;
  department_id: number | null;
  leave_type: string;
  leave_start: string;
  leave_end: string;
  total_days: string | number;
  reason: string | null;
  remarks: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled" | string;
  approver_id: number | null;
  approved_at: string | null;
  filed_at: string | null;
  is_paid?: number | boolean | null;
  emp_attatchment_uuid?: string | null;
  override_attatchment_uuid?: string | null;
  attatchment_uuid?: string | null;
  user_fname: string;
  user_lname: string;
  user_mname: string | null;
  department_name: string | null;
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

function isPaidFlag(v: unknown): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v === 1;
  if (typeof v === "string") return v === "1" || v.toLowerCase() === "true";
  return false;
}

export function LeaveApprovalModule() {
  const [requests, setRequests] = useState<LeaveRequestRow[]>([]);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>("pending");
  const [deptFilter, setDeptFilter] = useState<string>("ALL");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");

  // Selection for bulk actions (pending requests only)
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Review / Action dialogs
  const [reviewRow, setReviewRow] = useState<LeaveRequestRow | null>(null);
  const [bulkAction, setBulkAction] = useState<"approved" | "rejected" | null>(null);
  const [actionRemarks, setActionRemarks] = useState<string>("");
  const [processing, setProcessing] = useState<boolean>(false);

  // In-app attachment preview modal
  const [previewAttachment, setPreviewAttachment] = useState<{
    id: string;
    url: string;
    label: string;
  } | null>(null);

  const loadRequests = useCallback(async () => {
    try {
      setLoading(true);
      const sp = new URLSearchParams({ status: statusFilter });
      const res = await fetch(`/api/leave-approval?${sp.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load leave requests");
      }
      setRequests(Array.isArray(json?.data) ? json.data : []);
      setPendingCount(Number(json?.pendingCount ?? 0));
      setSelectedIds([]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load leave requests";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const departments = useMemo(() => {
    const names = new Set<string>();
    for (const r of requests) {
      if (r.department_name) names.add(r.department_name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [requests]);

  const leaveTypes = useMemo(() => {
    const types = new Set<string>();
    for (const r of requests) {
      if (r.leave_type) types.add(String(r.leave_type).trim());
    }
    return Array.from(types).sort((a, b) => a.localeCompare(b));
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return requests.filter((r) => {
      if (deptFilter !== "ALL" && (r.department_name || "") !== deptFilter) {
        return false;
      }
      if (typeFilter !== "ALL" && String(r.leave_type || "").trim() !== typeFilter) {
        return false;
      }
      const startYmd = String(r.leave_start || "").split("T")[0];
      const endYmd = String(r.leave_end || startYmd).split("T")[0];
      if (dateFrom && endYmd && endYmd < dateFrom) return false;
      if (dateTo && startYmd && startYmd > dateTo) return false;

      if (!q) return true;
      const fullName = [r.user_fname, r.user_mname, r.user_lname]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return (
        fullName.includes(q) ||
        (r.department_name || "").toLowerCase().includes(q) ||
        (r.leave_type || "").toLowerCase().includes(q) ||
        (r.reason || "").toLowerCase().includes(q) ||
        (r.remarks || "").toLowerCase().includes(q)
      );
    });
  }, [requests, deptFilter, typeFilter, dateFrom, dateTo, searchTerm]);

  const pendingInView = useMemo(
    () => filteredRequests.filter((r) => String(r.status).toLowerCase() === "pending"),
    [filteredRequests]
  );

  const totalDaysInView = useMemo(() => {
    const sum = filteredRequests.reduce(
      (acc, r) => acc + (parseFloat(String(r.total_days ?? 0)) || 0),
      0
    );
    return Number.isInteger(sum) ? String(sum) : sum.toFixed(1);
  }, [filteredRequests]);

  const allPendingSelected =
    pendingInView.length > 0 &&
    pendingInView.every((r) => selectedIds.includes(r.leave_id));

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(pendingInView.map((r) => r.leave_id));
    } else {
      setSelectedIds([]);
    }
  };

  const toggleSelectOne = (id: number, checked: boolean) => {
    setSelectedIds((prev) =>
      checked ? Array.from(new Set([...prev, id])) : prev.filter((x) => x !== id)
    );
  };

  const getApproverId = (): number => {
    const user = getLoggedUser() as { user_id?: number; id?: number } | null;
    return Number(user?.user_id ?? user?.id ?? 1) || 1;
  };

  const submitDecision = async (
    leaveIds: number[],
    status: "approved" | "rejected",
    remarks: string
  ) => {
    if (leaveIds.length === 0) return;
    setProcessing(true);
    try {
      const res = await fetch("/api/leave-approval", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leave_ids: leaveIds,
          status,
          remarks,
          approver_id: getApproverId(),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || `Failed to ${status} leave request(s)`);
      }
      toast.success(
        json?.message ||
          `${leaveIds.length} leave request${leaveIds.length === 1 ? "" : "s"} ${status}.`
      );
      setReviewRow(null);
      setBulkAction(null);
      setActionRemarks("");
      await loadRequests();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Action failed";
      toast.error(msg);
    } finally {
      setProcessing(false);
    }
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
      case "cancelled":
        return <Badge variant="secondary">Cancelled</Badge>;
      default:
        return (
          <Badge className="bg-amber-500/10 text-amber-600 border-amber-500/20">
            Pending
          </Badge>
        );
    }
  };

  const getAttachments = (row: LeaveRequestRow) => {
    const out: Array<{ id: string; label: string }> = [];
    if (row.emp_attatchment_uuid) {
      out.push({ id: row.emp_attatchment_uuid, label: "Employee Attachment" });
    }
    if (row.override_attatchment_uuid) {
      out.push({ id: row.override_attatchment_uuid, label: "Override Attachment" });
    }
    if (
      row.attatchment_uuid &&
      row.attatchment_uuid !== row.emp_attatchment_uuid &&
      row.attatchment_uuid !== row.override_attatchment_uuid
    ) {
      out.push({ id: row.attatchment_uuid, label: "Supporting Attachment" });
    }
    return out;
  };

  const hasActiveFilters =
    deptFilter !== "ALL" ||
    typeFilter !== "ALL" ||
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
              <CalendarDays className="h-7 w-7 text-primary" />
              Leave Approval
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Admin view: review, approve, or reject employee leave requests across all departments.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadRequests()}
            disabled={loading}
            className="h-9 gap-2"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        <Separator className="bg-gray-200 dark:bg-gray-800" />

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="p-4 border-gray-200 dark:border-gray-800 bg-white/50 dark:bg-gray-900/50">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              Pending Approval
            </div>
            <div className="mt-1 text-2xl font-bold text-amber-600">
              {pendingCount}
            </div>
          </Card>

          <Card className="p-4 border-gray-200 dark:border-gray-800 bg-white/50 dark:bg-gray-900/50">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              Showing Requests
            </div>
            <div className="mt-1 text-2xl font-bold">{filteredRequests.length}</div>
          </Card>

          <Card className="p-4 border-gray-200 dark:border-gray-800 bg-white/50 dark:bg-gray-900/50">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              Total Leave Days (Filtered)
            </div>
            <div className="mt-1 text-2xl font-bold text-primary">
              {totalDaysInView} day{totalDaysInView === "1" ? "" : "s"}
            </div>
          </Card>
        </div>

        {/* Main Card */}
        <Card className="border-gray-200 dark:border-gray-800 shadow-sm bg-white/50 dark:bg-gray-900/50 backdrop-blur-xl">
          <CardHeader className="pb-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-lg font-medium">Leave Requests</CardTitle>
                <CardDescription>
                  Select multiple pending requests for bulk approval/rejection, or review individually.
                </CardDescription>
              </div>

              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="px-2.5 py-1">
                    {selectedIds.length} selected
                  </Badge>
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => {
                      setActionRemarks("");
                      setBulkAction("approved");
                    }}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Approve Selected
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10"
                    onClick={() => {
                      setActionRemarks("");
                      setBulkAction("rejected");
                    }}
                  >
                    <XCircle className="h-4 w-4" />
                    Reject Selected
                  </Button>
                </div>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Filters Bar */}
            <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/20 p-3">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search employee, department, type, or reason..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 h-9"
                />
              </div>

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[150px] h-9">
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
                  {departments.map((dept) => (
                    <SelectItem key={dept} value={dept}>
                      {dept}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="w-[170px] h-9">
                  <SelectValue placeholder="All Leave Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Leave Types</SelectItem>
                  {leaveTypes.map((lt) => (
                    <SelectItem key={lt} value={lt}>
                      {lt}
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
                  title="Leave date from"
                />
                <span className="text-xs text-muted-foreground">to</span>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-[145px] h-9 font-mono text-xs"
                  title="Leave date to"
                />
              </div>

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 text-xs"
                  onClick={() => {
                    setSearchTerm("");
                    setDeptFilter("ALL");
                    setTypeFilter("ALL");
                    setDateFrom("");
                    setDateTo("");
                  }}
                >
                  Clear
                </Button>
              )}
            </div>

            {/* Table */}
            <div className="rounded-md border overflow-x-auto">
              {loading ? (
                <div className="h-56 flex flex-col items-center justify-center text-muted-foreground">
                  <div className="h-7 w-7 rounded-full border-4 border-primary/20 border-t-primary animate-spin mb-3" />
                  <p className="text-sm font-medium">Loading leave requests...</p>
                </div>
              ) : filteredRequests.length === 0 ? (
                <div className="h-56 flex flex-col items-center justify-center text-muted-foreground">
                  <div className="p-3 bg-muted/50 rounded-full mb-3">
                    <Inbox className="h-7 w-7 text-muted-foreground/50" />
                  </div>
                  <p className="font-medium text-foreground">No Leave Requests Found</p>
                  <p className="text-sm">
                    There are no leave requests matching your current filter.
                  </p>
                </div>
              ) : (
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="w-[42px]">
                        <Checkbox
                          checked={allPendingSelected}
                          disabled={pendingInView.length === 0}
                          onCheckedChange={(checked) => toggleSelectAll(checked === true)}
                          aria-label="Select all pending leave requests"
                        />
                      </TableHead>
                      <TableHead className="font-semibold min-w-[200px]">Employee</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap">Leave Type</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap">Leave Period</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap">Days</TableHead>
                      <TableHead className="font-semibold min-w-[200px]">Reason</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap">Filed At</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap">Status</TableHead>
                      <TableHead className="font-semibold text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRequests.map((req) => {
                      const isPending = String(req.status).toLowerCase() === "pending";
                      const isChecked = selectedIds.includes(req.leave_id);
                      const fullName = [req.user_fname, req.user_mname, req.user_lname]
                        .filter(Boolean)
                        .join(" ");
                      const paid = isPaidFlag(req.is_paid);

                      return (
                        <TableRow key={req.leave_id} className="hover:bg-muted/30">
                          <TableCell>
                            <Checkbox
                              checked={isChecked}
                              disabled={!isPending}
                              onCheckedChange={(checked) =>
                                toggleSelectOne(req.leave_id, checked === true)
                              }
                              aria-label={`Select leave request #${req.leave_id}`}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="font-semibold text-foreground">{fullName}</div>
                            <div className="text-xs text-muted-foreground">
                              {req.department_name || "No Department"}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <div className="font-medium text-sm uppercase">
                              {req.leave_type || "—"}
                            </div>
                            <Badge
                              variant="outline"
                              className={
                                paid
                                  ? "mt-0.5 text-[10px] px-1.5 py-0 border-emerald-500/30 text-emerald-600"
                                  : "mt-0.5 text-[10px] px-1.5 py-0 text-muted-foreground"
                              }
                            >
                              {paid ? "Paid" : "Unpaid"}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">
                            {formatSafeDate(req.leave_start)}
                            {req.leave_end && req.leave_end !== req.leave_start && (
                              <> – {formatSafeDate(req.leave_end)}</>
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge variant="secondary" className="font-mono">
                              {req.total_days ?? 0}d
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <p className="text-sm text-muted-foreground line-clamp-2 max-w-xs">
                              {req.reason || "—"}
                            </p>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                            {formatSafeDate(req.filed_at, "MMM dd, yyyy hh:mm a")}
                          </TableCell>
                          <TableCell>{getStatusBadge(req.status)}</TableCell>
                          <TableCell className="text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="gap-1.5"
                              onClick={() => {
                                setActionRemarks(req.remarks || "");
                                setReviewRow(req);
                              }}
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

      {/* Single Request Review Dialog */}
      <Dialog open={!!reviewRow} onOpenChange={(open) => !open && setReviewRow(null)}>
        <DialogContent className="w-[95vw] sm:max-w-xl">
          {reviewRow && (
            <>
              <DialogHeader>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <DialogTitle>Leave Request #{reviewRow.leave_id}</DialogTitle>
                    <DialogDescription className="mt-1">
                      {[reviewRow.user_fname, reviewRow.user_mname, reviewRow.user_lname]
                        .filter(Boolean)
                        .join(" ")}{" "}
                      • {reviewRow.department_name || "No Department"}
                    </DialogDescription>
                  </div>
                  <div className="mr-6">{getStatusBadge(reviewRow.status)}</div>
                </div>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-lg border bg-muted/30">
                    <div className="text-[11px] font-semibold uppercase text-muted-foreground">
                      Leave Type
                    </div>
                    <div className="text-sm font-semibold uppercase mt-0.5">
                      {reviewRow.leave_type || "—"}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border bg-muted/30">
                    <div className="text-[11px] font-semibold uppercase text-muted-foreground">
                      Total Days
                    </div>
                    <div className="text-sm font-mono font-semibold mt-0.5 text-primary">
                      {reviewRow.total_days ?? 0} day(s)
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border bg-muted/30">
                    <div className="text-[11px] font-semibold uppercase text-muted-foreground">
                      Compensation
                    </div>
                    <div className="text-sm font-semibold mt-0.5">
                      {isPaidFlag(reviewRow.is_paid) ? "Paid" : "Unpaid"}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 p-3 rounded-lg border bg-muted/20 text-sm">
                  <div>
                    <span className="text-[11px] font-semibold uppercase text-muted-foreground block">
                      Leave Start
                    </span>
                    <span className="font-medium">{formatSafeDate(reviewRow.leave_start)}</span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold uppercase text-muted-foreground block">
                      Leave End
                    </span>
                    <span className="font-medium">{formatSafeDate(reviewRow.leave_end)}</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-bold uppercase text-muted-foreground">
                    Reason
                  </div>
                  <div className="p-3 rounded-lg border bg-muted/20 text-sm whitespace-pre-wrap">
                    {reviewRow.reason || "No reason specified."}
                  </div>
                </div>

                {/* Attachments */}
                {getAttachments(reviewRow).length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold uppercase text-muted-foreground">
                      Attachments
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {getAttachments(reviewRow).map((att) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() =>
                            setPreviewAttachment({
                              id: att.id,
                              url: `/api/assets/${encodeURIComponent(att.id)}`,
                              label: att.label,
                            })
                          }
                          className="flex items-center gap-2 px-3 py-2 rounded-lg border bg-muted/30 hover:bg-primary/5 hover:border-primary/30 text-sm font-medium transition-colors cursor-pointer"
                        >
                          <Eye className="h-4 w-4 text-primary" />
                          {att.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-xs font-bold uppercase text-muted-foreground">
                    Remarks (Optional)
                  </div>
                  <Textarea
                    placeholder="Add approval or rejection notes..."
                    value={actionRemarks}
                    onChange={(e) => setActionRemarks(e.target.value)}
                    disabled={
                      String(reviewRow.status).toLowerCase() !== "pending" || processing
                    }
                    rows={3}
                    className="resize-none"
                  />
                </div>

                <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground pt-1 border-t">
                  <span>Filed: {formatSafeDate(reviewRow.filed_at, "MMM dd, yyyy hh:mm a")}</span>
                  {reviewRow.approved_at && (
                    <span>
                      Processed: {formatSafeDate(reviewRow.approved_at, "MMM dd, yyyy hh:mm a")}
                    </span>
                  )}
                </div>
              </div>

              <DialogFooter>
                {String(reviewRow.status).toLowerCase() === "pending" ? (
                  <div className="flex items-center justify-end gap-2 w-full">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={processing}
                      className="border-destructive/40 text-destructive hover:bg-destructive/10"
                      onClick={() =>
                        void submitDecision([reviewRow.leave_id], "rejected", actionRemarks)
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
                        void submitDecision([reviewRow.leave_id], "approved", actionRemarks)
                      }
                    >
                      {processing ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                      ) : (
                        <Check className="h-4 w-4 mr-1.5" />
                      )}
                      Approve
                    </Button>
                  </div>
                ) : (
                  <Button type="button" variant="outline" onClick={() => setReviewRow(null)}>
                    Close
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Bulk Approve / Reject Dialog */}
      <Dialog open={bulkAction !== null} onOpenChange={(open) => !open && setBulkAction(null)}>
        <DialogContent className="w-[95vw] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {bulkAction === "approved" ? "Approve" : "Reject"} {selectedIds.length} Leave
              Request{selectedIds.length === 1 ? "" : "s"}?
            </DialogTitle>
            <DialogDescription>
              This will mark all {selectedIds.length} selected pending leave request
              {selectedIds.length === 1 ? "" : "s"} as{" "}
              <span className="font-semibold">{bulkAction}</span>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5 py-2">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              Remarks (Optional)
            </div>
            <Textarea
              placeholder="Add remarks applied to all selected requests..."
              value={actionRemarks}
              onChange={(e) => setActionRemarks(e.target.value)}
              disabled={processing}
              rows={3}
              className="resize-none"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={processing}
              onClick={() => setBulkAction(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={processing || !bulkAction}
              className={
                bulkAction === "approved"
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-destructive hover:bg-destructive/90 text-white"
              }
              onClick={() =>
                bulkAction && void submitDecision(selectedIds, bulkAction, actionRemarks)
              }
            >
              {processing && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
              Confirm {bulkAction === "approved" ? "Approval" : "Rejection"}
            </Button>
          </DialogFooter>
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
                {previewAttachment?.label || "Attachment Preview"}
              </DialogTitle>
            </div>
            {previewAttachment && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="mr-6 shrink-0 gap-1.5"
              >
                <a href={previewAttachment.url} download>
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
              </Button>
            )}
          </DialogHeader>
          <div className="p-4 bg-muted/20 flex items-center justify-center min-h-[320px] max-h-[80vh] overflow-auto">
            {previewAttachment && (
              <iframe
                src={previewAttachment.url}
                title={previewAttachment.label}
                className="w-full h-[72vh] rounded-lg border bg-white"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
