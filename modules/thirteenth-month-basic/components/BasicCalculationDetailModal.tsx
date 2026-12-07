// modules/thirteenth-month-basic/components/BasicCalculationDetailModal.tsx
"use client";

import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Calculator,
  Calendar,
  User,
  Clock,
  Check,
  ShieldCheck,
  RotateCcw,
  Edit3,
  SlidersHorizontal,
} from "lucide-react";
import type { BasicThirteenthMonthLine, BasicManualAdjustment } from "../types";
import { safeFormatDate } from "../providers/thirteenthMonthBasicService";
import { toast } from "sonner";

interface BasicCalculationDetailModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  line: BasicThirteenthMonthLine | null;
  onSaveAdjustment: (userId: number, data: BasicManualAdjustment) => void;
}

export function BasicCalculationDetailModal({
  open,
  onOpenChange,
  line,
  onSaveAdjustment,
}: BasicCalculationDetailModalProps) {
  const [adjustmentAmount, setAdjustmentAmount] = useState(0);
  const [advanceDeduction, setAdvanceDeduction] = useState(0);
  const [onHold, setOnHold] = useState(false);
  const [remarks, setRemarks] = useState("");
  const [breakdownView, setBreakdownView] = useState<"MONTHLY" | "CUTOFF">("MONTHLY");
  const [monthlyBasic, setMonthlyBasic] = useState<Record<string, number>>({});

  useEffect(() => {
    if (open && line) {
      setAdjustmentAmount(line.adjustment_amount || 0);
      setAdvanceDeduction(line.advance_deduction || 0);
      setOnHold(Boolean(line.on_hold));
      setRemarks(line.remarks || "");
      setBreakdownView("MONTHLY");

      const map: Record<string, number> = {};
      line.monthly_breakdown.forEach((m) => {
        map[m.month_key] = m.basic_earned;
      });
      setMonthlyBasic(map);
    }
  }, [open, line]);

  if (!line) return null;

  const divisor = Math.max(1, line.divisor || 12);

  // Sum of editable monthly basic earned
  const sumMonthlyBasic =
    Math.round(
      line.monthly_breakdown.reduce((sum, m) => {
        const val = monthlyBasic[m.month_key] !== undefined ? monthlyBasic[m.month_key] : m.basic_earned;
        return sum + val;
      }, 0) * 100
    ) / 100;

  // Dynamic preview calculation
  const effectiveTotalBasic = Math.max(
    0,
    Math.round((sumMonthlyBasic + Number(adjustmentAmount)) * 100) / 100
  );
  const previewGross = Math.round((effectiveTotalBasic / divisor) * 100) / 100;
  const taxable = Math.max(0, Math.round((previewGross - 90000) * 100) / 100);
  const previewTax = taxable > 0 ? Math.round(taxable * 0.15 * 100) / 100 : 0;
  const previewNet = Math.max(
    0,
    Math.round((previewGross - Number(advanceDeduction) - previewTax) * 100) / 100
  );

  const hasModifications =
    line.monthly_breakdown.some(
      (m) =>
        monthlyBasic[m.month_key] !== undefined &&
        Math.abs(monthlyBasic[m.month_key] - (m.baseline_basic ?? m.actual_basic_earned)) > 0.009
    ) ||
    adjustmentAmount !== (line.adjustment_amount || 0) ||
    advanceDeduction !== (line.advance_deduction || 0) ||
    onHold !== Boolean(line.on_hold);

  const handleSave = () => {
    onSaveAdjustment(line.user_id, {
      adjustment_amount: Number(adjustmentAmount),
      advance_deduction: Number(advanceDeduction),
      on_hold: onHold,
      remarks: remarks.trim(),
      monthly_basic: monthlyBasic,
    });
    toast.success(`Saved basic salary overrides & adjustments for ${line.employee_name}`);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full sm:max-w-4xl lg:max-w-5xl max-h-[92vh] flex flex-col p-0 overflow-hidden rounded-2xl border border-border/80 bg-background shadow-2xl">
        {/* MODAL HEADER */}
        <div className="px-6 py-5 border-b border-border/60 bg-muted/20 relative pr-14">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-[240px]">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge
                  variant="outline"
                  className="border-indigo-500/30 text-indigo-600 dark:text-indigo-400 text-[11px] font-semibold uppercase px-2.5 py-0.5 rounded-full bg-indigo-500/10 flex items-center gap-1.5"
                >
                  <User className="w-3.5 h-3.5" />
                  Basic Salary Calculation Sheet
                </Badge>
                <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border/50">
                  ID: #{line.user_id}
                </span>
                {line.on_hold && (
                  <Badge variant="destructive" className="text-[11px] px-2 py-0.5 font-medium">
                    On Hold
                  </Badge>
                )}
              </div>

              <DialogTitle className="text-2xl font-bold tracking-tight text-foreground">
                {line.employee_name}
              </DialogTitle>

              <DialogDescription className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                <span className="flex items-center gap-1">
                  <span className="text-muted-foreground">Dept:</span>
                  <b className="text-foreground font-medium">{line.department_name}</b>
                </span>
                <span className="inline-block w-1 h-1 rounded-full bg-muted-foreground/40" />
                <span className="flex items-center gap-1">
                  <span className="text-muted-foreground">Position:</span>
                  <b className="text-foreground font-medium">{line.position}</b>
                </span>
                {line.hire_date && (
                  <>
                    <span className="inline-block w-1 h-1 rounded-full bg-muted-foreground/40" />
                    <span className="flex items-center gap-1">
                      <span className="text-muted-foreground">Hired:</span>
                      <b className="text-foreground font-medium">{safeFormatDate(line.hire_date)}</b>
                    </span>
                  </>
                )}
              </DialogDescription>
            </div>

            {/* Financial Highlight Card */}
            <div className="flex items-center gap-4 bg-card border border-border/80 rounded-xl px-5 py-3 shadow-xs">
              <div className="text-right">
                <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                  Estimated Net 13th Month Pay
                </div>
                <div className="text-2xl font-mono font-black text-primary">
                  ₱{previewNet.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div className="text-[11px] text-muted-foreground font-mono flex items-center justify-end gap-1.5">
                  <span>
                    Gross: ₱{previewGross.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  {Number(advanceDeduction) > 0 && (
                    <span className="text-rose-600 dark:text-rose-400 font-medium">
                      (-₱{Number(advanceDeduction).toLocaleString()})
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* SCROLLABLE MODAL BODY */}
        <div className="p-6 space-y-6 overflow-y-auto flex-1 text-sm">
          {/* Step-by-Step Mathematical Formula Visual Card */}
          <div className="p-4 sm:p-5 rounded-2xl bg-muted/40 border border-border/60 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-muted-foreground uppercase tracking-wider">
              <span className="flex items-center gap-1.5">
                <Calculator className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                DOLE PD 851 Computation Breakdown
              </span>
              <span className="text-[11px] font-normal text-muted-foreground normal-case">
                Total Basic Salary Earned within Period ÷ {divisor}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
              {/* Step 1: Total Basic Earned */}
              <div className="p-3.5 rounded-xl bg-background border border-border/70 space-y-1.5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground font-medium">1. Total Basic Earned</span>
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-mono">
                    Base Sum
                  </Badge>
                </div>
                <div className="text-lg font-mono font-bold text-indigo-600 dark:text-indigo-400">
                  ₱{effectiveTotalBasic.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div className="text-[11px] text-muted-foreground font-mono">
                  ₱{sumMonthlyBasic.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  {adjustmentAmount !== 0
                    ? ` ${adjustmentAmount > 0 ? "+" : "-"} ₱${Math.abs(adjustmentAmount).toLocaleString()} adj`
                    : ""}
                </div>
              </div>

              {/* Step 2: Statutory Divisor */}
              <div className="p-3.5 rounded-xl bg-background border border-border/70 space-y-1.5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground font-medium">2. Statutory Divisor</span>
                  <Badge
                    variant="secondary"
                    className="text-[10px] px-1.5 py-0 font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-500/10"
                  >
                    PD 851
                  </Badge>
                </div>
                <div className="text-lg font-mono font-bold text-foreground">
                  ÷ {divisor}
                  <span className="text-xs text-muted-foreground font-normal"> months</span>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Monthly Rate: ₱{line.monthly_salary.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
              </div>

              {/* Step 3: 13th Month Pay */}
              <div className="p-3.5 rounded-xl bg-background border border-border/70 space-y-1.5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground font-medium">3. 13th Month Pay</span>
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-mono text-primary bg-primary/10">
                    Computed Gross
                  </Badge>
                </div>
                <div className="text-lg font-mono font-bold text-primary">
                  ₱{previewGross.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div className="text-[11px] text-muted-foreground font-mono">
                  ₱{effectiveTotalBasic.toLocaleString(undefined, { minimumFractionDigits: 2 })} ÷ {divisor}
                </div>
              </div>
            </div>

            {taxable > 0 && (
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-400">
                <ShieldCheck className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  Exceeds TRAIN Law ₱90,000 tax-free ceiling. Taxable excess:{" "}
                  <b>₱{taxable.toLocaleString(undefined, { minimumFractionDigits: 2 })}</b> (Tax withheld: ₱
                  {previewTax.toLocaleString(undefined, { minimumFractionDigits: 2 })})
                </span>
              </div>
            )}
          </div>

          {/* Itemized Table Section with Monthly vs Cutoff Switcher */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-primary" />
                Basic Salary Earned Breakdown
              </Label>

              <div className="flex items-center bg-muted/60 p-1 rounded-xl border border-border/50 text-xs">
                <button
                  type="button"
                  onClick={() => setBreakdownView("MONTHLY")}
                  className={`px-3 py-1.5 rounded-lg transition-all font-medium flex items-center gap-1.5 cursor-pointer ${
                    breakdownView === "MONTHLY"
                      ? "bg-background text-foreground shadow-xs font-semibold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5 text-primary" />
                  Monthly View ({line.monthly_breakdown.length} Mos)
                </button>
                <button
                  type="button"
                  onClick={() => setBreakdownView("CUTOFF")}
                  className={`px-3 py-1.5 rounded-lg transition-all font-medium flex items-center gap-1.5 cursor-pointer ${
                    breakdownView === "CUTOFF"
                      ? "bg-background text-foreground shadow-xs font-semibold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 text-sky-500" />
                  Cutoff Runs ({line.cutoff_breakdown.length})
                </button>
              </div>
            </div>

            {breakdownView === "MONTHLY" ? (
              <div className="border border-border/70 rounded-xl overflow-hidden bg-card shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border/70 bg-muted/40 text-muted-foreground font-semibold">
                        <th className="py-3 px-4 text-left">Calendar Month</th>
                        <th className="py-3 px-4 text-right">DB Actual Basic</th>
                        <th className="py-3 px-4 text-right">
                          <span className="flex items-center justify-end gap-1.5">
                            <span>Credited Basic Salary (₱)</span>
                            <Edit3 className="w-3.5 h-3.5 text-primary opacity-80" />
                          </span>
                          <span className="block text-[10px] font-normal text-muted-foreground">
                            Directly Editable
                          </span>
                        </th>
                        <th className="py-3 px-4 text-right">13th Month Share (÷{divisor})</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {line.monthly_breakdown.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-muted-foreground italic">
                            No monthly intervals generated for this date range.
                          </td>
                        </tr>
                      ) : (
                        line.monthly_breakdown.map((m) => {
                          const baseline = m.baseline_basic ?? m.actual_basic_earned;
                          const currentVal =
                            monthlyBasic[m.month_key] !== undefined ? monthlyBasic[m.month_key] : m.basic_earned;
                          const isModified = Math.abs(currentVal - baseline) > 0.009;
                          const monthShare = Math.round((currentVal / divisor) * 100) / 100;

                          return (
                            <tr
                              key={m.month_key}
                              className={`hover:bg-muted/20 transition-colors ${
                                m.is_forecasted ? "bg-violet-500/5" : ""
                              }`}
                            >
                              <td className="py-3 px-4">
                                <div className="font-semibold text-foreground flex items-center gap-1.5 flex-wrap">
                                  <span>{m.month_name}</span>
                                  {m.is_forecasted && (
                                    <Badge
                                      variant="outline"
                                      className="text-[9px] px-1.5 py-0 border-violet-500/50 text-violet-700 dark:text-violet-300 font-mono bg-violet-500/10"
                                    >
                                      Fixed Forecast
                                    </Badge>
                                  )}
                                  {isModified && (
                                    <Badge
                                      variant="outline"
                                      className="text-[9px] px-1.5 py-0 border-amber-500/50 text-amber-600 dark:text-amber-400 font-mono bg-amber-500/10"
                                    >
                                      Custom
                                    </Badge>
                                  )}
                                </div>
                                <div className="text-[10px] text-muted-foreground pt-0.5">
                                  {m.is_forecasted
                                    ? `Forecasted from Monthly Rate (DB actual: ₱${m.actual_basic_earned.toLocaleString(undefined, { minimumFractionDigits: 2 })})`
                                    : `${m.cutoffs_count} posted cutoff${m.cutoffs_count === 1 ? "" : "s"}`}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-right font-mono text-muted-foreground">
                                ₱{m.actual_basic_earned.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td className="py-2.5 px-4 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  <Input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={currentVal}
                                    onChange={(e) => {
                                      const raw = parseFloat(e.target.value);
                                      const val = isNaN(raw) ? 0 : Math.max(0, raw);
                                      setMonthlyBasic((prev) => ({
                                        ...prev,
                                        [m.month_key]: val,
                                      }));
                                    }}
                                    className={`w-32 h-8 text-right text-xs font-mono font-bold px-2.5 py-1 rounded-lg ${
                                      isModified
                                        ? "border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                                        : m.is_forecasted
                                        ? "border-violet-500/50 bg-violet-500/10 text-violet-700 dark:text-violet-300"
                                        : "border-border/70 bg-background"
                                    }`}
                                  />
                                  {isModified && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => {
                                        setMonthlyBasic((prev) => ({
                                          ...prev,
                                          [m.month_key]: baseline,
                                        }));
                                      }}
                                      className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground cursor-pointer"
                                      title={
                                        m.is_forecasted
                                          ? `Reset to forecasted monthly rate (₱${baseline.toFixed(2)})`
                                          : `Reset to database actual (₱${baseline.toFixed(2)})`
                                      }
                                    >
                                      <RotateCcw className="w-3.5 h-3.5 text-amber-500" />
                                    </Button>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-semibold text-foreground">
                                ₱{monthShare.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-border bg-muted/50 font-bold text-foreground">
                        <td className="py-3 px-4 font-semibold">Total Across All Months</td>
                        <td className="py-3 px-4 text-right font-mono text-muted-foreground">
                          ₱{line.db_actual_basic_earned.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-indigo-600 dark:text-indigo-400 text-sm">
                          ₱{sumMonthlyBasic.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-primary text-sm">
                          ₱{(Math.round((sumMonthlyBasic / divisor) * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            ) : (
              <div className="border border-border/70 rounded-xl overflow-hidden bg-card shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border/70 bg-muted/40 text-muted-foreground font-semibold">
                        <th className="py-3 px-4 text-left">Cutoff Period</th>
                        <th className="py-3 px-4 text-left">Ref No.</th>
                        <th className="py-3 px-4 text-right">Raw Basic Pay</th>
                        <th className="py-3 px-4 text-right">Late / UT</th>
                        <th className="py-3 px-4 text-right">Paid Leave</th>
                        <th className="py-3 px-4 text-right">Net Basic Earned</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {line.cutoff_breakdown.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-muted-foreground italic">
                            No posted payroll cutoffs found for this employee within the selected period.
                          </td>
                        </tr>
                      ) : (
                        line.cutoff_breakdown.map((item, idx) => (
                          <tr key={`${item.cutoff_id}-${idx}`} className="hover:bg-muted/20 transition-colors">
                            <td className="py-2.5 px-4 font-medium text-foreground">
                              {item.cutoff_label}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-muted-foreground">
                              {item.run_ref}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono text-foreground">
                              ₱{item.raw_basic_pay.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono text-rose-600 dark:text-rose-400">
                              -₱{(item.late_deduction + item.undertime_deduction).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono text-emerald-600 dark:text-emerald-400">
                              ₱{item.leave_amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-bold text-indigo-600 dark:text-indigo-400">
                              ₱{item.net_basic_earned.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-border bg-muted/50 font-bold text-foreground">
                        <td colSpan={5} className="py-3 px-4 font-semibold">
                          Total Basic Salary Accumulated from Posted Cutoffs
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-indigo-600 dark:text-indigo-400 text-sm">
                          ₱{line.db_actual_basic_earned.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Manual Adjustment & Override Section */}
          <div className="p-4 sm:p-5 rounded-2xl bg-muted/30 border border-border/60 space-y-4">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <SlidersHorizontal className="w-4 h-4 text-sky-500" />
              Adjustments &amp; Deductions
            </Label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">
                  Basic Salary Adjustment (+/- ₱)
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  value={adjustmentAmount}
                  onChange={(e) => setAdjustmentAmount(parseFloat(e.target.value) || 0)}
                  placeholder="e.g. 5000 for retro basic salary"
                  className="rounded-xl border-border/80 font-mono text-xs h-9 bg-background"
                />
                <p className="text-[11px] text-muted-foreground">
                  Added to or subtracted from total basic salary earned before dividing by {divisor}.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">
                  Mid-Year Advance Deduction (₱)
                </Label>
                <Input
                  type="number"
                  step="100"
                  min="0"
                  value={advanceDeduction}
                  onChange={(e) => setAdvanceDeduction(parseFloat(e.target.value) || 0)}
                  placeholder="e.g. 5000"
                  className="rounded-xl border-border/80 font-mono text-xs h-9 bg-background"
                />
                <p className="text-[11px] text-muted-foreground">
                  Deduct any earlier 13th month advances already disbursed.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">Remarks (Optional)</Label>
              <Input
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Reason for adjustment, if any"
                className="rounded-xl border-border/80 text-xs h-9 bg-background"
              />
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <input
                type="checkbox"
                id="holdBasicEmployee"
                checked={onHold}
                onChange={(e) => setOnHold(e.target.checked)}
                className="w-4 h-4 rounded border-border/80 cursor-pointer accent-primary"
              />
              <label
                htmlFor="holdBasicEmployee"
                className="text-xs text-foreground cursor-pointer select-none"
              >
                Put this employee&apos;s 13th month pay <b>On Hold</b> (excludes from disbursement total)
              </label>
            </div>
          </div>
        </div>

        {/* FIXED FOOTER */}
        <div className="px-6 py-4 border-t border-border/60 bg-muted/20 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-muted-foreground">
            {hasModifications ? (
              <span className="text-amber-600 dark:text-amber-400 font-medium flex items-center gap-1.5">
                <Edit3 className="w-3.5 h-3.5" />
                Unsaved modifications in basic salary or adjustments
              </span>
            ) : (
              <span>Values match current posted payroll records</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="rounded-xl text-xs h-9 px-4 cursor-pointer"
            >
              Close
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              className="rounded-xl text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 shadow-md shadow-primary/20 h-9 px-4 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              Save Changes
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
