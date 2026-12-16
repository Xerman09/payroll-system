"use client";

import React, { useEffect, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  FileText,
  ArrowRight,
  Download,
  Check,
  X,
  Loader2,
  Building2,
  Eye,
  Paperclip,
} from "lucide-react";
import { toast } from "sonner";
import type {
  AttendanceChangeRequestWithUser,
  AttendanceChangeRequestFile,
} from "../types";
import { reviewChangeRequest } from "../providers/attendanceApi";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  request: AttendanceChangeRequestWithUser | null;
  onSuccess: (status: "approved" | "rejected") => void;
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

function formatTime(timeString?: string | null): string {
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
    return `${h12.toString().padStart(2, "0")}:${minutes} ${ampm}`;
  }

  return "--:--";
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
      <span className="text-sm font-semibold text-muted-foreground w-1/3">
        {label}
      </span>
      <div className="flex items-center gap-3 flex-1 justify-end">
        <span className="text-sm font-medium line-through text-muted-foreground/70">
          {formatTime(oldTime)}
        </span>
        <ArrowRight className="h-4 w-4 text-primary/50" />
        <span className="text-sm font-bold text-primary">
          {formatTime(newTime)}
        </span>
      </div>
    </div>
  );
}

function isImageFile(filename: string): boolean {
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(filename);
}

function isPdfFile(filename: string): boolean {
  return /\.pdf$/i.test(filename);
}

export function ChangeRequestReviewDialog({
  open,
  onOpenChange,
  request,
  onSuccess,
}: Props) {
  const [remarks, setRemarks] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<{
    id: string;
    url: string;
    filename: string;
  } | null>(null);

  useEffect(() => {
    setRemarks(request?.remarks ?? "");
    setPreviewAttachment(null);
  }, [request]);

  if (!request) return null;

  const isPending = request.status === "pending";

  const handleAction = async (status: "approved" | "rejected") => {
    try {
      setIsProcessing(true);
      await reviewChangeRequest(request.id, status, remarks);
      toast.success(
        status === "approved"
          ? "Change request approved and attendance log updated."
          : "Change request rejected."
      );
      onSuccess(status);
      onOpenChange(false);
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error";
      toast.error(errorMessage || `Failed to ${status} request`);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] sm:max-w-2xl p-0 overflow-hidden border shadow-2xl">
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
                    {request.user_fname} {request.user_lname}
                  </span>{" "}
                  for{" "}
                  <span className="font-semibold text-foreground">
                    {formatSafeDate(request.log_date, "MMMM dd, yyyy")}
                  </span>
                </p>
                {request.department_name && (
                  <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                    <Building2 className="h-3.5 w-3.5" />
                    {request.department_name}
                  </p>
                )}
              </div>
            </div>

            <div className="mr-6">
              {request.status === "approved" ? (
                <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20">
                  Approved
                </Badge>
              ) : request.status === "rejected" ? (
                <Badge className="bg-destructive/10 text-destructive border-destructive/20">
                  Rejected
                </Badge>
              ) : (
                <Badge className="bg-amber-500/10 text-amber-600 border-amber-500/20">
                  Pending
                </Badge>
              )}
            </div>
          </div>
        </DialogHeader>

        <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
          {/* Reason Section */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Reason
            </h3>
            <div className="p-4 bg-muted/30 rounded-xl border border-border/50 text-sm whitespace-pre-wrap">
              {request.reason || "No reason provided."}
            </div>
          </div>

          {/* Time Changes */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Requested Time Changes
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <TimeComparison
                label="Time In"
                oldTime={request.old_time_in}
                newTime={request.time_in}
              />
              <TimeComparison
                label="Lunch Start"
                oldTime={request.old_lunch_start}
                newTime={request.lunch_start}
              />
              <TimeComparison
                label="Lunch End"
                oldTime={request.old_lunch_end}
                newTime={request.lunch_end}
              />
              <TimeComparison
                label="Break Start"
                oldTime={request.old_break_start}
                newTime={request.break_start}
              />
              <TimeComparison
                label="Break End"
                oldTime={request.old_break_end}
                newTime={request.break_end}
              />
              <TimeComparison
                label="Time Out"
                oldTime={request.old_time_out}
                newTime={request.time_out}
              />
            </div>
          </div>

          {/* Proofs Section */}
          {request.attendance_change_request_files &&
            request.attendance_change_request_files.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  Attached Proofs
                </h3>
                <div className="flex flex-wrap gap-3">
                  {request.attendance_change_request_files.map(
                    (file: AttendanceChangeRequestFile) => {
                      const fileData =
                        typeof file.directus_files_id === "object" &&
                        file.directus_files_id !== null
                          ? file.directus_files_id
                          : {
                              id: String(file.directus_files_id),
                              filename_download: "Attachment",
                            };

                      const fileUrl = `/api/assets/${encodeURIComponent(fileData.id)}`;

                      return (
                        <button
                          key={file.id}
                          type="button"
                          onClick={() =>
                            setPreviewAttachment({
                              id: fileData.id,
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
                    }
                  )}
                </div>
              </div>
            )}

          {/* Remarks Input (only shown if the Directus collection includes the remarks field) */}
          {"remarks" in request && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                Admin Remarks (Optional)
              </h3>
              <Textarea
                placeholder="Add notes for the employee..."
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                disabled={!isPending || isProcessing}
                className="resize-none rounded-xl"
                rows={3}
              />
            </div>
          )}
        </div>

        {/* Action Footer */}
        <div className="p-6 pt-3 border-t flex items-center justify-end gap-3">
          {isPending ? (
            <>
              <Button
                variant="outline"
                onClick={() => handleAction("rejected")}
                disabled={isProcessing}
                className="rounded-xl border-destructive/30 text-destructive hover:bg-destructive/10"
              >
                {isProcessing ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <X className="h-4 w-4 mr-2" />
                )}
                Reject
              </Button>
              <Button
                onClick={() => handleAction("approved")}
                disabled={isProcessing}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {isProcessing ? (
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
              onClick={() => onOpenChange(false)}
              className="rounded-xl"
            >
              Close
            </Button>
          )}
        </div>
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
              <a
                href={previewAttachment.url}
                download={previewAttachment.filename}
              >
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
            ) : isPdfFile(previewAttachment.filename) ? (
              <iframe
                src={previewAttachment.url}
                title={previewAttachment.filename}
                className="w-full h-[72vh] rounded-lg border bg-white"
              />
            ) : (
              /* Fallback: attempt image preview first via object/iframe or download */
              <iframe
                src={previewAttachment.url}
                title={previewAttachment.filename}
                className="w-full h-[72vh] rounded-lg border bg-white"
              />
            ))}
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}
