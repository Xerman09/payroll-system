// modules/unified/thirteenth-month/components/Unified13thStats.tsx
"use client";

import React from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Building2,
  DollarSign,
  Users,
  Wallet,
  CreditCard,
  Banknote,
  Calculator,
} from "lucide-react";
import type { Overall13thSummary } from "../types";

interface Unified13thStatsProps {
  overall: Overall13thSummary;
}

function peso(v: number): string {
  return `₱${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function Unified13thStats({ overall }: Unified13thStatsProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* Enterprise Net Payout */}
      <Card className="p-5 rounded-2xl border-border/70 bg-gradient-to-br from-emerald-500/10 via-card to-card shadow-sm space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <span>Enterprise Net 13th Pay</span>
          <span className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <DollarSign className="w-4 h-4" />
          </span>
        </div>
        <div className="text-2xl font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
          {peso(overall.total_net_13th)}
        </div>
        <div className="text-[11px] text-muted-foreground font-mono flex flex-wrap items-center gap-x-2">
          <span>Gross: {peso(overall.total_gross_13th)}</span>
          {overall.total_tax_withheld > 0 && (
            <span className="text-rose-600 dark:text-rose-400">
              • Tax: {peso(overall.total_tax_withheld)}
            </span>
          )}
        </div>
      </Card>

      {/* Bank vs Cash Split */}
      <Card className="p-5 rounded-2xl border-border/70 bg-gradient-to-br from-indigo-500/10 via-card to-card shadow-sm space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <span>Total Basic Salary Earned</span>
          <span className="p-1.5 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
            <Wallet className="w-4 h-4" />
          </span>
        </div>
        <div className="text-2xl font-mono font-extrabold text-indigo-600 dark:text-indigo-400">
          {peso(overall.total_basic_earned)}
        </div>
        <div className="text-[11px] text-muted-foreground flex items-center gap-3 font-mono">
          <span className="inline-flex items-center gap-1">
            <CreditCard className="w-3 h-3 text-sky-500" />
            {peso(overall.total_bank_payout)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Banknote className="w-3 h-3 text-emerald-500" />
            {peso(overall.total_cash_payout)}
          </span>
        </div>
      </Card>

      {/* Personnel & Entities */}
      <Card className="p-5 rounded-2xl border-border/70 bg-gradient-to-br from-sky-500/10 via-card to-card shadow-sm space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <span>Consolidated Headcount</span>
          <span className="p-1.5 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
            <Users className="w-4 h-4" />
          </span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-mono font-extrabold text-foreground">
            {overall.total_displayed_employees.toLocaleString()}
          </span>
          <Badge variant="outline" className="text-[10px] font-mono">
            <Building2 className="w-3 h-3 mr-1" />
            {overall.online_companies}/{overall.total_companies} Online
          </Badge>
        </div>
        <div className="text-[11px] text-muted-foreground">
          {overall.total_active_employees} active • {overall.total_inactive_employees} inactive
        </div>
      </Card>

      {/* Average Payout & Active Formula */}
      <Card className="p-5 rounded-2xl border-border/70 bg-gradient-to-br from-violet-500/10 via-card to-card shadow-sm space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          <span>Average 13th Payout</span>
          <span className="p-1.5 rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-400">
            <Calculator className="w-4 h-4" />
          </span>
        </div>
        <div className="text-2xl font-mono font-extrabold text-foreground">
          {peso(overall.average_payout)}
        </div>
        <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary" className="text-[10px] font-mono px-1.5 py-0">
            {overall.mode === "BASIC" ? `Basic ÷ ${overall.divisor}` : "Working Days"}
          </Badge>
          {overall.forecasted_months.length > 0 && (
            <Badge
              variant="outline"
              className="text-[10px] font-mono px-1.5 py-0 border-violet-500/40 text-violet-600 dark:text-violet-300 bg-violet-500/10"
            >
              Fixed: {overall.forecasted_months.join(", ")}
            </Badge>
          )}
        </div>
      </Card>
    </div>
  );
}
