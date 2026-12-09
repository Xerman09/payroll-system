// modules/unified/thirteenth-month/UnifiedThirteenthMonthModule.tsx
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  Layers,
  RefreshCcw,
  AlertTriangle,
  Building2,
  Users,
  Sparkles,
  UserX,
  Calendar,
  Loader2,
} from "lucide-react";

import DashboardLayout from "@/components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { Unified13thStats } from "./components/Unified13thStats";
import { Unified13thCompanyTable } from "./components/Unified13thCompanyTable";
import { Unified13thEmployeeTable } from "./components/Unified13thEmployeeTable";
import { Unified13thEmployeeModal } from "./components/Unified13thEmployeeModal";
import {
  export13thMonthExcel,
  formatCutoffHeaderLabel,
  type Excel13thRow,
} from "@/lib/thirteenthMonthExcel";
import type {
  Company13thSummary,
  Overall13thSummary,
  Unified13thApiResponse,
  Unified13thEmployeeRow,
  Unified13thMode,
} from "./types";

const currentYear = new Date().getFullYear();

const initialOverall: Overall13thSummary = {
  year: currentYear,
  start_date: `${currentYear}-01-01`,
  end_date: `${currentYear}-12-31`,
  mode: "BASIC",
  divisor: 12,
  deduct_late_ut: true,
  include_leave: false,
  forecasted_months: [`${currentYear}-12`],
  include_inactive: false,
  total_companies: 0,
  online_companies: 0,
  offline_companies: 0,
  total_active_employees: 0,
  total_inactive_employees: 0,
  total_displayed_employees: 0,
  total_basic_earned: 0,
  total_gross_13th: 0,
  total_tax_withheld: 0,
  total_net_13th: 0,
  average_payout: 0,
  total_bank_payout: 0,
  total_cash_payout: 0,
};

