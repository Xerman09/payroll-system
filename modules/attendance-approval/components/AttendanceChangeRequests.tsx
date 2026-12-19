"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  Search,
  Eye,
  EyeOff,
  RefreshCw,
  FileEdit,
  Inbox,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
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
import { toast } from "sonner";
import type { AttendanceChangeRequestWithUser } from "../types";
import { fetchChangeRequests, reviewChangeRequest } from "../providers/attendanceApi";
import { ChangeRequestReviewDialog } from "./ChangeRequestReviewDialog";

interface Props {
  onPendingCountChange?: (count: number) => void;
  onRequestApproved?: () => void;
}

function formatLogDate(dateStr?: string | null): string {
  if (!dateStr) return "—";
  try {
    const parsed = parseISO(dateStr);
    if (isValid(parsed)) return format(parsed, "MMM dd, yyyy");
    const fallback = new Date(dateStr);
    if (isValid(fallback)) return format(fallback, "MMM dd, yyyy");
    return "—";
  } catch {
    return "—";
  }
}

export function AttendanceChangeRequests({
  onPendingCountChange,
  onRequestApproved,
}: Props) {
  const [searchTerm, setSearchTerm] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("ALL");
  const [showResolved, setShowResolved] = useState(false);
  const [requests, setRequests] = useState<AttendanceChangeRequestWithUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);
  const [selectedRequest, setSelectedRequest] =
    useState<AttendanceChangeRequestWithUser | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkAction, setBulkAction] = useState<"approved" | "rejected" | null>(null);
  const [bulkProcessing, setBulkProcessing] = useState(false);

  const loadRequests = useCallback(async () => {
    try {
      setIsLoading(true);
      const status = showResolved ? "all" : "pending";
      const response = await fetchChangeRequests(status);
      setRequests(response.data || []);
      setUnavailableReason(response.unavailable ? response.unavailableReason || "Collection not configured in Directus." : null);
      setSelectedIds([]);
      onPendingCountChange?.(response.pendingCount);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to load attendance change requests";
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  }, [showResolved, onPendingCountChange]);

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

  const filteredRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return requests.filter((req) => {
      if (
        departmentFilter !== "ALL" &&
        (req.department_name || "") !== departmentFilter
      ) {
        return false;
      }
      if (!q) return true;
      const fullName = `${req.user_fname} ${req.user_lname}`.toLowerCase();
      const dept = (req.department_name || "").toLowerCase();
      const reason = (req.reason || "").toLowerCase();
      return fullName.includes(q) || dept.includes(q) || reason.includes(q);
    });
  }, [requests, searchTerm, departmentFilter]);

  const pendingInView = useMemo(
    () => filteredRequests.filter((r) => String(r.status).toLowerCase() === "pending"),
    [filteredRequests]
  );

  const allPendingSelected =
    pendingInView.length > 0 &&
    pendingInView.every((r) => selectedIds.includes(r.id));

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(pendingInView.map((r) => r.id));
    } else {
      setSelectedIds([]);
    }
  };

  const toggleSelectOne = (id: number, checked: boolean) => {
    setSelectedIds((prev) =>
      checked ? Array.from(new Set([...prev, id])) : prev.filter((x) => x !== id)
    );
  };

  const handleBulkConfirm = async () => {
    if (!bulkAction || selectedIds.length === 0) return;
    setBulkProcessing(true);
    let succeeded = 0;
    let failed = 0;
    try {
      for (const id of selectedIds) {
        try {
          await reviewChangeRequest(id, bulkAction);
          succeeded += 1;
        } catch {
          failed += 1;
        }
      }
      if (succeeded > 0) {
        toast.success(
          `${succeeded} change request${succeeded === 1 ? "" : "s"} ${bulkAction} successfully${failed > 0 ? ` (${failed} failed)` : ""}.`
        );
      } else if (failed > 0) {
        toast.error(`Failed to process ${failed} change request${failed === 1 ? "" : "s"}.`);
      }
      const wasApprove = bulkAction === "approved";
      setBulkAction(null);
      setSelectedIds([]);
      await loadRequests();
      if (wasApprove && succeeded > 0) {
        onRequestApproved?.();
      }
    } finally {
      setBulkProcessing(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "approved":
        return (
          <Badge className="bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 border-emerald-500/20">
            Approved
          </Badge>
        );
      case "rejected":
        return (
          <Badge className="bg-destructive/10 text-destructive hover:bg-destructive/20 border-destructive/20">
            Rejected
          </Badge>
        );
      default:
        return (
          <Badge className="bg-amber-500/10 text-amber-600 hover:bg-amber-500/20 border-amber-500/20">
            Pending
          </Badge>
        );
    }
  };

  return (
    <div className="space-y-4">
      {/* Filters Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, department, or reason..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 h-9"
            />
          </div>

          <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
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

          <div className="flex items-center gap-2 border rounded-md px-3 h-9 bg-background">
            <Checkbox
              id="show-resolved-change-requests"
              checked={showResolved}
              onCheckedChange={(checked) => setShowResolved(checked === true)}
            />
            <label
              htmlFor="show-resolved-change-requests"
              className="text-sm font-medium text-muted-foreground cursor-pointer select-none whitespace-nowrap flex items-center gap-1.5"
            >
              {showResolved ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
              Show Resolved
            </label>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadRequests()}
          disabled={isLoading}
          className="h-9 gap-2"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="px-2.5 py-0.5 font-semibold">
              {selectedIds.length} selected
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground"
              onClick={() => setSelectedIds([])}
              disabled={bulkProcessing}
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
              disabled={bulkProcessing}
            >
              <XCircle className="h-4 w-4" />
              Reject Selected
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={() => setBulkAction("approved")}
              disabled={bulkProcessing}
            >
              <CheckCircle2 className="h-4 w-4" />
              Approve Selected ({selectedIds.length})
            </Button>
          </div>
        </div>
      )}

      {/* Table */}
      {unavailableReason && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div className="space-y-1">
            <p className="font-semibold">Attendance Change Requests Not Enabled in Directus</p>
            <p className="text-xs leading-relaxed opacity-90">
              {unavailableReason} Grant Read/Update permissions (or create the{" "}
              <code className="font-mono bg-amber-500/20 px-1 rounded">attendance_change_request</code>{" "}
              and{" "}
              <code className="font-mono bg-amber-500/20 px-1 rounded">attendance_change_request_files</code>{" "}
              collections) in Directus to enable this tab.
            </p>
          </div>
        </div>
      )}

      <div className="rounded-md border overflow-x-auto">
        {isLoading ? (
          <div className="h-56 flex flex-col items-center justify-center text-muted-foreground">
            <div className="h-7 w-7 rounded-full border-4 border-primary/20 border-t-primary animate-spin mb-3" />
            <p className="text-sm font-medium">Loading change requests...</p>
          </div>
        ) : filteredRequests.length === 0 ? (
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
                    disabled={pendingInView.length === 0 || bulkProcessing}
                    onCheckedChange={(checked) => toggleSelectAll(checked === true)}
                    aria-label="Select all pending change requests"
                  />
                </TableHead>
                <TableHead className="font-semibold whitespace-nowrap">
                  Employee
                </TableHead>
                <TableHead className="font-semibold whitespace-nowrap">
                  Log Date
                </TableHead>
                <TableHead className="font-semibold min-w-[220px]">
                  Reason
                </TableHead>
                <TableHead className="font-semibold whitespace-nowrap">
                  Status
                </TableHead>
                <TableHead className="font-semibold text-right">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRequests.map((req) => {
                const isPending = String(req.status).toLowerCase() === "pending";
                const isChecked = selectedIds.includes(req.id);
                return (
                <TableRow key={req.id} className="hover:bg-muted/30">
                  <TableCell>
                    <Checkbox
                      checked={isChecked}
                      disabled={!isPending || bulkProcessing}
                      onCheckedChange={(checked) =>
                        toggleSelectOne(req.id, checked === true)
                      }
                      aria-label={`Select change request #${req.id}`}
                    />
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
                    {formatLogDate(req.log_date)}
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
                      onClick={() => setSelectedRequest(req)}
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

      <ChangeRequestReviewDialog
        open={!!selectedRequest}
        onOpenChange={(open) => !open && setSelectedRequest(null)}
        request={selectedRequest}
        onSuccess={(status) => {
          void loadRequests();
          if (status === "approved") {
            onRequestApproved?.();
          }
        }}
      />

      {/* Bulk Approve / Reject Confirmation */}
      <AlertDialog
        open={bulkAction !== null}
        onOpenChange={(open) => !open && !bulkProcessing && setBulkAction(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {bulkAction === "approved" ? "Approve" : "Reject"} {selectedIds.length} Change
              Request{selectedIds.length === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {bulkAction === "approved"
                ? `This will approve all ${selectedIds.length} selected pending change request${selectedIds.length === 1 ? "" : "s"}, apply their requested times to attendance logs, and reset those logs to pending for payroll verification.`
                : `This will reject all ${selectedIds.length} selected pending change request${selectedIds.length === 1 ? "" : "s"}.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkProcessing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleBulkConfirm();
              }}
              disabled={bulkProcessing}
              className={
                bulkAction === "approved"
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-destructive hover:bg-destructive/90 text-white"
              }
            >
              {bulkProcessing && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
              {bulkProcessing
                ? "Processing..."
                : bulkAction === "approved"
                  ? "Approve All Selected"
                  : "Reject All Selected"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
