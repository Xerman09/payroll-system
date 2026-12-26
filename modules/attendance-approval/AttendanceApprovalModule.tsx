"use client";
import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { format, isValid, parseISO } from "date-fns";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Separator } from "@/components/ui/separator";
import { ClipboardCheck, FileEdit, CalendarClock, CalendarRange, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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

import type { AttendanceLog } from "./types";
import * as attendanceApi from "./providers/attendanceApi";
import PendingLogsTable from "./components/PendingLogsTable";
import ApprovalModal from "./components/ApprovalModal";

const AttendanceChangeRequests = dynamic(
  () => import("./components/AttendanceChangeRequests").then((m) => m.AttendanceChangeRequests),
  { ssr: false, loading: () => <div className="py-12 text-center text-sm text-muted-foreground">Loading change requests...</div> }
);
const EditAttendanceDaily = dynamic(
  () => import("./components/EditAttendanceDaily").then((m) => m.EditAttendanceDaily),
  { ssr: false, loading: () => <div className="py-12 text-center text-sm text-muted-foreground">Loading daily attendance editor...</div> }
);
const AttendanceCutoffApproval = dynamic(
  () => import("./components/AttendanceCutoffApproval").then((m) => m.AttendanceCutoffApproval),
  { ssr: false, loading: () => <div className="py-12 text-center text-sm text-muted-foreground">Loading cutoff approval...</div> }
);

function formatDisplayDate(dateStr?: string | null): string {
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

export function AttendanceApprovalModule() {
  const [logs, setLogs] = useState<AttendanceLog[]>([]);
  const [showApproved, setShowApproved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [pendingChangeRequestCount, setPendingChangeRequestCount] = useState<number>(0);

  const [selectedLog, setSelectedLog] = useState<AttendanceLog | null>(null);
  const [approvalModalOpen, setApprovalModalOpen] = useState(false);

  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [logToReject, setLogToReject] = useState<AttendanceLog | null>(null);
  const [rejecting, setRejecting] = useState(false);

  useEffect(() => {
    let cancel = false;
    setLoading(true);

    attendanceApi.fetchPendingLogs(showApproved)
      .then((data) => {
        if (cancel) return;
        setLogs(data);
      })
      .catch(() => {
        if (!cancel) toast.error("Failed to load attendance logs");
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });

    return () => { cancel = true; };
  }, [refreshKey, showApproved]);

  // Pre-fetch pending change request count for tab badge
  useEffect(() => {
    let cancel = false;
    attendanceApi
      .fetchChangeRequests("pending", 1)
      .then((res) => {
        if (!cancel) setPendingChangeRequestCount(res.pendingCount);
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      cancel = true;
    };
  }, []);

  const handleApproveClick = (log: AttendanceLog) => {
    setSelectedLog(log);
    setApprovalModalOpen(true);
  };

  const handleRejectClick = (log: AttendanceLog) => {
    setLogToReject(log);
    setRejectDialogOpen(true);
  };

  const confirmReject = async () => {
    if (!logToReject) return;
    setRejecting(true);
    try {
      await attendanceApi.submitApproval(logToReject.log_id, {
        employee_id: logToReject.user_id,
        date_schedule: logToReject.log_date,
        approved_by: 1, // fallback
        work_minutes: 0,
        late_minutes: 0,
        undertime_minutes: 0,
        overtime_minutes: 0,
        remarks: "Rejected by HR",
        status: "rejected"
      });
      toast.success("Attendance log rejected");
      setRefreshKey(k => k + 1);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to reject log";
      toast.error(msg);
    } finally {
      setRejecting(false);
      setRejectDialogOpen(false);
      setLogToReject(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="flex-1 space-y-6 max-w-7xl mx-auto w-full pt-6">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <ClipboardCheck className="h-7 w-7 text-primary" />
              Attendance Approval
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Review and approve pending daily attendance logs and attendance change requests across all departments.
            </p>
          </div>
        </div>
        
        <Separator className="bg-gray-200 dark:bg-gray-800" />

        <Tabs defaultValue="pending-logs" className="w-full space-y-4">
          <TabsList className="grid w-full max-w-3xl grid-cols-2 sm:grid-cols-4 h-auto sm:h-10 gap-1">
            <TabsTrigger value="pending-logs" className="gap-2">
              <ClipboardCheck className="h-4 w-4" />
              Pending Logs
              {logs.length > 0 && (
                <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-[11px]">
                  {logs.length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="cutoff-approval" className="gap-2">
              <CalendarRange className="h-4 w-4" />
              Cutoff Approval
            </TabsTrigger>
            <TabsTrigger value="change-requests" className="gap-2">
              <FileEdit className="h-4 w-4" />
              Change Requests
              {pendingChangeRequestCount > 0 && (
                <Badge className="ml-1 px-1.5 py-0 text-[11px] bg-amber-500/15 text-amber-600 border-amber-500/30">
                  {pendingChangeRequestCount}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="edit-daily" className="gap-2">
              <CalendarClock className="h-4 w-4" />
              Edit Daily
            </TabsTrigger>
          </TabsList>

          <TabsContent value="pending-logs" className="outline-none">
            <Card className="border-gray-200 dark:border-gray-800 shadow-sm bg-white/50 dark:bg-gray-900/50 backdrop-blur-xl">
              <CardHeader className="pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-lg font-medium">
                      {showApproved ? "Pending & Approved Logs" : "Pending Logs"}
                    </CardTitle>
                    <CardDescription>
                      {showApproved
                        ? "Showing both pending and already-approved logs. Click Edit on any approved log to correct its computation."
                        : "Daily employee attendance logs awaiting verification and approval."}
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant={showApproved ? "default" : "outline"}
                    size="sm"
                    className={
                      showApproved
                        ? "gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                        : "gap-1.5"
                    }
                    onClick={() => setShowApproved((v) => !v)}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {showApproved ? "Showing Approved" : "Show Approved"}
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <PendingLogsTable
                  loading={loading}
                  logs={logs}
                  onApproveClick={handleApproveClick}
                  onRejectClick={handleRejectClick}
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="cutoff-approval" className="outline-none">
            <Card className="border-gray-200 dark:border-gray-800 shadow-sm bg-white/50 dark:bg-gray-900/50 backdrop-blur-xl">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg font-medium">
                  Cutoff Attendance Approval
                </CardTitle>
                <CardDescription>
                  Review and approve employee attendance per cutoff period across all departments, with day-by-day approval cards and cutoff summary table.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <AttendanceCutoffApproval
                  onApprovedAny={() => setRefreshKey((k) => k + 1)}
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="change-requests" className="outline-none">
            <Card className="border-gray-200 dark:border-gray-800 shadow-sm bg-white/50 dark:bg-gray-900/50 backdrop-blur-xl">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg font-medium">
                  Attendance Change Requests
                </CardTitle>
                <CardDescription>
                  Admin view: review, approve, or reject employee attendance modification requests across all departments. Approving updates the attendance log and resets it to pending for payroll verification.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <AttendanceChangeRequests
                  onPendingCountChange={setPendingChangeRequestCount}
                  onRequestApproved={() => setRefreshKey((k) => k + 1)}
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="edit-daily" className="outline-none">
            <Card className="border-gray-200 dark:border-gray-800 shadow-sm bg-white/50 dark:bg-gray-900/50 backdrop-blur-xl">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg font-medium">
                  Manage Approved Attendance (Daily)
                </CardTitle>
                <CardDescription>
                  Create or edit approved attendance minutes (work, late, undertime, overtime), remarks, and status per day across all departments.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <EditAttendanceDaily />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      <ApprovalModal
        open={approvalModalOpen}
        onOpenChange={setApprovalModalOpen}
        log={selectedLog}
        onSaved={() => setRefreshKey(k => k + 1)}
      />

      <AlertDialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reject Attendance Log</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to reject the attendance log for {logToReject?.user?.user_fname} {logToReject?.user?.user_lname} on {formatDisplayDate(logToReject?.log_date)}?
              This action will mark the log as rejected and no hours will be credited.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                confirmReject();
              }}
              disabled={rejecting}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {rejecting ? "Rejecting..." : "Reject Log"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