export default function UnifiedThirteenthMonthModule() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Query controls
  const [year, setYear] = useState(currentYear);
  const [mode, setMode] = useState<Unified13thMode>("BASIC");
  const [forecastDec, setForecastDec] = useState(true);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [deductLateUt, setDeductLateUt] = useState(true);
  const [consolidateTransfers, setConsolidateTransfers] = useState(true);

  // Data
  const [overall, setOverall] = useState<Overall13thSummary>(initialOverall);
  const [companies, setCompanies] = useState<Company13thSummary[]>([]);
  const [employees, setEmployees] = useState<Unified13thEmployeeRow[]>([]);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);

  // UI states
  const [activeTab, setActiveTab] = useState<"COMPANIES" | "EMPLOYEES">("COMPANIES");
  const [selectedCompany, setSelectedCompany] = useState<string>("ALL");
  const [detailEmployee, setDetailEmployee] = useState<Unified13thEmployeeRow | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const params = new URLSearchParams({
          year: String(year),
          start_date: `${year}-01-01`,
          end_date: `${year}-12-31`,
          mode,
          divisor: "12",
          deduct_late_ut: deductLateUt ? "1" : "0",
          include_leave: "0",
          forecast_months: forecastDec ? `${year}-12` : "",
          include_inactive: includeInactive ? "1" : "0",
          consolidate_transfers: consolidateTransfers ? "1" : "0",
        });

        const res = await fetch(`/api/unified/thirteenth-month?${params.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          throw new Error(`Server returned HTTP ${res.status}`);
        }
        const json: Unified13thApiResponse = await res.json();
        if (!json.success) {
          throw new Error(json.error || "Failed to load unified 13th month report");
        }

        setOverall(json.overall || initialOverall);
        setCompanies(json.companies || []);
        setEmployees(json.employees || []);
        setGeneratedAt(json.generated_at || null);

        if (isRefresh) {
          toast.success("Unified 13th Month Pay refreshed across all entities.");
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to load unified 13th month data";
        toast.error(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [year, mode, forecastDec, includeInactive, deductLateUt, consolidateTransfers]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const handleSelectCompanyFromSummary = (companyId: string) => {
    setSelectedCompany(companyId);
    setActiveTab("EMPLOYEES");
  };

  const handleExportCompanyCsv = () => {
    if (!companies.length) return;
    const headers = [
      "Company",
      "Status",
      "Active Employees",
      "Inactive Employees",
      "Displayed Headcount",
      "Total Basic Earned",
      "Gross 13th Month",
      "Tax Withheld",
      "Net 13th Month",
      "Bank Payout",
      "Cash Payout",
    ];
    const rows = companies.map((c) => [
      `"${c.company_name.replace(/"/g, '""')}"`,
      c.online ? "ONLINE" : "OFFLINE",
      c.active_employees,
      c.inactive_employees,
      c.displayed_employees,
      c.total_basic_earned.toFixed(2),
      c.total_gross_13th.toFixed(2),
      c.total_tax_withheld.toFixed(2),
      c.total_net_13th.toFixed(2),
      c.bank_payout.toFixed(2),
      c.cash_payout.toFixed(2),
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `unified-13th-month-companies-${year}-${mode.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported Unified Company Summary CSV.");
  };

  const handleExportEmployeesCsv = (filtered: Unified13thEmployeeRow[]) => {
    if (!filtered.length) return;
    const headers = [
      "Company",
      "User ID",
      "Employee Name",
      "Department",
      "Position",
      "Status",
      "Payment Method",
      "Monthly Rate",
      "Total Basic Earned",
      "Total Days Worked",
      "Gross 13th Month",
      "Taxable Excess",
      "Tax Withheld",
      "Net 13th Month",
    ];
    const rows = filtered.map((e) => [
      `"${e.company_name.replace(/"/g, '""')}"`,
      e.user_id,
      `"${e.employee_name.replace(/"/g, '""')}"`,
      `"${e.department_name.replace(/"/g, '""')}"`,
      `"${e.position.replace(/"/g, '""')}"`,
      e.is_inactive ? "INACTIVE" : "ACTIVE",
      e.payment_method,
      e.monthly_salary.toFixed(2),
      e.total_basic_earned.toFixed(2),
      e.total_days_worked.toFixed(2),
      e.computed_13th_month.toFixed(2),
      e.taxable_amount.toFixed(2),
      e.tax_withheld.toFixed(2),
      e.net_13th_month.toFixed(2),
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `unified-13th-month-employees-${year}-${mode.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filtered.length} consolidated employee rows.`);
  };

  const handleExportEmployeesExcel = (filtered: Unified13thEmployeeRow[]) => {
    const list = filtered.length > 0 ? filtered : employees;
    if (!list.length) {
      toast.error("No employee records to export.");
      return;
    }

    const excelRows: Excel13thRow[] = list.map((e) => ({
      company: e.company_name,
      name: e.employee_name,
      hireDate: e.hire_date,
      cutoffs: (e.cutoff_breakdown || []).map((c) => ({
        key: c.cutoff_key,
        label: formatCutoffHeaderLabel(c.cutoff_start, c.cutoff_end, c.cutoff_key),
        value: c.amount,
      })),
      forecastedMonths: (e.monthly_breakdown || [])
        .filter((m) => m.is_forecasted)
        .map((m) => ({
          key: `FORECAST_${m.month_key}`,
          label: `${m.month_short} ${m.month_key.slice(0, 4)} (Fixed)`,
          value: mode === "BASIC" ? m.credited_amount : m.share_13th,
        })),
      totalBasis: mode === "BASIC" ? e.total_basic_earned : e.total_days_worked,
      total13th: e.net_13th_month,
    }));

    export13thMonthExcel({
      rows: excelRows,
      filename: `unified-13th-month-${year}-${mode.toLowerCase()}.xlsx`,
      sheetName: `Unified 13th ${year}`,
      includeCompanyColumn: true,
      basisColumnLabel: mode === "BASIC" ? "Total Basic Earned" : "Total Days",
      totalColumnLabel: "Total (13th Month Pay)",
      isCurrencyCutoff: true,
    });
    toast.success(`Exported ${list.length} employee rows to Excel (.xlsx).`);
  };

  const offlineCompanies = companies.filter((c) => !c.online);
  const years = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1];

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto space-y-6">
        {/* Top Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge
                variant="outline"
                className="border-indigo-500/30 text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 text-[11px] font-semibold uppercase px-2.5 py-0.5 rounded-full"
              >
                <Layers className="w-3.5 h-3.5 mr-1 inline" />
                Multi-Company Consolidated Report
              </Badge>
              {generatedAt && (
                <span className="text-[11px] text-muted-foreground">
                  Updated {format(new Date(generatedAt), "MMM dd, yyyy • hh:mm a")}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Unified 13th Month Pay
            </h1>
            <p className="text-sm text-muted-foreground">
              Enterprise-wide 13th month pay consolidation across all business entities.
            </p>
          </div>

          {/* Controls Bar */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Year Selector */}
            <div className="flex items-center gap-1.5 bg-background border border-border/70 rounded-xl px-2.5 h-9">
              <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="bg-transparent text-xs font-mono font-semibold outline-none cursor-pointer"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            {/* Mode Switcher */}
            <div className="flex items-center bg-muted/60 p-0.5 rounded-xl border border-border/50">
              <button
                type="button"
                onClick={() => setMode("BASIC")}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                  mode === "BASIC"
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Basic Salary ÷ 12
              </button>
              <button
                type="button"
                onClick={() => setMode("DAYS")}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                  mode === "DAYS"
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Working Days
              </button>
            </div>

            {/* Forecast December Toggle */}
            <Button
              type="button"
              variant={forecastDec ? "default" : "outline"}
              size="sm"
              onClick={() => setForecastDec((v) => !v)}
              className={`h-9 rounded-xl text-xs gap-1.5 cursor-pointer ${
                forecastDec
                  ? "bg-violet-600 hover:bg-violet-700 text-white border-violet-600"
                  : ""
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Forecast Dec: {forecastDec ? "ON" : "OFF"}
            </Button>

            {/* Deduct Late/UT Toggle (Basic mode) */}
            {mode === "BASIC" && (
              <Button
                type="button"
                variant={deductLateUt ? "secondary" : "outline"}
                size="sm"
                onClick={() => setDeductLateUt((v) => !v)}
                className="h-9 rounded-xl text-xs cursor-pointer"
              >
                Late/UT: {deductLateUt ? "Deducted" : "Ignored"}
              </Button>
            )}

            {/* Merge Transferred Employees Toggle */}
            <Button
              type="button"
              variant={consolidateTransfers ? "default" : "outline"}
              size="sm"
              onClick={() => setConsolidateTransfers((v) => !v)}
              className={`h-9 rounded-xl text-xs gap-1.5 cursor-pointer ${
                consolidateTransfers
                  ? "bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-600"
                  : ""
              }`}
              title="Consolidates inactive historical payroll from previous companies into the employee's current active company"
            >
              <Layers className="w-3.5 h-3.5" />
              Merge Transfers: {consolidateTransfers ? "ON" : "OFF"}
            </Button>

            {/* Show Inactive Toggle */}
            <Button
              type="button"
              variant={includeInactive ? "default" : "outline"}
              size="sm"
              onClick={() => setIncludeInactive((v) => !v)}
              className={`h-9 rounded-xl text-xs gap-1.5 cursor-pointer ${
                includeInactive
                  ? "bg-amber-600 hover:bg-amber-700 text-white border-amber-600"
                  : ""
              }`}
            >
              <UserX className="w-3.5 h-3.5" />
              {includeInactive ? "Hide Inactive" : "Show Inactive"}
              <Badge
                variant="secondary"
                className={`text-[10px] font-mono px-1.5 py-0 ${
                  includeInactive ? "bg-white/20 text-white" : ""
                }`}
              >
                {overall.total_inactive_employees}
              </Badge>
            </Button>

            {/* Refresh */}
            <Button
              type="button"
              size="sm"
              onClick={() => loadData(true)}
              disabled={refreshing || loading}
              className="h-9 rounded-xl text-xs gap-1.5 cursor-pointer"
            >
              <RefreshCcw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>
        </div>

        {/* Live Fetching Banner */}
        {(loading || refreshing) && (
          <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-xs text-indigo-700 dark:text-indigo-300 flex items-center gap-2.5">
            <Loader2 className="w-4 h-4 animate-spin shrink-0 text-indigo-600 dark:text-indigo-400" />
            <span className="font-medium">
              Fetching 13th month payroll data across connected companies
              {consolidateTransfers ? " & consolidating cross-company transfers" : ""}...
            </span>
          </div>
        )}

        {/* Offline Warning Banner */}
        {!loading && offlineCompanies.length > 0 && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              <b>{offlineCompanies.length}</b> entit{offlineCompanies.length === 1 ? "y is" : "ies are"} currently offline or unreachable:{" "}
              {offlineCompanies.map((c) => c.company_name).join(", ")}. Totals reflect online entities only.
            </span>
          </div>
        )}

        {loading ? (
          <div className="space-y-6">
            <Card className="p-10 rounded-2xl border-border/70 bg-card/80 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <div className="space-y-1">
                <div className="text-sm font-semibold text-foreground">
                  Loading Unified 13th Month Pay...
                </div>
                <div className="text-xs text-muted-foreground">
                  Aggregating posted payroll runs across all enterprise entities. Please wait a moment.
                </div>
              </div>
            </Card>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Skeleton className="h-28 rounded-2xl" />
              <Skeleton className="h-28 rounded-2xl" />
              <Skeleton className="h-28 rounded-2xl" />
              <Skeleton className="h-28 rounded-2xl" />
            </div>
            <Card className="p-6 rounded-2xl space-y-3">
              <Skeleton className="h-8 w-64" />
              <Skeleton className="h-64 w-full rounded-xl" />
            </Card>
          </div>
        ) : (
          <>
            <Unified13thStats overall={overall} />

            <Tabs
              value={activeTab}
              onValueChange={(v) => setActiveTab(v as "COMPANIES" | "EMPLOYEES")}
              className="space-y-4"
            >
              <TabsList className="rounded-xl p-1">
                <TabsTrigger value="COMPANIES" className="rounded-lg text-xs gap-1.5 cursor-pointer">
                  <Building2 className="w-3.5 h-3.5" />
                  Company Summary ({companies.length})
                </TabsTrigger>
                <TabsTrigger value="EMPLOYEES" className="rounded-lg text-xs gap-1.5 cursor-pointer">
                  <Users className="w-3.5 h-3.5" />
                  All Employees ({employees.length})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="COMPANIES">
                <Unified13thCompanyTable
                  companies={companies}
                  enterpriseTotalNet={overall.total_net_13th}
                  onSelectCompany={handleSelectCompanyFromSummary}
                  onExportCompanyCsv={handleExportCompanyCsv}
                />
              </TabsContent>

              <TabsContent value="EMPLOYEES">
                <Unified13thEmployeeTable
                  employees={employees}
                  companies={companies}
                  mode={mode}
                  selectedCompany={selectedCompany}
                  onSelectedCompanyChange={setSelectedCompany}
                  onOpenEmployee={(emp) => {
                    setDetailEmployee(emp);
                    setDetailOpen(true);
                  }}
                  onExportEmployeesCsv={handleExportEmployeesCsv}
                  onExportEmployeesExcel={handleExportEmployeesExcel}
                />
              </TabsContent>
            </Tabs>
          </>
        )}

        <Unified13thEmployeeModal
          open={detailOpen}
          onOpenChange={setDetailOpen}
          employee={detailEmployee}
          mode={mode}
          divisor={overall.divisor}
        />
      </div>
    </DashboardLayout>
  );
}
