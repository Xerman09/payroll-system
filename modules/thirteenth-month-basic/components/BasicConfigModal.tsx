// modules/thirteenth-month-basic/components/BasicConfigModal.tsx
"use client";

import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { CalendarDays, Check, Scale, SlidersHorizontal } from "lucide-react";
import type { BasicThirteenthMonthHeader } from "../types";
import { safeFormatDate } from "../providers/thirteenthMonthBasicService";
import { toast } from "sonner";

interface BasicConfigModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentHeader: BasicThirteenthMonthHeader;
  departments: { id: number | string; name: string }[];
  onSave: (updated: BasicThirteenthMonthHeader) => void;
}

export function BasicConfigModal({
  open,
  onOpenChange,
  currentHeader,
  departments,
  onSave,
}: BasicConfigModalProps) {
  const [title, setTitle] = useState(currentHeader.title);
  const [year, setYear] = useState(currentHeader.year);
  const [startDate, setStartDate] = useState(currentHeader.start_date);
  const [endDate, setEndDate] = useState(currentHeader.end_date);
  const [divisor, setDivisor] = useState(currentHeader.divisor || 12);
  const [deductLateUt, setDeductLateUt] = useState(currentHeader.deduct_late_undertime !== false);
  const [includeLeave, setIncludeLeave] = useState(Boolean(currentHeader.include_paid_leave));
  const [deptFilter, setDeptFilter] = useState(currentHeader.department_filter);
  const [notes, setNotes] = useState(currentHeader.notes || "");

  useEffect(() => {
    if (open) {
      setTitle(currentHeader.title);
      setYear(currentHeader.year);
      setStartDate(currentHeader.start_date);
      setEndDate(currentHeader.end_date);
      setDivisor(currentHeader.divisor || 12);
      setDeductLateUt(currentHeader.deduct_late_undertime !== false);
      setIncludeLeave(Boolean(currentHeader.include_paid_leave));
      setDeptFilter(currentHeader.department_filter);
      setNotes(currentHeader.notes || "");
    }
  }, [open, currentHeader]);

  const handleApplyPreset = (preset: "FULL_YEAR" | "JAN_NOV" | "DEC_NOV") => {
    if (preset === "FULL_YEAR") {
      setStartDate(`${year}-01-01`);
      setEndDate(`${year}-12-31`);
    } else if (preset === "JAN_NOV") {
      setStartDate(`${year}-01-01`);
      setEndDate(`${year}-11-30`);
    } else if (preset === "DEC_NOV") {
      setStartDate(`${year - 1}-12-01`);
      setEndDate(`${year}-11-30`);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !endDate) {
      toast.error("Please select both start and end dates.");
      return;
    }
    if (startDate > endDate) {
      toast.error("Start date cannot be later than end date.");
      return;
    }
    if (!divisor || divisor <= 0) {
      toast.error("Divisor must be greater than 0 (standard is 12).");
      return;
    }

    onSave({
      ...currentHeader,
      title: title.trim() || `${year} 13th Month Pay (Basic Salary)`,
      year: Number(year),
      start_date: startDate,
      end_date: endDate,
      divisor: Number(divisor),
      deduct_late_undertime: deductLateUt,
      include_paid_leave: includeLeave,
      department_filter: deptFilter,
      notes: notes.trim(),
      updated_at: new Date().toISOString(),
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl rounded-2xl border-border/80 bg-background shadow-2xl p-6">
        <DialogHeader className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="border-indigo-500/30 text-indigo-600 dark:text-indigo-400 text-[11px] font-semibold uppercase px-2.5 py-0.5 rounded-full bg-indigo-500/10"
            >
              <Scale className="w-3.5 h-3.5 mr-1 inline" />
              DOLE PD 851 Configuration
            </Badge>
          </div>
          <DialogTitle className="text-xl font-bold">
            Configure Basic Salary 13th Month Batch
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Adjust the coverage period, statutory divisor, and basic pay inclusion rules.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold">Batch Title</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. 2026 13th Month Pay (Basic Salary)"
                className="rounded-xl h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Year</Label>
              <Input
                type="number"
                min={2020}
                max={2035}
                value={year}
                onChange={(e) => setYear(Number(e.target.value) || new Date().getFullYear())}
                className="rounded-xl h-9 text-xs font-mono"
              />
            </div>
          </div>

          {/* Date Range + Quick Presets */}
          <div className="p-3.5 rounded-xl bg-muted/40 border border-border/60 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-xs font-semibold flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-primary" />
                Coverage Period
              </Label>
              <div className="flex flex-wrap gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleApplyPreset("FULL_YEAR")}
                  className="h-6 px-2 text-[10px] rounded-lg cursor-pointer"
                >
                  Jan – Dec ({year})
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleApplyPreset("DEC_NOV")}
                  className="h-6 px-2 text-[10px] rounded-lg cursor-pointer"
                >
                  Dec {year - 1} – Nov {year}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleApplyPreset("JAN_NOV")}
                  className="h-6 px-2 text-[10px] rounded-lg cursor-pointer"
                >
                  Jan – Nov ({year})
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Start Date</Label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="rounded-xl h-9 text-xs font-mono bg-background"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">End Date</Label>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="rounded-xl h-9 text-xs font-mono bg-background"
                  required
                />
              </div>
            </div>

            <div className="text-[11px] text-muted-foreground">
              Selected range:{" "}
              <b className="text-foreground">
                {safeFormatDate(startDate)} – {safeFormatDate(endDate)}
              </b>
            </div>
          </div>

          {/* Formula Rules */}
          <div className="p-3.5 rounded-xl bg-muted/40 border border-border/60 space-y-3">
            <Label className="text-xs font-semibold flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
              Computation Rules
            </Label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Divisor (Default: 12)</Label>
                <Input
                  type="number"
                  min={1}
                  max={24}
                  step={1}
                  value={divisor}
                  onChange={(e) => setDivisor(Number(e.target.value) || 12)}
                  className="rounded-xl h-9 text-xs font-mono bg-background"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Department Scope</Label>
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="w-full h-9 rounded-xl border border-input bg-background px-3 text-xs"
                >
                  <option value="ALL">All Departments</option>
                  {departments.map((d) => (
                    <option key={String(d.id)} value={String(d.id)}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={deductLateUt}
                  onChange={(e) => setDeductLateUt(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-primary cursor-pointer"
                />
                <span>
                  <b className="text-foreground">Deduct Late &amp; Undertime from Basic Pay</b>
                  <span className="block text-[11px] text-muted-foreground">
                    Standard DOLE rule: subtracts `late_deduction` and `undertime_deduction` from cutoff `basic_pay`.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeLeave}
                  onChange={(e) => setIncludeLeave(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-primary cursor-pointer"
                />
                <span>
                  <b className="text-foreground">Include Paid Leave Amount</b>
                  <span className="block text-[11px] text-muted-foreground">
                    Adds `leave_amount` from posted cutoffs into total basic salary earned.
                  </span>
                </span>
              </label>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Notes (Optional)</Label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any batch remarks..."
              className="rounded-xl h-9 text-xs"
            />
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="rounded-xl text-xs h-9 cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="rounded-xl text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 h-9 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              Apply &amp; Recalculate
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
