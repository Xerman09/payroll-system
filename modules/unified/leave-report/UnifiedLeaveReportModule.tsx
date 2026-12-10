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
  CalendarDays,
  CheckCircle2,
  Clock,
  FileText,
  AlertTriangle,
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

type UnifiedLeaveRow = {
  row_key: string;
  company_id: string;
  company_name: string;
  leave_id: number;
  user_id: number;
  employee_name: string;
  department_name: string;
  leave_type: string;
  leave_start: string;
  leave_end: string;
  total_days: number;
  reason: string;
  remarks: string;
  status: string;
  filed_at: string;
  is_paid: boolean;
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

function toIsoDateOnly(value?: string | null): string {
  if (!value) return "";
  const m = String(value).trim().match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const d = new Date(value);
  if (!isValid(d)) return "";
  return format(d, "yyyy-MM-dd");
}

export default function UnifiedLeaveReportModule() {
  const [data, setData] = useState<UnifiedLeaveRow[]>([]);
  const [companyStatuses, setCompanyStatuses] = useState<CompanyStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [leaveTypeFilter, setLeaveTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [paidFilter, setPaidFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const toggleCompany = (id: string) => {
    setSelectedCompanies((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id],
    );
    setDepartmentFilter("all");
  };

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/unified/leave-report", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to fetch unified leave report");

      setData(Array.isArray(json.data) ? json.data : []);
      setCompanyStatuses(Array.isArray(json.meta?.companyStatuses) ? json.meta.companyStatuses : []);
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : "Error loading unified leave report");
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
      if (d.department_name && d.department_name !== "Unknown Dept") {
        depts.add(d.department_name);
      }
    });
    return Array.from(depts).sort();
  }, [data, selectedCompanies]);

  const leaveTypes = useMemo(() => {
    const types = new Set<string>();
    data.forEach((d) => {
      if (d.leave_type && d.leave_type !== "Unknown") {
        types.add(d.leave_type);
      }
    });
    return Array.from(types).sort((a, b) => a.localeCompare(b));
  }, [data]);

  const offlineCompanies = useMemo(
    () => companyStatuses.filter((c) => !c.ok),
    [companyStatuses],
  );

  const filteredData = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return data.filter((item) => {
      const matchSearch =
        !q ||
        item.employee_name.toLowerCase().includes(q) ||
        item.company_name.toLowerCase().includes(q) ||
        item.department_name.toLowerCase().includes(q) ||
        (item.reason && item.reason.toLowerCase().includes(q)) ||
        (item.remarks && item.remarks.toLowerCase().includes(q));

      const matchCompany =
        selectedCompanies.length === 0 || selectedCompanies.includes(item.company_id);
      const matchDept = departmentFilter === "all" || item.department_name === departmentFilter;
      const matchType =
        leaveTypeFilter === "all" ||
        item.leave_type.toLowerCase() === leaveTypeFilter.toLowerCase();
      const matchStatus =
        statusFilter === "all" || item.status.toLowerCase() === statusFilter.toLowerCase();
      const matchPaid =
        paidFilter === "all" ||
        (paidFilter === "paid" && item.is_paid) ||
        (paidFilter === "unpaid" && !item.is_paid);

      let matchDate = true;
      if (dateFrom || dateTo) {
        const sIso = toIsoDateOnly(item.leave_start);
        const eIso = toIsoDateOnly(item.leave_end) || sIso;
        if (dateFrom && eIso && eIso < dateFrom) matchDate = false;
        if (dateTo && sIso && sIso > dateTo) matchDate = false;
        if (!sIso && !eIso) matchDate = false;
      }

      return (
        matchSearch &&
        matchCompany &&
        matchDept &&
        matchType &&
        matchStatus &&
        matchPaid &&
        matchDate
      );
    });
  }, [
    data,
    searchTerm,
    selectedCompanies,
    departmentFilter,
    leaveTypeFilter,
    statusFilter,
    paidFilter,
    dateFrom,
    dateTo,
  ]);

  const stats = useMemo(() => {
    let approved = 0;
    let pending = 0;
    let totalDays = 0;
    let paidDays = 0;

    for (const r of filteredData) {
      const st = r.status.toLowerCase();
      if (st === "approved") approved++;
      else if (st === "pending") pending++;
      const days = Number(r.total_days || 0);
      totalDays += days;
      if (r.is_paid) paidDays += days;
    }

    return {
      total: filteredData.length,
      approved,
      pending,
      totalDays,
      paidDays,
      unpaidDays: Math.max(0, totalDays - paidDays),
    };
  }, [filteredData]);

  const hasActiveFilters =
    searchTerm !== "" ||
    selectedCompanies.length > 0 ||
    departmentFilter !== "all" ||
    leaveTypeFilter !== "all" ||
    statusFilter !== "all" ||
    paidFilter !== "all" ||
    dateFrom !== "" ||
    dateTo !== "";

  const handleClearFilters = () => {
    setSearchTerm("");
    setSelectedCompanies([]);
    setDepartmentFilter("all");
    setLeaveTypeFilter("all");
    setStatusFilter("all");
    setPaidFilter("all");
    setDateFrom("");
    setDateTo("");
  };

  const handleExportExcel = async () => {
    if (filteredData.length === 0) {
      toast.error("No leave records to export.");
      return;
    }

    setExporting(true);
    try {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Unified Leave Report", {
        views: [{ state: "frozen", ySplit: 4 }],
      });

      // Title banner
      ws.mergeCells("A1:K1");
      const titleCell = ws.getCell("A1");
      titleCell.value = "UNIFIED LEAVE REPORT (ALL COMPANIES)";
      titleCell.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
      titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E40AF" } };
      titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      ws.getRow(1).height = 28;

      // Subtitle
      ws.mergeCells("A2:K2");
      const subCell = ws.getCell("A2");
      const dateScope =
        dateFrom || dateTo
          ? `${dateFrom ? safeFormatDate(dateFrom) : "Start"} – ${dateTo ? safeFormatDate(dateTo) : "Present"}`
          : "All Dates";
      subCell.value = `Generated: ${format(new Date(), "MMM dd, yyyy h:mm a")}  |  Date Range: ${dateScope}  |  Records: ${filteredData.length}`;
      subCell.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF475569" } };
      subCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      ws.getRow(2).height = 20;

      ws.getRow(3).height = 8;

      const headers = [
        "Company",
        "Employee",
        "Department",
        "Leave Type",
        "Pay Status",
        "Leave Start",
        "Leave End",
        "Total Days",
        "Status",
        "Reason",
        "Filed On",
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

      filteredData.forEach((r, idx) => {
        const row = ws.addRow([
          r.company_name,
          r.employee_name,
          r.department_name,
          r.leave_type ? r.leave_type.charAt(0).toUpperCase() + r.leave_type.slice(1) : "Unknown",
          r.is_paid ? "Paid" : "Unpaid",
          safeFormatDate(r.leave_start),
          safeFormatDate(r.leave_end),
          Number(r.total_days || 0),
          r.status ? r.status.charAt(0).toUpperCase() + r.status.slice(1) : "Pending",
          r.reason || r.remarks || "—",
          safeFormatDate(r.filed_at),
        ]);
        row.height = 20;

        row.eachCell((cell, colNumber) => {
          cell.font = { name: "Calibri", size: 10, color: { argb: "FF0F172A" } };
          if (idx % 2 === 1) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
          }
          cell.alignment = {
            vertical: "middle",
            horizontal: colNumber === 8 || colNumber === 5 || colNumber === 9 ? "center" : "left",
          };
          cell.border = {
            bottom: { style: "hair", color: { argb: "FFE2E8F0" } },
            left: { style: "hair", color: { argb: "FFE2E8F0" } },
            right: { style: "hair", color: { argb: "FFE2E8F0" } },
          };
        });
      });

      ws.columns = [
        { width: 24 },
        { width: 28 },
        { width: 22 },
        { width: 16 },
        { width: 12 },
        { width: 15 },
        { width: 15 },
        { width: 12 },
        { width: 13 },
        { width: 34 },
        { width: 15 },
      ];

      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Unified_Leave_Report_${format(new Date(), "yyyy-MM-dd")}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Unified Leave Report exported to Excel.");
    } catch (err) {
      console.error(err);
      toast.error("Failed to export Excel file.");
    } finally {
      setExporting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status?.toLowerCase()) {
      case "approved":
        return (
          <span className="px-2.5 py-1 bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-400 rounded-full text-xs font-medium">
            Approved
          </span>
        );
      case "rejected":
        return (
          <span className="px-2.5 py-1 bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-400 rounded-full text-xs font-medium">
            Rejected
          </span>
        );
      case "cancelled":
        return (
          <span className="px-2.5 py-1 bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 rounded-full text-xs font-medium">
            Cancelled
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400 rounded-full text-xs font-medium">
            Pending
          </span>
        );
    }
  };

  const getLeaveTypeBadge = (type: string, isPaid: boolean) => {
    const typeLabel = type ? type.charAt(0).toUpperCase() + type.slice(1) : "Unknown";
    return (
      <div className="flex flex-col gap-0.5">
        <span className="font-medium text-sm">{typeLabel}</span>
        <span
          className={`text-xs font-medium ${
            isPaid ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"
          }`}
        >
          {isPaid ? "Paid" : "Unpaid"}
        </span>
      </div>
    );
  };

  return (
    <DashboardLayout>
      <div className="p-6 max-w-[1440px] mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-gray-100">
              Unified Leave Report
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Consolidated employee leave requests across all companies and departments.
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
                <p className="text-xs text-muted-foreground font-medium">Total Leave Requests</p>
                <p className="text-2xl font-bold mt-1">{stats.total.toLocaleString()}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
                <FileText className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm border border-gray-200 dark:border-gray-800">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium">Approved</p>
                <p className="text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">
                  {stats.approved.toLocaleString()}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm border border-gray-200 dark:border-gray-800">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium">Pending</p>
                <p className="text-2xl font-bold mt-1 text-amber-600 dark:text-amber-400">
                  {stats.pending.toLocaleString()}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400">
                <Clock className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm border border-gray-200 dark:border-gray-800">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium">Total Leave Days</p>
                <p className="text-2xl font-bold mt-1">
                  {Number.isInteger(stats.totalDays)
                    ? stats.totalDays.toLocaleString()
                    : stats.totalDays.toFixed(1)}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Paid: {stats.paidDays} • Unpaid: {stats.unpaidDays}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
                <CalendarDays className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Main Card */}
        <Card className="shadow-sm border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          <CardContent className="p-6 space-y-5">
            {/* Filters */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-3 items-center">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Search employee, company, department, or reason..."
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

                <Select value={leaveTypeFilter} onValueChange={setLeaveTypeFilter}>
                  <SelectTrigger className="w-full sm:w-[160px]">
                    <SelectValue placeholder="Leave Type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Leave Types</SelectItem>
                    {leaveTypes.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t.charAt(0).toUpperCase() + t.slice(1)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-full sm:w-[140px]">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="rejected">Rejected</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={paidFilter} onValueChange={setPaidFilter}>
                  <SelectTrigger className="w-full sm:w-[130px]">
                    <SelectValue placeholder="Pay Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Paid & Unpaid</SelectItem>
                    <SelectItem value="paid">Paid Only</SelectItem>
                    <SelectItem value="unpaid">Unpaid Only</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground font-medium">Leave Date From:</span>
                  <Input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="w-[160px] h-9 text-xs"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground font-medium">To:</span>
                  <Input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="w-[160px] h-9 text-xs"
                  />
                </div>
                {hasActiveFilters && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleClearFilters}
                    className="text-xs h-9 text-muted-foreground"
                  >
                    <X className="w-3.5 h-3.5 mr-1" />
                    Clear Filters
                  </Button>
                )}
                <div className="ml-auto text-xs text-muted-foreground">
                  Showing <span className="font-semibold text-foreground">{filteredData.length}</span>{" "}
                  of {data.length} records
                </div>
              </div>
            </div>

            {/* Table */}
            <div className="border rounded-lg overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-gray-50/50 dark:bg-gray-800/50 text-gray-500 dark:text-gray-400 border-b">
                  <tr>
                    <th className="px-4 py-3 font-medium">Company</th>
                    <th className="px-4 py-3 font-medium">Employee</th>
                    <th className="px-4 py-3 font-medium">Department</th>
                    <th className="px-4 py-3 font-medium">Leave Type</th>
                    <th className="px-4 py-3 font-medium">Dates</th>
                    <th className="px-4 py-3 font-medium text-center">Days</th>
                    <th className="px-4 py-3 font-medium">Reason</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Filed On</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                        <div className="flex justify-center items-center gap-2">
                          <Loader2 className="w-5 h-5 animate-spin" />
                          Fetching leave records across all companies...
                        </div>
                      </td>
                    </tr>
                  ) : filteredData.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                        No leave requests found matching your filters.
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
                        <td className="px-4 py-3 whitespace-nowrap">
                          {getLeaveTypeBadge(row.leave_type, row.is_paid)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex flex-col text-xs">
                            <span>Start: {safeFormatDate(row.leave_start)}</span>
                            <span>End: {safeFormatDate(row.leave_end)}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center font-medium">{row.total_days}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground max-w-[220px] truncate" title={row.reason || row.remarks || ""}>
                          {row.reason || row.remarks || "—"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{getStatusBadge(row.status)}</td>
                        <td className="px-4 py-3 text-muted-foreground text-xs whitespace-nowrap">
                          {safeFormatDate(row.filed_at)}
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
