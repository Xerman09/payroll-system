// modules/thirteenth-month-basic/components/BasicThirteenthMonthTable.tsx
"use client";

import React, { useState, useMemo } from "react";
import {
  Search,
  Building2,
  CreditCard,
  Banknote,
  Eye,
  PauseCircle,
  PlayCircle,
  ArrowUpDown,
  Download,
  Calendar,
  LayoutList,
  UserX,
  FileSpreadsheet,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { BasicThirteenthMonthLine } from "../types";

interface BasicThirteenthMonthTableProps {
  lines: BasicThirteenthMonthLine[];
  departments: { id: number | string; name: string }[];
  showInactive: boolean;
  inactiveCount: number;
  onToggleShowInactive: () => void;
  onOpenDetail: (line: BasicThirteenthMonthLine) => void;
  onToggleHold: (userId: number, currentHold: boolean) => void;
  onExportCsv: () => void;
  onExportExcel: (filteredLines: BasicThirteenthMonthLine[]) => void;
}

export function BasicThirteenthMonthTable({
  lines,
  departments,
  showInactive,
  inactiveCount,
  onToggleShowInactive,
  onOpenDetail,
  onToggleHold,
  onExportCsv,
  onExportExcel,
}: BasicThirteenthMonthTableProps) {
  const [search, setSearch] = useState("");
  const [selectedDept, setSelectedDept] = useState("ALL");
  const [paymentFilter, setPaymentFilter] = useState<"ALL" | "BANK" | "CASH">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "ON_HOLD">("ALL");
  const [sortBy, setSortBy] = useState<"name" | "salary" | "basic_earned" | "payout">("payout");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [viewMode, setViewMode] = useState<"SUMMARY" | "MONTHLY">("SUMMARY");

  const availableMonths = useMemo(() => {
    return lines[0]?.monthly_breakdown || [];
  }, [lines]);

  const filteredLines = useMemo(() => {
    return lines.filter((line) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchName = line.employee_name.toLowerCase().includes(q);
        const matchId = String(line.user_id).includes(q);
        const matchDept = line.department_name.toLowerCase().includes(q);
        if (!matchName && !matchId && !matchDept) return false;
      }
      if (selectedDept !== "ALL" && String(line.department_id) !== selectedDept) {
        return false;
      }
      if (paymentFilter !== "ALL" && line.payment_method !== paymentFilter) {
        return false;
      }
      if (statusFilter === "ACTIVE" && line.on_hold) return false;
      if (statusFilter === "ON_HOLD" && !line.on_hold) return false;
      return true;
    });
  }, [lines, search, selectedDept, paymentFilter, statusFilter]);

  const sortedLines = useMemo(() => {
    return [...filteredLines].sort((a, b) => {
      let cmp = 0;
      if (sortBy === "name") cmp = a.employee_name.localeCompare(b.employee_name);
      else if (sortBy === "salary") cmp = a.monthly_salary - b.monthly_salary;
      else if (sortBy === "basic_earned") cmp = a.total_basic_earned - b.total_basic_earned;
      else cmp = a.net_13th_month - b.net_13th_month;
      return sortOrder === "asc" ? cmp : -cmp;
    });
  }, [filteredLines, sortBy, sortOrder]);

  const toggleSort = (col: "name" | "salary" | "basic_earned" | "payout") => {
    if (sortBy === col) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortBy(col);
      setSortOrder("desc");
    }
  };

  const totalFilteredBasic = sortedLines.reduce(
    (sum, l) => sum + (l.on_hold ? 0 : l.total_basic_earned),
    0
  );
  const totalFilteredPayout = sortedLines.reduce(
    (sum, l) => sum + (l.on_hold ? 0 : l.net_13th_month),
    0
  );

  return (
    <Card className="p-5 sm:p-6 rounded-2xl border-white/10 bg-background/60 backdrop-blur-md shadow-xl space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 text-xs">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee by name, ID, or department..."
            className="pl-9 h-9 rounded-xl text-xs bg-background/80"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Switcher */}
          <div className="flex items-center bg-muted/60 p-0.5 rounded-xl border border-border/50">
            <button
              type="button"
              onClick={() => setViewMode("SUMMARY")}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === "SUMMARY"
                  ? "bg-background text-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              Summary
            </button>
            <button
              type="button"
              onClick={() => setViewMode("MONTHLY")}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === "MONTHLY"
                  ? "bg-background text-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              Monthly Matrix
            </button>
          </div>

          {/* Department filter */}
          <div className="flex items-center gap-1.5 bg-background/80 border border-border/70 rounded-xl px-2.5 h-9">
            <Building2 className="w-3.5 h-3.5 text-muted-foreground" />
            <select
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              className="bg-transparent text-xs outline-none cursor-pointer"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d) => (
                <option key={String(d.id)} value={String(d.id)}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          {/* Payment Filter */}
          <div className="flex items-center bg-muted/60 p-0.5 rounded-xl border border-border/50">
            {(["ALL", "BANK", "CASH"] as const).map((pm) => (
              <button
                key={pm}
                type="button"
                onClick={() => setPaymentFilter(pm)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                  paymentFilter === pm
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {pm === "ALL" ? "All" : pm === "BANK" ? "Bank" : "Cash"}
              </button>
            ))}
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "ON_HOLD")}
            className="h-9 rounded-xl border border-border/70 bg-background/80 px-2.5 text-xs outline-none cursor-pointer"
          >
            <option value="ALL">All Status</option>
            <option value="ACTIVE">Active Only</option>
            <option value="ON_HOLD">On Hold Only</option>
          </select>

          <Button
            type="button"
            variant={showInactive ? "default" : "outline"}
            size="sm"
            onClick={onToggleShowInactive}
            className={`h-9 rounded-xl text-xs gap-1.5 cursor-pointer ${
              showInactive
                ? "bg-amber-600 hover:bg-amber-700 text-white border-amber-600"
                : "border-border/70"
            }`}
          >
            <UserX className="w-3.5 h-3.5" />
            {showInactive ? "Hide Inactive" : "Show Inactive"}
            <Badge
              variant="secondary"
              className={`ml-0.5 text-[10px] font-mono px-1.5 py-0 ${
                showInactive ? "bg-white/20 text-white" : ""
              }`}
            >
              {inactiveCount}
            </Badge>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => onExportExcel(sortedLines)}
            className="h-9 rounded-xl text-xs gap-1.5 border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={onExportCsv}
            className="h-9 rounded-xl text-xs gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* Subtotals Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground px-1">
        <span>
          Showing <b className="text-foreground">{sortedLines.length}</b> of{" "}
          <b className="text-foreground">{lines.length}</b> personnel
        </span>
        <div className="flex flex-wrap items-center gap-4 font-mono">
          <span>
            Filtered Basic Earned:{" "}
            <b className="text-indigo-600 dark:text-indigo-400">
              ₱{totalFilteredBasic.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </b>
          </span>
          <span>
            Filtered Net Total:{" "}
            <b className="text-emerald-600 dark:text-emerald-400">
              ₱{totalFilteredPayout.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </b>
          </span>
        </div>
      </div>

      {/* Table */}
      <div className="border border-border/60 rounded-xl overflow-hidden bg-card/50">
        <div className="overflow-x-auto">
          {viewMode === "SUMMARY" ? (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border/70 bg-muted/50 text-muted-foreground">
                  <th className="py-3 px-4 text-left">
                    <button
                      type="button"
                      onClick={() => toggleSort("name")}
                      className="flex items-center gap-1 font-semibold hover:text-foreground cursor-pointer"
                    >
                      Employee <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("salary")}
                      className="inline-flex items-center gap-1 font-semibold hover:text-foreground cursor-pointer"
                    >
                      Monthly Rate <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 text-center font-semibold">Cutoffs</th>
                  <th className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("basic_earned")}
                      className="inline-flex items-center gap-1 font-semibold hover:text-foreground cursor-pointer"
                    >
                      Total Basic Earned <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-3 text-right font-semibold">Gross (÷12)</th>
                  <th className="py-3 px-3 text-right font-semibold">Adv / Tax</th>
                  <th className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("payout")}
                      className="inline-flex items-center gap-1 font-semibold hover:text-foreground cursor-pointer"
                    >
                      Net 13th Month <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {sortedLines.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-muted-foreground italic">
                      No matching employee records found.
                    </td>
                  </tr>
                ) : (
                  sortedLines.map((line) => (
                    <tr
                      key={line.id}
                      className={`hover:bg-muted/30 transition-colors ${
                        line.on_hold ? "opacity-60 bg-rose-500/5" : ""
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div>
                            <div className="font-semibold text-foreground flex items-center gap-1.5 flex-wrap">
                              <span>{line.employee_name}</span>
                              {line.is_inactive && (
                                <Badge
                                  variant="outline"
                                  className="text-[9px] px-1.5 py-0 border-amber-500/50 text-amber-700 dark:text-amber-400 bg-amber-500/10"
                                >
                                  Inactive
                                </Badge>
                              )}
                              {line.on_hold && (
                                <Badge variant="destructive" className="text-[9px] px-1.5 py-0">
                                  On Hold
                                </Badge>
                              )}
                            </div>
                            <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                              <span>{line.department_name}</span>
                              <span>•</span>
                              <span className="inline-flex items-center gap-0.5">
                                {line.payment_method === "BANK" ? (
                                  <CreditCard className="w-3 h-3 text-sky-500" />
                                ) : (
                                  <Banknote className="w-3 h-3 text-emerald-500" />
                                )}
                                {line.payment_method}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-muted-foreground">
                        ₱{line.monthly_salary.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <Badge variant="secondary" className="font-mono text-[10px]">
                          {line.cutoffs_count}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                        ₱{line.total_basic_earned.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        {line.adjustment_amount !== 0 && (
                          <div className="text-[10px] text-amber-600 dark:text-amber-400">
                            ({line.adjustment_amount > 0 ? "+" : ""}
                            ₱{line.adjustment_amount.toLocaleString()})
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-foreground">
                        ₱{line.computed_13th_month.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-rose-600 dark:text-rose-400">
                        {line.advance_deduction + line.tax_withheld > 0
                          ? `-₱${(line.advance_deduction + line.tax_withheld).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                          : "—"}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                        ₱{line.net_13th_month.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => onOpenDetail(line)}
                            className="h-7 px-2.5 rounded-lg text-[11px] gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Sheet
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onToggleHold(line.user_id, line.on_hold)}
                            className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                            title={line.on_hold ? "Release Hold" : "Put On Hold"}
                          >
                            {line.on_hold ? (
                              <PlayCircle className="w-4 h-4 text-emerald-500" />
                            ) : (
                              <PauseCircle className="w-4 h-4 text-amber-500" />
                            )}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border/70 bg-muted/50 text-muted-foreground">
                  <th className="py-3 px-4 text-left sticky left-0 bg-muted/90 backdrop-blur-xs z-10 min-w-[200px]">
                    Employee
                  </th>
                  {availableMonths.map((m) => (
                    <th key={m.month_key} className="py-3 px-2.5 text-right font-mono min-w-[95px]">
                      <span>{m.month_short}</span>
                      {m.is_forecasted && (
                        <span className="block text-[9px] font-sans font-semibold text-violet-600 dark:text-violet-400">
                          Fixed
                        </span>
                      )}
                    </th>
                  ))}
                  <th className="py-3 px-3 text-right font-semibold min-w-[120px]">Total Basic</th>
                  <th className="py-3 px-4 text-right font-semibold min-w-[120px]">Net 13th</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {sortedLines.map((line) => (
                  <tr
                    key={line.id}
                    onClick={() => onOpenDetail(line)}
                    className={`hover:bg-muted/30 transition-colors cursor-pointer ${
                      line.on_hold ? "opacity-60" : ""
                    }`}
                  >
                    <td className="py-2.5 px-4 sticky left-0 bg-background/95 backdrop-blur-xs z-10 font-semibold text-foreground">
                      <div className="flex items-center gap-1.5">
                        <span>{line.employee_name}</span>
                        {line.is_inactive && (
                          <Badge
                            variant="outline"
                            className="text-[9px] px-1 py-0 border-amber-500/50 text-amber-700 dark:text-amber-400 bg-amber-500/10"
                          >
                            Inactive
                          </Badge>
                        )}
                      </div>
                      <div className="text-[10px] font-normal text-muted-foreground">
                        {line.department_name}
                      </div>
                    </td>
                    {line.monthly_breakdown.map((m) => (
                      <td
                        key={m.month_key}
                        className={`py-2.5 px-2.5 text-right font-mono ${
                          m.is_modified
                            ? "text-amber-600 dark:text-amber-400 font-semibold"
                            : m.is_forecasted
                            ? "text-violet-700 dark:text-violet-300 font-semibold bg-violet-500/5"
                            : m.basic_earned > 0
                            ? "text-foreground"
                            : "text-muted-foreground/40"
                        }`}
                      >
                        {m.basic_earned > 0
                          ? `₱${m.basic_earned.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
                          : "—"}
                      </td>
                    ))}
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                      ₱{line.total_basic_earned.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      ₱{line.net_13th_month.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Card>
  );
}
