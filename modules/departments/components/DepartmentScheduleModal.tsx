"use client";

import React, { useEffect, useState } from "react";
import { Clock, Loader2, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

import type { Department, DepartmentSchedule } from "../types";
import * as departmentApi from "../providers/departmentApi";

interface DepartmentScheduleModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  department: Department | null;
  schedule: DepartmentSchedule | null;
  onSaved: (saved: DepartmentSchedule) => void;
  onDeleted: (departmentId: number) => void;
}

function toHHMM(raw?: string | null): string {
  if (!raw) return "";
  const s = String(raw).trim();
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return "";
  return `${m[1].padStart(2, "0")}:${m[2].padStart(2, "0")}`;
}

function toSqlTime(hhmm: string): string | null {
  const s = hhmm.trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  return `${m[1].padStart(2, "0")}:${m[2].padStart(2, "0")}:${(m[3] || "00").padStart(2, "0")}`;
}

export function formatScheduleTime12h(raw?: string | null): string {
  const hhmm = toHHMM(raw);
  if (!hhmm) return "—";
  const [hStr, mStr] = hhmm.split(":");
  const h24 = Number(hStr);
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mStr} ${period}`;
}

export default function DepartmentScheduleModal({
  open,
  onOpenChange,
  department,
  schedule,
  onSaved,
  onDeleted,
}: DepartmentScheduleModalProps) {
  const [workingDays, setWorkingDays] = useState("6");
  const [workdaysNote, setWorkdaysNote] = useState("Mon - Sat");
  const [workStart, setWorkStart] = useState("08:00");
  const [workEnd, setWorkEnd] = useState("17:00");
  const [lunchStart, setLunchStart] = useState("12:00");
  const [lunchEnd, setLunchEnd] = useState("13:00");
  const [breakStart, setBreakStart] = useState("15:00");
  const [breakEnd, setBreakEnd] = useState("15:15");

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (schedule) {
      setWorkingDays(String(schedule.working_days ?? 6));
      setWorkdaysNote(schedule.workdays_note ?? "");
      setWorkStart(toHHMM(schedule.work_start) || "08:00");
      setWorkEnd(toHHMM(schedule.work_end) || "17:00");
      setLunchStart(toHHMM(schedule.lunch_start));
      setLunchEnd(toHHMM(schedule.lunch_end));
      setBreakStart(toHHMM(schedule.break_start));
      setBreakEnd(toHHMM(schedule.break_end));
    } else {
      setWorkingDays("6");
      setWorkdaysNote("Mon - Sat");
      setWorkStart("08:00");
      setWorkEnd("17:00");
      setLunchStart("12:00");
      setLunchEnd("13:00");
      setBreakStart("15:00");
      setBreakEnd("15:15");
    }
  }, [open, schedule]);

  const applyPreset = (preset: "8to5-6" | "8to5-5" | "9to6-5") => {
    if (preset === "8to5-6") {
      setWorkingDays("6");
      setWorkdaysNote("Mon - Sat");
      setWorkStart("08:00");
      setWorkEnd("17:00");
      setLunchStart("12:00");
      setLunchEnd("13:00");
      setBreakStart("15:00");
      setBreakEnd("15:15");
    } else if (preset === "8to5-5") {
      setWorkingDays("5");
      setWorkdaysNote("Mon - Fri");
      setWorkStart("08:00");
      setWorkEnd("17:00");
      setLunchStart("12:00");
      setLunchEnd("13:00");
      setBreakStart("15:00");
      setBreakEnd("15:15");
    } else {
      setWorkingDays("5");
      setWorkdaysNote("Mon - Fri");
      setWorkStart("09:00");
      setWorkEnd("18:00");
      setLunchStart("12:00");
      setLunchEnd("13:00");
      setBreakStart("15:30");
      setBreakEnd("15:45");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!department?.department_id) return;

    const daysNum = Number(workingDays);
    if (!Number.isFinite(daysNum) || daysNum < 1 || daysNum > 7) {
      toast.error("Working days per week must be between 1 and 7.");
      return;
    }

    const startSql = toSqlTime(workStart);
    const endSql = toSqlTime(workEnd);
    if (!startSql || !endSql) {
      toast.error("Please enter both Work Start and Work End times.");
      return;
    }

    setSaving(true);
    try {
      const payload: DepartmentSchedule = {
        schedule_id: schedule?.schedule_id,
        department_id: department.department_id,
        working_days: Math.trunc(daysNum),
        work_start: startSql,
        work_end: endSql,
        lunch_start: toSqlTime(lunchStart),
        lunch_end: toSqlTime(lunchEnd),
        break_start: toSqlTime(breakStart),
        break_end: toSqlTime(breakEnd),
        workdays_note: workdaysNote.trim() || null,
      };
      const saved = await departmentApi.saveDepartmentSchedule(payload);
      toast.success(
        schedule?.schedule_id
          ? `Updated schedule for ${department.department_name}.`
          : `Created schedule for ${department.department_name}.`
      );
      onSaved(saved ?? payload);
      onOpenChange(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save department schedule");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!schedule?.schedule_id || !department?.department_id) return;
    setDeleting(true);
    try {
      await departmentApi.deleteDepartmentSchedule(schedule.schedule_id);
      toast.success(`Removed schedule for ${department.department_name}.`);
      onDeleted(department.department_id);
      setDeleteOpen(false);
      onOpenChange(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to delete department schedule");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !saving && !deleting && onOpenChange(next)}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-primary" />
                Manage Department Schedule
              </DialogTitle>
              <DialogDescription>
                Configure official shift hours, lunch, and break times for{" "}
                <span className="font-semibold text-foreground">
                  {department?.department_name || "this department"}
                </span>
                .
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              {/* Quick Presets */}
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">Quick Presets</span>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => applyPreset("8to5-6")}
                  >
                    8AM – 5PM (Mon–Sat)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => applyPreset("8to5-5")}
                  >
                    8AM – 5PM (Mon–Fri)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => applyPreset("9to6-5")}
                  >
                    9AM – 6PM (Mon–Fri)
                  </Button>
                </div>
              </div>

              <Separator />

              {/* Working Days & Note */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="sched-working-days">Working Days / Week</Label>
                  <Input
                    id="sched-working-days"
                    type="number"
                    min={1}
                    max={7}
                    required
                    value={workingDays}
                    onChange={(e) => setWorkingDays(e.target.value)}
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sched-workdays-note">Workdays Note</Label>
                  <Input
                    id="sched-workdays-note"
                    type="text"
                    placeholder="e.g. Mon - Sat"
                    value={workdaysNote}
                    onChange={(e) => setWorkdaysNote(e.target.value)}
                  />
                </div>
              </div>

              {/* Work Hours */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="sched-work-start">Work Start *</Label>
                  <Input
                    id="sched-work-start"
                    type="time"
                    required
                    value={workStart}
                    onChange={(e) => setWorkStart(e.target.value)}
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sched-work-end">Work End *</Label>
                  <Input
                    id="sched-work-end"
                    type="time"
                    required
                    value={workEnd}
                    onChange={(e) => setWorkEnd(e.target.value)}
                    className="font-mono"
                  />
                </div>
              </div>

              {/* Lunch Hours */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="sched-lunch-start">Lunch Start</Label>
                  <div className="flex items-center gap-1">
                    <Input
                      id="sched-lunch-start"
                      type="time"
                      value={lunchStart}
                      onChange={(e) => setLunchStart(e.target.value)}
                      className="font-mono flex-1"
                    />
                    {lunchStart && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => setLunchStart("")}
                        title="Clear Lunch Start"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sched-lunch-end">Lunch End</Label>
                  <div className="flex items-center gap-1">
                    <Input
                      id="sched-lunch-end"
                      type="time"
                      value={lunchEnd}
                      onChange={(e) => setLunchEnd(e.target.value)}
                      className="font-mono flex-1"
                    />
                    {lunchEnd && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => setLunchEnd("")}
                        title="Clear Lunch End"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              {/* Break Hours */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="sched-break-start">Break Start</Label>
                  <div className="flex items-center gap-1">
                    <Input
                      id="sched-break-start"
                      type="time"
                      value={breakStart}
                      onChange={(e) => setBreakStart(e.target.value)}
                      className="font-mono flex-1"
                    />
                    {breakStart && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => setBreakStart("")}
                        title="Clear Break Start"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sched-break-end">Break End</Label>
                  <div className="flex items-center gap-1">
                    <Input
                      id="sched-break-end"
                      type="time"
                      value={breakEnd}
                      onChange={(e) => setBreakEnd(e.target.value)}
                      className="font-mono flex-1"
                    />
                    {breakEnd && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => setBreakEnd("")}
                        title="Clear Break End"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter className="flex-col-reverse sm:flex-row sm:justify-between gap-2">
              <div>
                {schedule?.schedule_id && (
                  <Button
                    type="button"
                    variant="outline"
                    className="text-destructive border-destructive/30 hover:bg-destructive/10"
                    onClick={() => setDeleteOpen(true)}
                    disabled={saving || deleting}
                  >
                    <Trash2 className="h-4 w-4 mr-1.5" />
                    Remove Schedule
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2 justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={saving || deleting}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={saving || deleting}>
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4 mr-1.5" />
                      {schedule?.schedule_id ? "Update Schedule" : "Save Schedule"}
                    </>
                  )}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={(next) => !deleting && setDeleteOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Department Schedule?</AlertDialogTitle>
            <AlertDialogDescription>
              This will delete the configured shift schedule for{" "}
              <span className="font-semibold">{department?.department_name}</span>. You can
              re-create it at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleDelete();
              }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  Removing...
                </>
              ) : (
                "Remove Schedule"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
