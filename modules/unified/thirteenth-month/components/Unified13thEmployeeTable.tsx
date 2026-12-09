// modules/unified/thirteenth-month/components/Unified13thEmployeeTable.tsx
"use client";

import React, { useState, useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Search,
  Building2,
  ArrowUpDown,
  Eye,
  CreditCard,
  Banknote,
  Download,
  FileSpreadsheet,
} from "lucide-react";
import type { Company13thSummary, Unified13thEmployeeRow, Unified13thMode } from "../types";

interface Unified13thEmployeeTableProps {
  employees: Unified13thEmployeeRow[];
  companies: Company13thSummary[];
  mode: Unified13thMode;
  selectedCompany: string;
  onSelectedCompanyChange: (companyId: string) => void;
  onOpenEmployee: (emp: Unified13thEmployeeRow) => void;
  onExportEmployeesCsv: (filtered: Unified13thEmployeeRow[]) => void;
  onExportEmployeesExcel: (filtered: Unified13thEmployeeRow[]) => void;
}

function peso(v: number): string {
  return `₱${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function Unified13thEmployeeTable({
  employees,
  companies,
  mode,
  selectedCompany,
  onSelectedCompanyChange,
  onOpenEmployee,
  onExportEmployeesCsv,
  onExportEmployeesExcel,
}: Unified13thEmployeeTableProps) {
  const [search, setSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState<"ALL" | "BANK" | "CASH">("ALL");
  const [sortBy, setSortBy] = useState<"name" | "company" | "salary" | "basis" | "payout">("payout");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  const filtered = useMemo(() => {
    return employees.filter((e) => {
      if (selectedCompany !== "ALL" && e.company_id !== selectedCompany) return false;
      if (paymentFilter !== "ALL" && e.payment_method !== paymentFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const match =
          e.employee_name.toLowerCase().includes(q) ||
          e.company_name.toLowerCase().includes(q) ||
          e.department_name.toLowerCase().includes(q) ||
          String(e.user_id).includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [employees, selectedCompany, paymentFilter, search]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortBy === "name") cmp = a.employee_name.localeCompare(b.employee_name);
      else if (sortBy === "company") cmp = a.company_name.localeCompare(b.company_name);
      else if (sortBy === "salary") cmp = a.monthly_salary - b.monthly_salary;
      else if (sortBy === "basis")
        cmp =
          mode === "BASIC"
            ? a.total_basic_earned - b.total_basic_earned
            : a.total_days_worked - b.total_days_worked;
      else cmp = a.net_13th_month - b.net_13th_month;
      return sortOrder === "asc" ? cmp : -cmp;
    });
  }, [filtered, sortBy, sortOrder, mode]);

  const toggleSort = (col: "name" | "company" | "salary" | "basis" | "payout") => {
    if (sortBy === col) setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    else {
      setSortBy(col);
      setSortOrder("desc");
    }
  };

  const filteredNet = sorted.reduce((s, e) => s + e.net_13th_month, 0);

  return (
    <Card className="p-5 sm:p-6 rounded-2xl border-border/70 bg-card/80 shadow-sm space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 text-xs">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee, ID, department, or company..."
            className="pl-9 h-9 rounded-xl text-xs bg-background"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Company dropdown */}
          <div className="flex items-center gap-1.5 bg-background border border-border/70 rounded-xl px-2.5 h-9">
            <Building2 className="w-3.5 h-3.5 text-muted-foreground" />
            <select
              value={selectedCompany}
              onChange={(e) => onSelectedCompanyChange(e.target.value)}
              className="bg-transparent text-xs outline-none cursor-pointer"
            >
              <option value="ALL">All Companies ({companies.length})</option>
              {companies.map((c) => (
                <option key={c.company_id} value={c.company_id}>
                  {c.company_name} ({c.displayed_employees})
                </option>
              ))}
            </select>
          </div>

          {/* Payment toggle */}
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

          <Button
            variant="outline"
            size="sm"
            onClick={() => onExportEmployeesExcel(sorted)}
            className="h-9 rounded-xl text-xs gap-1.5 border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel ({sorted.length})
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => onExportEmployeesCsv(sorted)}
            className="h-9 rounded-xl text-xs gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV ({sorted.length})
          </Button>
        </div>
      </div>

      {/* Subtotals */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground px-1">
        <span>
          Showing <b className="text-foreground">{sorted.length}</b> of{" "}
          <b className="text-foreground">{employees.length}</b> employees
        </span>
        <span className="font-mono">
          Filtered Net Total:{" "}
          <b className="text-emerald-600 dark:text-emerald-400">{peso(filteredNet)}</b>
        </span>
      </div>

      {/* Table */}
      <div className="border border-border/60 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border/70 bg-muted/50 text-muted-foreground font-semibold">
                <th className="py-3 px-4 text-left">
                  <button
                    type="button"
                    onClick={() => toggleSort("company")}
                    className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                  >
                    Company <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-left">
                  <button
                    type="button"
                    onClick={() => toggleSort("name")}
                    className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                  >
                    Employee <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("salary")}
                    className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                  >
                    Monthly Rate <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("basis")}
                    className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                  >
                    {mode === "BASIC" ? "Total Basic Earned" : "Days Worked"}{" "}
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 text-right">Gross 13th</th>
                <th className="py-3 px-3 text-right">Tax</th>
                <th className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("payout")}
                    className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                  >
                    Net 13th Pay <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">Sheet</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {sorted.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-muted-foreground italic">
                    No matching employee records found.
                  </td>
                </tr>
              ) : (
                sorted.map((emp) => (
                  <tr
                    key={emp.row_key}
                    className="hover:bg-muted/25 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <Badge
                        variant="outline"
                        className="text-[10px] font-medium gap-1.5 px-2 py-0.5"
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: emp.company_color }}
                        />
                        {emp.company_name}
                      </Badge>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-foreground flex items-center gap-1.5 flex-wrap">
                        <span>{emp.employee_name}</span>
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
                      <div className="text-[10px] text-muted-foreground flex items-center gap-1.5">
                        <span>{emp.department_name}</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-0.5">
                          {emp.payment_method === "BANK" ? (
                            <CreditCard className="w-3 h-3 text-sky-500" />
                          ) : (
                            <Banknote className="w-3 h-3 text-emerald-500" />
                          )}
                          {emp.payment_method}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-muted-foreground">
                      {peso(emp.monthly_salary)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                      {mode === "BASIC"
                        ? peso(emp.total_basic_earned)
                        : `${emp.total_days_worked.toFixed(2)} days`}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-foreground">
                      {peso(emp.computed_13th_month)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-rose-600 dark:text-rose-400">
                      {emp.tax_withheld > 0 ? peso(emp.tax_withheld) : "—"}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {peso(emp.net_13th_month)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onOpenEmployee(emp)}
                        className="h-7 px-2.5 rounded-lg text-[11px] gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Card>
  );
}
