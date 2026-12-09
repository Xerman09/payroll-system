// modules/unified/thirteenth-month/components/Unified13thEmployeeModal.tsx
"use client";

import React from "react";
import { format } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { User, Calendar, ShieldCheck } from "lucide-react";
import type { Unified13thEmployeeRow, Unified13thMode } from "../types";

interface Unified13thEmployeeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: Unified13thEmployeeRow | null;
  mode: Unified13thMode;
  divisor: number;
}

function safeFormatDate(dStr?: string | null): string {
  if (!dStr) return "—";
  try {
    const parts = dStr.slice(0, 10).split("-").map(Number);
    if (parts.length === 3) {
      return format(new Date(parts[0], parts[1] - 1, parts[2]), "MMM dd, yyyy");
    }
    return dStr;
  } catch {
    return dStr;
  }
}

function peso(v: number): string {
  return `₱${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function Unified13thEmployeeModal({
  open,
  onOpenChange,
  employee,
  mode,
  divisor,
}: Unified13thEmployeeModalProps) {
  if (!employee) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full sm:max-w-3xl lg:max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-2xl border border-border/80 bg-background shadow-2xl">
        {/* Header */}
        <div className="px-6 py-5 border-b border-border/60 bg-muted/20 pr-14">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full gap-1.5"
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: employee.company_color }}
                  />
                  {employee.company_name}
                </Badge>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-muted text-muted-foreground">
                  <User className="w-3 h-3 inline mr-1" />
                  ID #{employee.user_id}
                </span>
                {employee.is_inactive && (
                  <Badge
                    variant="outline"
                    className="text-[10px] border-amber-500/50 text-amber-700 dark:text-amber-400 bg-amber-500/10"
                  >
                    Inactive
                  </Badge>
                )}
              </div>

              <DialogTitle className="text-xl font-bold text-foreground">
                {employee.employee_name}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground flex flex-wrap items-center gap-2">
                <span>
                  Dept: <b className="text-foreground">{employee.department_name}</b>
                </span>
                <span>•</span>
                <span>
                  Position: <b className="text-foreground">{employee.position}</b>
                </span>
                {employee.hire_date && (
                  <>
                    <span>•</span>
                    <span>
                      Hired: <b className="text-foreground">{safeFormatDate(employee.hire_date)}</b>
                    </span>
                  </>
                )}
              </DialogDescription>
            </div>

            <div className="bg-card border border-border/80 rounded-xl px-4 py-2.5 text-right">
              <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                Net 13th Month Pay
              </div>
              <div className="text-xl font-mono font-black text-emerald-600 dark:text-emerald-400">
                {peso(employee.net_13th_month)}
              </div>
              <div className="text-[10px] font-mono text-muted-foreground">
                Gross: {peso(employee.computed_13th_month)}
              </div>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1 text-xs">
          {employee.taxable_amount > 0 && (
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                Exceeds ₱90,000 TRAIN Law ceiling. Taxable excess:{" "}
                <b>{peso(employee.taxable_amount)}</b> (Tax: {peso(employee.tax_withheld)})
              </span>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-primary" />
              Monthly Breakdown ({mode === "BASIC" ? `Basic Salary ÷ ${divisor}` : "Working Days Basis"})
            </div>
            <div className="border border-border/70 rounded-xl overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border/70 bg-muted/40 text-muted-foreground font-semibold">
                    <th className="py-2.5 px-4 text-left">Month</th>
                    <th className="py-2.5 px-4 text-right">
                      {mode === "BASIC" ? "Posted Basic" : "Posted Days"}
                    </th>
                    <th className="py-2.5 px-4 text-right">
                      {mode === "BASIC" ? "Credited Basic" : "Credited Days"}
                    </th>
                    <th className="py-2.5 px-4 text-right">13th Month Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {employee.monthly_breakdown.map((m) => (
                    <tr
                      key={m.month_key}
                      className={m.is_forecasted ? "bg-violet-500/5" : ""}
                    >
                      <td className="py-2.5 px-4 font-medium text-foreground">
                        <div className="flex items-center gap-1.5">
                          <span>{m.month_name}</span>
                          {m.is_forecasted && (
                            <Badge
                              variant="outline"
                              className="text-[9px] px-1.5 py-0 border-violet-500/50 text-violet-700 dark:text-violet-300 bg-violet-500/10"
                            >
                              Fixed Forecast
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-muted-foreground">
                        {mode === "BASIC"
                          ? peso(m.actual_amount)
                          : `${m.actual_amount.toFixed(2)} d`}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                        {mode === "BASIC"
                          ? peso(m.credited_amount)
                          : `${m.credited_amount.toFixed(2)} d`}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-foreground">
                        {peso(m.share_13th)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-border/60 bg-muted/20 flex justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="rounded-xl text-xs h-8 px-4 cursor-pointer"
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
