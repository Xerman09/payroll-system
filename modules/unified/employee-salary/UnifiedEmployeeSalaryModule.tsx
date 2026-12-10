"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { toast } from "sonner";
import { format, isValid, parseISO } from "date-fns";
import ExcelJS from "exceljs";
import {
  Loader2,
  Search,
  Filter,
  Building2,
  RefreshCcw,
  FileSpreadsheet,
  Users,
  Wallet,
  TrendingUp,
  CreditCard,
  AlertTriangle,
  UserX,
  X,
  Check,
  ChevronDown,
} from "lucide-react";

import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type UnifiedEmployeeSalaryRow = {
  row_key: string;
  company_id: string;
  company_name: string;
  user_id: number;
  employee_name: string;
  department_name: string;
  position: string;
  date_of_hire: string | null;
  is_active: boolean;
  payment_method: "BANK" | "CASH";
  working_days_per_month: number;
  daily_rate: number;
  monthly_rate: number;
  semi_monthly_rate: number;
  rate_source: "WAGE_PROFILE" | "LATEST_PAYROLL" | "NONE";
};

type CompanyStatus = {
  companyId: string;
  companyName: string;
  ok: boolean;
  count: number;
  error: string | null;
};

function safeFormatDate(value?: string | null, fallback = "—"): string {
  if (!value) return fallback;
  const trimmed = String(value).trim();
  if (!trimmed) return fallback;
  const parsed = /^\d{4}-\d{2}-\d{2}/.test(trimmed) ? parseISO(trimmed) : new Date(trimmed);
  if (!isValid(parsed)) return fallback;
  return format(parsed, "MMM dd, yyyy");
}

