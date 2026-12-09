// modules/unified/employee-cutoff/UnifiedEmployeeCutoffModule.tsx
"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  Layers,
  Building2,
  CalendarDays,
  RefreshCcw,
  FileSpreadsheet,
  Search,
  Users,
  Wallet,
  TrendingDown,
  DollarSign,
  UserX,
  AlertTriangle,
  LayoutList,
  TableProperties,
  Check,
  X,
  Loader2,
} from "lucide-react";

import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

import type {
  AvailableCutoffPeriod,
  UnifiedCompanyStatus,
  UnifiedEmployeeCutoffGroup,
  UnifiedEmployeeCutoffOverall,
  UnifiedEmployeeCutoffResponse,
} from "./types";
import {
  exportDetailedEmployeeCutoffExcel,
  exportSummaryEmployeeCutoffExcel,
} from "./utils/exportEmployeeCutoffExcel";

const currentYear = new Date().getFullYear();

function peso(v: number): string {
  return `₱${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatHireDate(dStr?: string | null): string {
  if (!dStr) return "—";
  try {
    const parts = dStr.slice(0, 10).split("-").map(Number);
    if (parts.length === 3) {
      const dt = new Date(parts[0], parts[1] - 1, parts[2]);
      if (!isNaN(dt.getTime())) return format(dt, "MMM dd, yyyy");
    }
    return dStr;
  } catch {
    return dStr;
  }
}

export default function UnifiedEmployeeCutoffModule() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filter states
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]); // empty = ALL
  const [startDate, setStartDate] = useState(`${currentYear}-01-01`);
  const [endDate, setEndDate] = useState(`${currentYear}-12-31`);
  const [selectedCutoffs, setSelectedCutoffs] = useState<string[]>([]); // empty = ALL in range
  const [includeInactive, setIncludeInactive] = useState(false);
  const [consolidateTransfers, setConsolidateTransfers] = useState(true);

  // UI view states
  const [viewMode, setViewMode] = useState<"DETAILED" | "SUMMARY">("DETAILED");
  const [search, setSearch] = useState("");
  const [cutoffPopoverOpen, setCutoffPopoverOpen] = useState(false);

  // Data states
  const [companies, setCompanies] = useState<UnifiedCompanyStatus[]>([]);
  const [availableCutoffs, setAvailableCutoffs] = useState<AvailableCutoffPeriod[]>([]);
  const [employees, setEmployees] = useState<UnifiedEmployeeCutoffGroup[]>([]);
  const [overall, setOverall] = useState<UnifiedEmployeeCutoffOverall>({
    total_employees: 0,
    total_cutoff_rows: 0,
    total_basic_pay: 0,
    total_leave_pay: 0,
    total_deduction: 0,
    grand_total: 0,
  });
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const params = new URLSearchParams({
          start_date: startDate,
          end_date: endDate,
          companies: selectedCompanies.length > 0 ? selectedCompanies.join(",") : "ALL",
          include_inactive: includeInactive ? "1" : "0",
          consolidate_transfers: consolidateTransfers ? "1" : "0",
        });
        if (selectedCutoffs.length > 0) {
          params.set("cutoffs", selectedCutoffs.join(","));
        }

        const res = await fetch(`/api/unified/employee-cutoff?${params.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          throw new Error(`Server returned HTTP ${res.status}`);
        }
        const json: UnifiedEmployeeCutoffResponse = await res.json();
        if (!json.success) {
          throw new Error(json.error || "Failed to load employee cutoff summary");
        }

        setCompanies(json.companies || []);
        setAvailableCutoffs(json.available_cutoffs || []);
        setEmployees(json.employees || []);
        setOverall(
          json.overall || {
            total_employees: 0,
            total_cutoff_rows: 0,
            total_basic_pay: 0,
            total_leave_pay: 0,
            total_deduction: 0,
            grand_total: 0,
          }
        );
        setGeneratedAt(json.generated_at || null);

        if (isRefresh) {
          toast.success("Employee cutoff breakdown refreshed.");
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to load data";
        toast.error(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [startDate, endDate, selectedCompanies, selectedCutoffs, includeInactive, consolidateTransfers]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const toggleCompany = (companyId: string) => {
    setSelectedCompanies((prev) =>
      prev.includes(companyId) ? prev.filter((id) => id !== companyId) : [...prev, companyId]
    );
  };

  const toggleCutoff = (cutoffKey: string) => {
    setSelectedCutoffs((prev) =>
      prev.includes(cutoffKey) ? prev.filter((k) => k !== cutoffKey) : [...prev, cutoffKey]
    );
  };

  // Client-side search filter
  const filteredEmployees = useMemo(() => {
    if (!search.trim()) return employees;
    const q = search.toLowerCase();
    return employees.filter(
      (e) =>
        e.employee_name.toLowerCase().includes(q) ||
        e.department_name.toLowerCase().includes(q) ||
        e.company_name.toLowerCase().includes(q) ||
        String(e.user_id).includes(q)
    );
  }, [employees, search]);

  const filteredStats = useMemo(() => {
    return {
      employees: filteredEmployees.length,
      cutoffs: filteredEmployees.reduce((s, e) => s + e.cutoffs.length, 0),
      basicPay: filteredEmployees.reduce((s, e) => s + e.total_basic_pay, 0),
      leavePay: filteredEmployees.reduce((s, e) => s + e.total_leave_pay, 0),
      deduction: filteredEmployees.reduce((s, e) => s + e.total_deduction, 0),
      total: filteredEmployees.reduce((s, e) => s + e.grand_total, 0),
    };
  }, [filteredEmployees]);

  const handleExportExcel = () => {
    if (!filteredEmployees.length) {
      toast.error("No employee cutoff records to export.");
      return;
    }

    if (viewMode === "DETAILED") {
      exportDetailedEmployeeCutoffExcel(
        filteredEmployees,
        `unified-employee-cutoff-detailed-${startDate}_to_${endDate}.xlsx`
      );
      toast.success(`Exported Detailed Excel (${filteredEmployees.length} employees).`);
    } else {
      exportSummaryEmployeeCutoffExcel(
        filteredEmployees,
        `unified-employee-cutoff-summary-${startDate}_to_${endDate}.xlsx`
      );
      toast.success(`Exported Summary Excel (${filteredEmployees.length} employees).`);
    }
  };

  const offlineCompanies = companies.filter((c) => !c.online);

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge
                variant="outline"
                className="border-indigo-500/30 text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 text-[11px] font-semibold uppercase px-2.5 py-0.5 rounded-full"
              >
                <Layers className="w-3.5 h-3.5 mr-1 inline" />
                Unified Report
              </Badge>
              {generatedAt && (
                <span className="text-[11px] text-muted-foreground">
                  Updated {format(new Date(generatedAt), "MMM dd, yyyy • hh:mm a")}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Employee Cutoff Summary &amp; Breakdown
            </h1>
            <p className="text-sm text-muted-foreground">
              Per-employee Basic Pay, Late &amp; Undertime Deductions, and Net Total across selected companies and cutoffs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode Toggle */}
            <div className="flex items-center bg-muted/60 p-0.5 rounded-xl border border-border/50">
              <button
                type="button"
                onClick={() => setViewMode("DETAILED")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                  viewMode === "DETAILED"
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <TableProperties className="w-3.5 h-3.5 text-primary" />
                Detailed (Per Cutoff)
              </button>
              <button
                type="button"
                onClick={() => setViewMode("SUMMARY")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                  viewMode === "SUMMARY"
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <LayoutList className="w-3.5 h-3.5 text-indigo-500" />
                Summary
              </button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportExcel}
              disabled={loading || filteredEmployees.length === 0}
              className="h-9 rounded-xl text-xs gap-1.5 border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export Excel ({viewMode === "DETAILED" ? "Detailed" : "Summary"})
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => loadData(true)}
              disabled={loading || refreshing}
              className="h-9 rounded-xl text-xs gap-1.5 cursor-pointer"
            >
              <RefreshCcw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>
        </div>

        {/* Selection Controls Card: Companies + Cutoff Dates */}
        <Card className="p-4 sm:p-5 rounded-2xl border-border/70 bg-card/80 shadow-sm space-y-4">
          {/* Step 1: Select Companies */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-primary" />
                1. Select Companies
              </span>
              {selectedCompanies.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedCompanies([])}
                  className="text-[11px] text-primary hover:underline cursor-pointer"
                >
                  Select All Companies
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedCompanies([])}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                  selectedCompanies.length === 0
                    ? "bg-primary text-primary-foreground border-primary shadow-xs"
                    : "bg-background text-muted-foreground border-border/70 hover:text-foreground"
                }`}
              >
                All Companies
              </button>
              {companies.map((c) => {
                const isSelected = selectedCompanies.includes(c.company_id);
                return (
                  <button
                    key={c.company_id}
                    type="button"
                    onClick={() => toggleCompany(c.company_id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all flex items-center gap-1.5 cursor-pointer ${
                      isSelected
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                        : "bg-background text-foreground border-border/70 hover:border-indigo-400"
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: isSelected ? "#ffffff" : c.company_color }}
                    />
                    <span>{c.company_name}</span>
                    {!c.online && (
                      <span className="text-[9px] px-1 rounded bg-rose-500/20 text-rose-500">
                        Offline
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Select Cutoff Dates & Search */}
          <div className="flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-3 pt-2 border-t border-border/50 text-xs">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-muted-foreground block">
                  Start Date
                </label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setSelectedCutoffs([]);
                  }}
                  className="h-9 w-40 rounded-xl font-mono text-xs bg-background"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-muted-foreground block">
                  End Date
                </label>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setSelectedCutoffs([]);
                  }}
                  className="h-9 w-40 rounded-xl font-mono text-xs bg-background"
                />
              </div>

              {/* Specific Cutoff Picker Popover */}
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-muted-foreground block">
                  Cutoff Dates ({selectedCutoffs.length === 0 ? "All in Range" : `${selectedCutoffs.length} Selected`})
                </label>
                <Popover open={cutoffPopoverOpen} onOpenChange={setCutoffPopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 rounded-xl text-xs gap-1.5 min-w-[200px] justify-between cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <CalendarDays className="w-3.5 h-3.5 text-primary shrink-0" />
                        {selectedCutoffs.length === 0
                          ? `All Cutoffs (${availableCutoffs.length})`
                          : `${selectedCutoffs.length} Cutoff${selectedCutoffs.length === 1 ? "" : "s"} Selected`}
                      </span>
                      {selectedCutoffs.length > 0 && (
                        <X
                          className="w-3.5 h-3.5 text-muted-foreground hover:text-foreground"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedCutoffs([]);
                          }}
                        />
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-80 p-3 rounded-xl" align="start">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b">
                      <span className="text-xs font-semibold">Pick Specific Cutoffs</span>
                      {selectedCutoffs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedCutoffs([])}
                          className="text-[11px] text-primary hover:underline cursor-pointer"
                        >
                          Clear ({selectedCutoffs.length})
                        </button>
                      )}
                    </div>
                    <div className="max-h-64 overflow-y-auto space-y-1">
                      {availableCutoffs.length === 0 ? (
                        <div className="text-xs text-muted-foreground italic py-4 text-center">
                          No posted cutoffs found in date range.
                        </div>
                      ) : (
                        availableCutoffs.map((cp) => {
                          const checked = selectedCutoffs.includes(cp.cutoff_key);
                          return (
                            <button
                              key={cp.cutoff_key}
                              type="button"
                              onClick={() => toggleCutoff(cp.cutoff_key)}
                              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                                checked
                                  ? "bg-primary/10 text-primary font-semibold"
                                  : "hover:bg-muted text-foreground"
                              }`}
                            >
                              <span>{cp.cutoff_label}</span>
                              {checked && <Check className="w-3.5 h-3.5 text-primary" />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>

              <Button
                type="button"
                variant={consolidateTransfers ? "default" : "outline"}
                size="sm"
                onClick={() => setConsolidateTransfers((v) => !v)}
                className={`h-9 rounded-xl text-xs gap-1.5 cursor-pointer ${
                  consolidateTransfers ? "bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600" : ""
                }`}
                title="Automatically merges inactive cutoff history from previous companies into an employee's current active company"
              >
                <Layers className="w-3.5 h-3.5" />
                Merge Transfers: {consolidateTransfers ? "ON" : "OFF"}
              </Button>

              <Button
                type="button"
                variant={includeInactive ? "default" : "outline"}
                size="sm"
                onClick={() => setIncludeInactive((v) => !v)}
                className={`h-9 rounded-xl text-xs gap-1.5 cursor-pointer ${
                  includeInactive ? "bg-amber-600 hover:bg-amber-700 text-white border-amber-600" : ""
                }`}
              >
                <UserX className="w-3.5 h-3.5" />
                {includeInactive ? "Hide Inactive" : "Show Inactive"}
              </Button>
            </div>

            {/* Search Employee */}
            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search employee or department..."
                className="pl-9 h-9 rounded-xl text-xs bg-background"
              />
            </div>
          </div>
        </Card>

        {/* Live Fetching Banner */}
        {(loading || refreshing) && (
          <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-xs text-indigo-700 dark:text-indigo-300 flex items-center gap-2.5">
            <Loader2 className="w-4 h-4 animate-spin shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span className="font-medium">
              Fetching employee cutoff records across connected companies
              {consolidateTransfers ? " & consolidating cross-company transfers" : ""}...
            </span>
          </div>
        )}

        {/* Offline warning */}
        {!loading && offlineCompanies.length > 0 && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              Unable to reach:{" "}
              <b>{offlineCompanies.map((c) => c.company_name).join(", ")}</b>. Showing results from online entities only.
            </span>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-4 rounded-2xl border-border/70 bg-card/80 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
              <span>Employees / Cutoff Rows</span>
              <Users className="w-4 h-4 text-sky-500" />
            </div>
            <div className="text-2xl font-mono font-extrabold text-foreground">
              {filteredStats.employees}
              <span className="text-xs font-normal text-muted-foreground ml-1.5">
                ({filteredStats.cutoffs} cutoffs)
              </span>
            </div>
          </Card>

          <Card className="p-4 rounded-2xl border-border/70 bg-card/80 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
              <span>Total Basic + Leave Pay</span>
              <Wallet className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="text-2xl font-mono font-extrabold text-indigo-600 dark:text-indigo-400">
              {peso(filteredStats.basicPay + filteredStats.leavePay)}
            </div>
            <div className="text-[11px] font-mono text-muted-foreground">
              Basic: {peso(filteredStats.basicPay)} • Leave: {peso(filteredStats.leavePay)}
            </div>
          </Card>

          <Card className="p-4 rounded-2xl border-border/70 bg-card/80 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
              <span>Total Deductions (Late &amp; UT)</span>
              <TrendingDown className="w-4 h-4 text-rose-500" />
            </div>
            <div className="text-2xl font-mono font-extrabold text-rose-600 dark:text-rose-400">
              -{peso(filteredStats.deduction)}
            </div>
          </Card>

          <Card className="p-4 rounded-2xl border-border/70 bg-card/80 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
              <span>Grand Total (Net Basic)</span>
              <DollarSign className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl font-mono font-extrabold text-emerald-600 dark:text-emerald-400">
              {peso(filteredStats.total)}
            </div>
          </Card>
        </div>

        {/* Content Body */}
        {loading ? (
          <div className="space-y-4">
            <Card className="p-10 rounded-2xl border-border/70 bg-card/80 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <div className="space-y-1">
                <div className="text-sm font-semibold text-foreground">
                  Loading Unified Employee Cutoff Data...
                </div>
                <div className="text-xs text-muted-foreground">
                  Querying posted payroll runs across all connected companies. Please wait a moment.
                </div>
              </div>
            </Card>
            <Skeleton className="h-40 w-full rounded-2xl" />
            <Skeleton className="h-40 w-full rounded-2xl" />
          </div>
        ) : filteredEmployees.length === 0 ? (
          <Card className="p-12 rounded-2xl text-center text-sm text-muted-foreground">
            No posted cutoff records found for the selected companies and date range.
          </Card>
        ) : viewMode === "DETAILED" ? (
          /* DETAILED VIEW — Exact Stacked Format:
             Name | Department | Company
             Cutoff 1 | Basic Pay | Deduction (Late & Undertime) | Total
             Cutoff 2 | Basic Pay | Deduction (Late & Undertime) | Total
          */
          <div className="space-y-4">
            {filteredEmployees.map((emp) => (
              <Card
                key={emp.row_key}
                className="rounded-2xl border-border/70 bg-card/90 shadow-xs overflow-hidden"
              >
                {/* Employee Header Row: Name | Department | Company */}
                <div className="px-5 py-3.5 bg-muted/40 border-b border-border/60 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-foreground">{emp.employee_name}</span>
                      {emp.transferred_from && emp.transferred_from.length > 0 && (
                        <Badge
                          variant="outline"
                          className="text-[9px] px-1.5 py-0 border-indigo-500/50 text-indigo-700 dark:text-indigo-300 bg-indigo-500/10"
                        >
                          Merged from {emp.transferred_from.join(", ")}
                        </Badge>
                      )}
                      {emp.is_inactive && (
                        <Badge
                          variant="outline"
                          className="text-[9px] px-1.5 py-0 border-amber-500/50 text-amber-700 dark:text-amber-400 bg-amber-500/10"
                        >
                          Inactive
                        </Badge>
                      )}
                    </div>
                    <span className="text-muted-foreground">|</span>
                    <span className="text-muted-foreground">
                      Department: <b className="text-foreground">{emp.department_name}</b>
                    </span>
                    <span className="text-muted-foreground">|</span>
                    <Badge variant="outline" className="text-[11px] font-medium gap-1.5 px-2 py-0.5 bg-background">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: emp.company_color }}
                      />
                      {emp.company_name}
                    </Badge>
                    <span className="text-muted-foreground">|</span>
                    <span className="text-muted-foreground">
                      Date of Hire: <b className="text-foreground">{formatHireDate(emp.hire_date)}</b>
                    </span>
                  </div>

                  <div className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    Total: {peso(emp.grand_total)}
                  </div>
                </div>

                {/* Per-Cutoff Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border/50 bg-muted/20 text-muted-foreground font-semibold">
                        <th className="py-2.5 px-5 text-left">Cutoff</th>
                        <th className="py-2.5 px-4 text-right">Basic Pay</th>
                        <th className="py-2.5 px-4 text-right">Leave Pay</th>
                        <th className="py-2.5 px-4 text-right">Deduction (Late &amp; Undertime)</th>
                        <th className="py-2.5 px-5 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/35">
                      {emp.cutoffs.map((c, idx) => (
                        <tr key={`${c.cutoff_key}-${idx}`} className="hover:bg-muted/20 transition-colors">
                          <td className="py-2.5 px-5 font-medium text-foreground">
                            <span>{c.cutoff_label}</span>
                            <span className="ml-2 text-[10px] font-mono text-muted-foreground">
                              ({c.run_ref})
                            </span>
                            {c.source_company_name && (
                              <Badge
                                variant="outline"
                                className="ml-2 text-[9px] px-1.5 py-0 border-indigo-400/50 text-indigo-700 dark:text-indigo-300 bg-indigo-500/10"
                              >
                                from {c.source_company_name}
                              </Badge>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-foreground">
                            {peso(c.basic_pay)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-sky-600 dark:text-sky-400">
                            {c.leave_pay > 0 ? (
                              <span
                                title={`Paid Leave: ${peso(c.leave_amount)} | Manual Add Leave: ${peso(c.manual_leave_pay)}`}
                              >
                                +{peso(c.leave_pay)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">₱0.00</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono text-rose-600 dark:text-rose-400">
                            {c.deduction_late_ut > 0 ? (
                              <span title={`Late: ${peso(c.late_deduction)} | UT: ${peso(c.undertime_deduction)}`}>
                                -{peso(c.deduction_late_ut)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">₱0.00</span>
                            )}
                          </td>
                          <td className="py-2.5 px-5 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                            {peso(c.total)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-border/70 bg-muted/30 font-bold text-foreground">
                        <td className="py-2.5 px-5">
                          Employee Total ({emp.cutoffs.length} cutoff{emp.cutoffs.length === 1 ? "" : "s"})
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-indigo-600 dark:text-indigo-400">
                          {peso(emp.total_basic_pay)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-sky-600 dark:text-sky-400">
                          +{peso(emp.total_leave_pay)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-rose-600 dark:text-rose-400">
                          -{peso(emp.total_deduction)}
                        </td>
                        <td className="py-2.5 px-5 text-right font-mono text-emerald-600 dark:text-emerald-400">
                          {peso(emp.grand_total)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          /* SUMMARY VIEW — One Row Per Employee */
          <Card className="rounded-2xl border-border/70 bg-card/90 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border/70 bg-muted/50 text-muted-foreground font-semibold">
                    <th className="py-3 px-4 text-left">Name</th>
                    <th className="py-3 px-4 text-left">Department</th>
                    <th className="py-3 px-4 text-left">Company</th>
                    <th className="py-3 px-3 text-center">Date of Hire</th>
                    <th className="py-3 px-3 text-center">Cutoffs</th>
                    <th className="py-3 px-4 text-right">Total Basic Pay</th>
                    <th className="py-3 px-4 text-right">Leave Pay</th>
                    <th className="py-3 px-4 text-right">Deduction (Late &amp; UT)</th>
                    <th className="py-3 px-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {filteredEmployees.map((emp) => (
                    <tr key={emp.row_key} className="hover:bg-muted/25 transition-colors">
                      <td className="py-3 px-4 font-semibold text-foreground">
                        <div className="flex items-center gap-1.5">
                          <span>{emp.employee_name}</span>
                          {emp.is_inactive && (
                            <Badge
                              variant="outline"
                              className="text-[9px] px-1 py-0 border-amber-500/50 text-amber-700 dark:text-amber-400 bg-amber-500/10"
                            >
                              Inactive
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground">{emp.department_name}</td>
                      <td className="py-3 px-4">
                        <Badge variant="outline" className="text-[10px] gap-1.5 px-2 py-0.5">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: emp.company_color }}
                          />
                          {emp.company_name}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-muted-foreground">
                        {formatHireDate(emp.hire_date)}
                      </td>
                      <td className="py-3 px-3 text-center font-mono">
                        <Badge variant="secondary" className="text-[10px]">
                          {emp.cutoffs.length}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-indigo-600 dark:text-indigo-400 font-medium">
                        {peso(emp.total_basic_pay)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-sky-600 dark:text-sky-400">
                        {emp.total_leave_pay > 0 ? `+${peso(emp.total_leave_pay)}` : "₱0.00"}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-rose-600 dark:text-rose-400">
                        -{peso(emp.total_deduction)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {peso(emp.grand_total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border bg-muted/60 font-bold text-foreground">
                    <td colSpan={4} className="py-3 px-4">
                      Grand Total ({filteredStats.employees} Employees)
                    </td>
                    <td className="py-3 px-3 text-center font-mono">{filteredStats.cutoffs}</td>
                    <td className="py-3 px-4 text-right font-mono text-indigo-600 dark:text-indigo-400">
                      {peso(filteredStats.basicPay)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-sky-600 dark:text-sky-400">
                      +{peso(filteredStats.leavePay)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-rose-600 dark:text-rose-400">
                      -{peso(filteredStats.deduction)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-600 dark:text-emerald-400 text-sm">
                      {peso(filteredStats.total)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>
        )}

        {/* Quiet usage of overall to keep state meaningful */}
        <span className="sr-only">{overall.total_employees}</span>
      </div>
    </DashboardLayout>
  );
}
