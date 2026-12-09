// modules/thirteenth-month-basic/components/BasicHeaderCard.tsx
"use client";

import React, { useMemo } from "react";
import { motion } from "framer-motion";
import {
  CalendarDays,
  Calendar,
  DollarSign,
  Users,
  Settings2,
  RefreshCw,
  Layers,
  CheckCircle2,
  Clock,
  Calculator,
  Wallet,
  Scale,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { BasicThirteenthMonthHeader, BasicThirteenthMonthSummary } from "../types";
import { safeFormatDate, getMonthIntervals } from "../providers/thirteenthMonthBasicService";

interface BasicHeaderCardProps {
  header: BasicThirteenthMonthHeader;
  summary: BasicThirteenthMonthSummary;
  onEditHeader: () => void;
  onRecalculate: () => void;
  isRecalculating?: boolean;
}

export function BasicHeaderCard({
  header,
  summary,
  onEditHeader,
  onRecalculate,
  isRecalculating = false,
}: BasicHeaderCardProps) {
  const isPosted = header.status === "POSTED";

  const monthIntervals = useMemo(() => {
    return getMonthIntervals(header.start_date, header.end_date);
  }, [header.start_date, header.end_date]);

  return (
    <motion.div
      initial={{ opacity: 0, y: -15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="mb-8"
    >
      <Card className="relative overflow-hidden p-6 sm:p-7 rounded-2xl border border-white/10 bg-background/60 backdrop-blur-md shadow-xl hover:shadow-2xl transition-all duration-300">
        {/* Glow ambient background mesh */}
        <div className="absolute top-0 right-0 -mr-20 -mt-20 w-80 h-80 rounded-full bg-indigo-500/15 blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 -ml-20 -mb-20 w-80 h-80 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

        <div className="relative space-y-6">
          {/* Top Bar: Title & Actions */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className="border-indigo-500/30 text-indigo-600 dark:text-indigo-400 font-semibold text-xs tracking-wider uppercase px-2.5 py-0.5 rounded-full bg-indigo-500/10"
                >
                  <Scale className="w-3.5 h-3.5 mr-1.5 inline" />
                  DOLE PD 851 • Actual Basic Salary
                </Badge>

                <Badge
                  className={`text-xs font-medium border ${
                    isPosted
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                      : "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30"
                  }`}
                >
                  {isPosted ? (
                    <>
                      <CheckCircle2 className="w-3 h-3 mr-1 inline" />
                      Posted
                    </>
                  ) : (
                    <>
                      <Clock className="w-3 h-3 mr-1 inline" />
                      Calculated (Draft)
                    </>
                  )}
                </Badge>

                <span className="text-xs font-mono text-muted-foreground ml-1">
                  #{header.batch_number}
                </span>
              </div>

              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground flex items-center gap-2">
                {header.title}
              </h2>

              {/* Date Range & Formula Info */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground pt-1">
                <span className="flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4 text-primary opacity-80" />
                  Period:{" "}
                  <span className="font-semibold text-foreground">
                    {safeFormatDate(header.start_date)} → {safeFormatDate(header.end_date)}
                  </span>
                </span>

                <span className="flex items-center gap-1.5">
                  <Calculator className="w-4 h-4 text-indigo-500" />
                  Formula:{" "}
                  <Badge
                    variant="secondary"
                    className="font-mono font-bold text-xs bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 px-2 py-0"
                  >
                    Total Basic Earned ÷ {header.divisor}
                  </Badge>
                </span>

                <span className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>
                    Late/UT:{" "}
                    <b className="text-foreground">
                      {header.deduct_late_undertime ? "Deducted" : "Not Deducted"}
                    </b>
                  </span>
                  <span className="mx-1 opacity-40">•</span>
                  <span>
                    Paid Leave:{" "}
                    <b className="text-foreground">
                      {header.include_paid_leave ? "Included" : "Excluded"}
                    </b>
                  </span>
                </span>
              </div>

              {/* Covered Months Strip */}
              {monthIntervals.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mr-1 flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-indigo-500" />
                    Covered Months ({monthIntervals.length}):
                  </span>
                  {monthIntervals.map((m) => {
                    const isForecasted = (header.forecasted_months || []).includes(m.key);
                    return (
                      <Badge
                        key={m.key}
                        variant="outline"
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                          isForecasted
                            ? "bg-violet-500/15 border-violet-500/40 text-violet-700 dark:text-violet-300 font-semibold"
                            : "bg-muted/40 border-border/60 text-foreground"
                        }`}
                        title={isForecasted ? `${m.name}: Forecasted using fixed monthly basic salary` : m.name}
                      >
                        {m.short}
                        {isForecasted && " • Fixed"}
                      </Badge>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={onEditHeader}
                className="rounded-xl text-xs font-medium border-border/80 hover:bg-muted/60 gap-1.5 h-9 px-3.5 cursor-pointer"
              >
                <Settings2 className="w-4 h-4 text-primary" />
                Configure Computation
              </Button>

              <Button
                size="sm"
                onClick={onRecalculate}
                disabled={isRecalculating}
                className="rounded-xl text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 shadow-md shadow-primary/20 h-9 px-4 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isRecalculating ? "animate-spin" : ""}`} />
                {isRecalculating ? "Recalculating..." : "Recalculate"}
              </Button>
            </div>
          </div>

          {/* KPI Summary Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
            {/* Net Disbursement */}
            <div className="p-4 rounded-xl bg-background/70 border border-border/70 shadow-xs space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
                <span>Net 13th Month Payout</span>
                <DollarSign className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-2xl font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
                ₱{summary.total_net_payout.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className="text-[11px] text-muted-foreground font-mono">
                Gross: ₱{summary.total_gross_13th_month.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>

            {/* Total Basic Salary Earned */}
            <div className="p-4 rounded-xl bg-background/70 border border-border/70 shadow-xs space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
                <span>Total Basic Salary Earned</span>
                <Wallet className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="text-2xl font-mono font-extrabold text-indigo-600 dark:text-indigo-400">
                ₱{summary.total_basic_earned.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Sum of posted basic pay in period
              </div>
            </div>

            {/* Personnel Count */}
            <div className="p-4 rounded-xl bg-background/70 border border-border/70 shadow-xs space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
                <span>Total Employees</span>
                <Users className="w-4 h-4 text-sky-500" />
              </div>
              <div className="text-2xl font-mono font-extrabold text-foreground">
                {summary.active_employees}
                <span className="text-xs font-normal text-muted-foreground ml-1.5">
                  / {summary.total_employees}
                </span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                {summary.on_hold_employees > 0
                  ? `${summary.on_hold_employees} employee(s) on hold`
                  : "All eligible personnel active"}
              </div>
            </div>

            {/* Average Payout / Tax */}
            <div className="p-4 rounded-xl bg-background/70 border border-border/70 shadow-xs space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
                <span>Average Payout</span>
                <Calculator className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-mono font-extrabold text-foreground">
                ₱{summary.average_payout.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className="text-[11px] text-muted-foreground font-mono">
                Advances: ₱{summary.total_advances.toLocaleString()} • Tax: ₱{summary.total_tax_withheld.toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}