function formatPhp(amount: number): string {
  return `₱${(Number(amount || 0) || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function UnifiedEmployeeSalaryModule() {
  const [data, setData] = useState<UnifiedEmployeeSalaryRow[]>([]);
  const [companyStatuses, setCompanyStatuses] = useState<CompanyStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [showInactive, setShowInactive] = useState(false);

  const toggleCompany = (id: string) => {
    setSelectedCompanies((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id],
    );
    setDepartmentFilter("all");
  };

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/unified/employee-salary", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to fetch employee salaries");

      setData(Array.isArray(json.data) ? json.data : []);
      setCompanyStatuses(Array.isArray(json.meta?.companyStatuses) ? json.meta.companyStatuses : []);
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : "Error loading employee salaries");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const companies = useMemo(() => {
    const map = new Map<string, string>();
    companyStatuses.forEach((c) => map.set(c.companyId, c.companyName));
    data.forEach((d) => map.set(d.company_id, d.company_name));
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data, companyStatuses]);

  const departments = useMemo(() => {
    const depts = new Set<string>();
    data.forEach((d) => {
      if (selectedCompanies.length > 0 && !selectedCompanies.includes(d.company_id)) return;
      if (!showInactive && !d.is_active) return;
      if (d.department_name) depts.add(d.department_name);
    });
    return Array.from(depts).sort();
  }, [data, selectedCompanies, showInactive]);

  const offlineCompanies = useMemo(
    () => companyStatuses.filter((c) => !c.ok),
    [companyStatuses],
  );

  const filteredData = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return data.filter((item) => {
      if (!showInactive && !item.is_active) return false;
      const matchSearch =
        !q ||
        item.employee_name.toLowerCase().includes(q) ||
        item.company_name.toLowerCase().includes(q) ||
        item.department_name.toLowerCase().includes(q) ||
        item.position.toLowerCase().includes(q);
      const matchCompany =
        selectedCompanies.length === 0 || selectedCompanies.includes(item.company_id);
      const matchDept = departmentFilter === "all" || item.department_name === departmentFilter;
      const matchPayment =
        paymentFilter === "all" || item.payment_method === paymentFilter;

      return matchSearch && matchCompany && matchDept && matchPayment;
    });
  }, [data, searchTerm, selectedCompanies, departmentFilter, paymentFilter, showInactive]);

  const stats = useMemo(() => {
    let activeCount = 0;
    let inactiveCount = 0;
    let bankCount = 0;
    let cashCount = 0;
    let totalMonthly = 0;
    let totalDaily = 0;
    let withSalaryCount = 0;

    for (const r of filteredData) {
      if (r.is_active) activeCount++;
      else inactiveCount++;

      if (r.payment_method === "BANK") bankCount++;
      else cashCount++;

      totalMonthly += r.monthly_rate;
      totalDaily += r.daily_rate;
      if (r.monthly_rate > 0) withSalaryCount++;
    }

    return {
      total: filteredData.length,
      activeCount,
      inactiveCount,
      bankCount,
      cashCount,
      totalMonthly,
      totalDaily,
      avgMonthly: withSalaryCount > 0 ? totalMonthly / withSalaryCount : 0,
    };
  }, [filteredData]);

  const hasActiveFilters =
    searchTerm !== "" ||
    selectedCompanies.length > 0 ||
    departmentFilter !== "all" ||
    paymentFilter !== "all" ||
    showInactive;

  const handleClearFilters = () => {
    setSearchTerm("");
    setSelectedCompanies([]);
    setDepartmentFilter("all");
    setPaymentFilter("all");
    setShowInactive(false);
  };

  const handleExportExcel = async () => {
    if (filteredData.length === 0) {
      toast.error("No employee salary records to export.");
      return;
    }

    setExporting(true);
    try {
      const wb = new ExcelJS.Workbook();
      wb.creator = "VTC Payroll System";
      wb.created = new Date();

      // ── Sheet 1: Employee Salaries ──
      const ws = wb.addWorksheet("Employee Salaries", {
        views: [{ state: "frozen", ySplit: 4 }],
      });

      ws.mergeCells("A1:J1");
      const titleCell = ws.getCell("A1");
      titleCell.value = "UNIFIED EMPLOYEE CURRENT SALARY REPORT";
      titleCell.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
      titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E40AF" } };
      titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      ws.getRow(1).height = 28;

      ws.mergeCells("A2:J2");
      const subCell = ws.getCell("A2");
      const companyLabel =
        selectedCompanies.length === 0
          ? "All Companies"
          : companies
              .filter((c) => selectedCompanies.includes(c.id))
              .map((c) => c.name)
              .join(", ");
      subCell.value = `Generated: ${format(new Date(), "MMM dd, yyyy h:mm a")}  |  Scope: ${companyLabel}  |  Status: ${showInactive ? "Active & Inactive" : "Active Only"}  |  Employees: ${filteredData.length}`;
      subCell.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF475569" } };
      subCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      ws.getRow(2).height = 20;

      ws.getRow(3).height = 8;

      const headers = [
        "Company",
        "Employee Name",
        "Department",
        "Position",
        "Date of Hire",
        "Status",
        "Payment",
        "Daily Rate",
        "Semi-Monthly",
        "Monthly Rate",
      ];

      const headerRow = ws.getRow(4);
      headerRow.values = headers;
      headerRow.height = 24;
      headerRow.eachCell((cell) => {
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
        cell.alignment = { vertical: "middle", horizontal: "center" };
        cell.border = {
          top: { style: "thin", color: { argb: "FFCBD5E1" } },
          bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
          left: { style: "thin", color: { argb: "FFCBD5E1" } },
          right: { style: "thin", color: { argb: "FFCBD5E1" } },
        };
      });

      const PHP_FMT = "₱#,##0.00";
      let sumDaily = 0;
      let sumSemi = 0;
      let sumMonthly = 0;

      filteredData.forEach((r, idx) => {
        sumDaily += r.daily_rate;
        sumSemi += r.semi_monthly_rate;
        sumMonthly += r.monthly_rate;

        const row = ws.addRow([
          r.company_name,
          r.employee_name,
          r.department_name,
          r.position,
          safeFormatDate(r.date_of_hire),
          r.is_active ? "Active" : "Inactive",
          r.payment_method,
          r.daily_rate,
          r.semi_monthly_rate,
          r.monthly_rate,
        ]);
        row.height = 20;

        row.eachCell((cell, colNumber) => {
          cell.font = { name: "Calibri", size: 10, color: { argb: "FF0F172A" } };
          if (idx % 2 === 1) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
          }
          if (colNumber >= 8) {
            cell.numFmt = PHP_FMT;
            cell.alignment = { vertical: "middle", horizontal: "right" };
          } else if (colNumber === 5 || colNumber === 6 || colNumber === 7) {
            cell.alignment = { vertical: "middle", horizontal: "center" };
          } else {
            cell.alignment = { vertical: "middle", horizontal: "left" };
          }
          cell.border = {
            bottom: { style: "hair", color: { argb: "FFE2E8F0" } },
            left: { style: "hair", color: { argb: "FFE2E8F0" } },
            right: { style: "hair", color: { argb: "FFE2E8F0" } },
          };
        });
      });

      // Total row
      const totalRow = ws.addRow([
        "GRAND TOTAL",
        `${filteredData.length} Employee${filteredData.length === 1 ? "" : "s"}`,
        "",
        "",
        "",
        "",
        "",
        sumDaily,
        sumSemi,
        sumMonthly,
      ]);
      totalRow.height = 24;
      totalRow.eachCell((cell, colNumber) => {
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF1E3A8A" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF6FF" } };
        if (colNumber >= 8) {
          cell.numFmt = PHP_FMT;
          cell.alignment = { vertical: "middle", horizontal: "right" };
        } else {
          cell.alignment = { vertical: "middle", horizontal: "left" };
        }
        cell.border = {
          top: { style: "medium", color: { argb: "FF1E40AF" } },
          bottom: { style: "medium", color: { argb: "FF1E40AF" } },
        };
      });

      ws.columns = [
        { width: 25 },
        { width: 28 },
        { width: 22 },
        { width: 24 },
        { width: 15 },
        { width: 11 },
        { width: 11 },
        { width: 15 },
        { width: 16 },
        { width: 17 },
      ];

      // ── Sheet 2: Company Summary ──
      const wsSum = wb.addWorksheet("Company Summary", {
        views: [{ state: "frozen", ySplit: 4 }],
      });

      wsSum.mergeCells("A1:F1");
      const sTitle = wsSum.getCell("A1");
      sTitle.value = "SALARY SUMMARY BY COMPANY";
      sTitle.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
      sTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E40AF" } };
      sTitle.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      wsSum.getRow(1).height = 28;

      wsSum.mergeCells("A2:F2");
      const sSub = wsSum.getCell("A2");
      sSub.value = `Generated: ${format(new Date(), "MMM dd, yyyy h:mm a")}  |  Status: ${showInactive ? "Active & Inactive" : "Active Only"}`;
      sSub.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF475569" } };
      sSub.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      wsSum.getRow(2).height = 20;

      wsSum.getRow(3).height = 8;

      const sumHeaderRow = wsSum.getRow(4);
      sumHeaderRow.values = [
        "Company",
        "Employees",
        "Bank",
        "Cash",
        "Total Monthly Salary",
        "Average Monthly Salary",
      ];
      sumHeaderRow.height = 24;
      sumHeaderRow.eachCell((cell) => {
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
        cell.alignment = { vertical: "middle", horizontal: "center" };
      });

      const byComp = new Map<
        string,
        { name: string; count: number; bank: number; cash: number; totalMonthly: number; withSalary: number }
      >();
      for (const r of filteredData) {
        const cur = byComp.get(r.company_id) || {
          name: r.company_name,
          count: 0,
          bank: 0,
          cash: 0,
          totalMonthly: 0,
          withSalary: 0,
        };
        cur.count++;
        if (r.payment_method === "BANK") cur.bank++;
        else cur.cash++;
        cur.totalMonthly += r.monthly_rate;
        if (r.monthly_rate > 0) cur.withSalary++;
        byComp.set(r.company_id, cur);
      }

      const compRows = Array.from(byComp.values()).sort((a, b) => b.totalMonthly - a.totalMonthly);
      compRows.forEach((c, idx) => {
        const avg = c.withSalary > 0 ? c.totalMonthly / c.withSalary : 0;
        const row = wsSum.addRow([c.name, c.count, c.bank, c.cash, c.totalMonthly, avg]);
        row.height = 20;
        row.eachCell((cell, colNumber) => {
          cell.font = { name: "Calibri", size: 10, color: { argb: "FF0F172A" } };
          if (idx % 2 === 1) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
          }
          if (colNumber >= 5) {
            cell.numFmt = PHP_FMT;
            cell.alignment = { vertical: "middle", horizontal: "right" };
          } else if (colNumber >= 2) {
            cell.alignment = { vertical: "middle", horizontal: "center" };
          } else {
            cell.alignment = { vertical: "middle", horizontal: "left" };
          }
          cell.border = {
            bottom: { style: "hair", color: { argb: "FFE2E8F0" } },
          };
        });
      });

      const sumTotalRow = wsSum.addRow([
        "GRAND TOTAL",
        stats.total,
        stats.bankCount,
        stats.cashCount,
        stats.totalMonthly,
        stats.avgMonthly,
      ]);
      sumTotalRow.height = 24;
      sumTotalRow.eachCell((cell, colNumber) => {
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF1E3A8A" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF6FF" } };
        if (colNumber >= 5) {
          cell.numFmt = PHP_FMT;
          cell.alignment = { vertical: "middle", horizontal: "right" };
        } else if (colNumber >= 2) {
          cell.alignment = { vertical: "middle", horizontal: "center" };
        } else {
          cell.alignment = { vertical: "middle", horizontal: "left" };
        }
        cell.border = {
          top: { style: "medium", color: { argb: "FF1E40AF" } },
          bottom: { style: "medium", color: { argb: "FF1E40AF" } },
        };
      });

      wsSum.columns = [
        { width: 28 },
        { width: 13 },
        { width: 12 },
        { width: 12 },
        { width: 22 },
        { width: 22 },
      ];

      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Unified_Employee_Salaries_${format(new Date(), "yyyy-MM-dd")}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Employee salary report exported to Excel.");
    } catch (err) {
      console.error(err);
      toast.error("Failed to export Excel file.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="p-6 max-w-[1440px] mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
              Unified Employee Salaries
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              View and export current daily, semi-monthly, and monthly salary rates across all companies.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={fetchData} disabled={loading}>
              <RefreshCcw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button
              size="sm"
              onClick={handleExportExcel}
              disabled={loading || exporting || filteredData.length === 0}
            >
              {exporting ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4 mr-2" />
              )}
              Export Excel
            </Button>
          </div>
        </div>

        <Separator />

        {/* Offline companies notice */}
        {offlineCompanies.length > 0 && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 text-amber-800 dark:text-amber-300 text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Some companies could not be reached: </span>
              {offlineCompanies.map((c) => c.companyName).join(", ")}
            </div>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="shadow-sm border border-gray-200 dark:border-gray-800">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium">Total Employees</p>
                <p className="text-2xl font-bold mt-1">{stats.total.toLocaleString()}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Active: {stats.activeCount} • Inactive: {stats.inactiveCount}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
                <Users className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm border border-gray-200 dark:border-gray-800">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium">Total Monthly Salary</p>
                <p className="text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">
                  {formatPhp(stats.totalMonthly)}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
                <Wallet className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm border border-gray-200 dark:border-gray-800">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium">Average Monthly Salary</p>
                <p className="text-2xl font-bold mt-1">{formatPhp(stats.avgMonthly)}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
                <TrendingUp className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm border border-gray-200 dark:border-gray-800">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium">Payment Distribution</p>
                <p className="text-2xl font-bold mt-1">
                  {stats.bankCount} / {stats.cashCount}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Bank / Cash</p>
              </div>
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400">
                <CreditCard className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Main Card */}
        <Card className="shadow-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          <CardContent className="p-6 space-y-5">
            {/* Filters */}
            <div className="flex flex-wrap gap-3 items-center">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Search employee, company, department, or position..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 w-full"
                />
              </div>

              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 w-full sm:w-[230px] justify-between font-normal"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Building2 className="w-4 h-4 text-muted-foreground shrink-0" />
                      <span className="truncate">
                        {selectedCompanies.length === 0
                          ? `All Companies (${companies.length})`
                          : selectedCompanies.length === 1
                            ? companies.find((c) => c.id === selectedCompanies[0])?.name ||
                              "1 Company"
                            : `${selectedCompanies.length} Companies Selected`}
                      </span>
                    </span>
                    <ChevronDown className="w-4 h-4 opacity-50 shrink-0 ml-2" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[260px] p-2" align="start">
                  <div className="flex items-center justify-between px-2 py-1.5 border-b mb-1">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Filter Companies
                    </span>
                    <div className="flex gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        onClick={() => {
                          setSelectedCompanies(companies.map((c) => c.id));
                          setDepartmentFilter("all");
                        }}
                      >
                        All
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        onClick={() => {
                          setSelectedCompanies([]);
                          setDepartmentFilter("all");
                        }}
                      >
                        Reset
                      </Button>
                    </div>
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {companies.map((c) => {
                      const isChecked = selectedCompanies.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleCompany(c.id)}
                          className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-xs text-left transition-colors ${
                            isChecked
                              ? "bg-primary/10 text-primary font-medium"
                              : "hover:bg-muted text-foreground"
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              isChecked
                                ? "bg-primary border-primary text-primary-foreground"
                                : "border-muted-foreground/40"
                            }`}
                          >
                            {isChecked && <Check className="w-3 h-3" />}
                          </span>
                          <span className="truncate">{c.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>

              <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
                <SelectTrigger className="w-full sm:w-[190px]">
                  <Filter className="w-4 h-4 mr-2 text-muted-foreground shrink-0" />
                  <SelectValue placeholder="Department" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Departments</SelectItem>
                  {departments.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={paymentFilter} onValueChange={setPaymentFilter}>
                <SelectTrigger className="w-full sm:w-[140px]">
                  <SelectValue placeholder="Payment" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Payments</SelectItem>
                  <SelectItem value="BANK">Bank</SelectItem>
                  <SelectItem value="CASH">Cash</SelectItem>
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant={showInactive ? "default" : "outline"}
                size="sm"
                onClick={() => setShowInactive((v) => !v)}
                className="h-9 gap-1.5"
              >
                <UserX className="w-4 h-4" />
                {showInactive ? "Showing Inactive" : "Show Inactive"}
              </Button>

              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearFilters}
                  className="text-xs h-9 text-muted-foreground"
                >
                  <X className="w-3.5 h-3.5 mr-1" />
                  Clear
                </Button>
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Showing <span className="font-semibold text-foreground">{filteredData.length}</span>{" "}
                employee{filteredData.length === 1 ? "" : "s"}
              </span>
              <span>
                Total Monthly:{" "}
                <span className="font-semibold text-foreground">{formatPhp(stats.totalMonthly)}</span>
              </span>
            </div>

            {/* Table */}
            <div className="border rounded-lg overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50/50 dark:bg-gray-800/50 text-gray-500 dark:text-gray-400 border-b">
                  <tr>
                    <th className="px-4 py-3 font-medium">Company</th>
                    <th className="px-4 py-3 font-medium">Employee</th>
                    <th className="px-4 py-3 font-medium">Department</th>
                    <th className="px-4 py-3 font-medium">Position</th>
                    <th className="px-4 py-3 font-medium">Date of Hire</th>
                    <th className="px-4 py-3 font-medium text-center">Status</th>
                    <th className="px-4 py-3 font-medium text-center">Payment</th>
                    <th className="px-4 py-3 font-medium text-right">Daily Rate</th>
                    <th className="px-4 py-3 font-medium text-right">Semi-Monthly</th>
                    <th className="px-4 py-3 font-medium text-right">Monthly Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {loading ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">
                        <div className="flex justify-center items-center gap-2">
                          <Loader2 className="w-5 h-5 animate-spin" />
                          Fetching employee salaries across all companies...
                        </div>
                      </td>
                    </tr>
                  ) : filteredData.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">
                        No employees found matching your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredData.map((row) => (
                      <tr
                        key={row.row_key}
                        className="hover:bg-gray-50/50 dark:hover:bg-gray-800/20 transition-colors"
                      >
                        <td className="px-4 py-3">
                          <Badge variant="outline" className="font-medium whitespace-nowrap">
                            {row.company_name}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-medium whitespace-nowrap">
                          {row.employee_name}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                          {row.department_name}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground text-xs whitespace-nowrap">
                          {row.position}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground text-xs whitespace-nowrap">
                          {safeFormatDate(row.date_of_hire)}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          {row.is_active ? (
                            <span className="px-2 py-0.5 bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-400 rounded-full text-xs font-medium">
                              Active
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400 rounded-full text-xs font-medium">
                              Inactive
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <Badge
                            variant="secondary"
                            className={`text-[11px] ${
                              row.payment_method === "BANK"
                                ? "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                                : "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                            }`}
                          >
                            {row.payment_method}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs whitespace-nowrap">
                          {formatPhp(row.daily_rate)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs whitespace-nowrap">
                          {formatPhp(row.semi_monthly_rate)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-xs whitespace-nowrap">
                          {formatPhp(row.monthly_rate)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
