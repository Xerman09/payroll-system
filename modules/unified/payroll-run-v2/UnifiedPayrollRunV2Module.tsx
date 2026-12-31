"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  Building2,
  Calculator,
  ChevronLeft,
  ChevronRight,
  PhilippinePeso,
  RefreshCw,
  Search,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type {
  PayrollRunV2EmployeeRow,
  PayrollRunV2EmployeesResponse,
} from "@/app/api/unified/payroll-run-v2/route";

function formatPeso(amount: number): string {
  const n = Number.isFinite(amount) ? amount : 0;
  return `₱${n.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateSafe(dateStr?: string | null, pattern = "MMM dd, yyyy • hh:mm a"): string {
  if (!dateStr) return "—";
  try {
    const parsed = parseISO(String(dateStr));
    if (isValid(parsed)) return format(parsed, pattern);
    const fallback = new Date(String(dateStr));
    if (isValid(fallback)) return format(fallback, pattern);
    return "—";
  } catch {
    return "—";
  }
}

const PAGE_SIZE = 50;

export default function UnifiedPayrollRunV2Module() {
  const [data, setData] = useState<PayrollRunV2EmployeesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const loadEmployees = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      const res = await fetch("/api/unified/payroll-run-v2", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load overall employee list");
      }
      setData(json as PayrollRunV2EmployeesResponse);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load employees");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadEmployees(false);
  }, [loadEmployees]);

  const rows: PayrollRunV2EmployeeRow[] = useMemo(() => data?.rows ?? [], [data?.rows]);
  const companies = useMemo(() => data?.companies ?? [], [data?.companies]);
  const summary = data?.summary;

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.employee_name.toLowerCase().includes(q) ||
        r.company_name.toLowerCase().includes(q) ||
        r.department_name.toLowerCase().includes(q) ||
        r.position.toLowerCase().includes(q)
    );
  }, [rows, search]);

  const filteredMonthlyTotal = useMemo(
    () =>
      Math.round(filteredRows.reduce((sum, r) => sum + r.monthly_salary, 0) * 100) / 100,
    [filteredRows]
  );

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRows.slice(start, start + PAGE_SIZE);
  }, [filteredRows, safePage]);

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  return (
    <DashboardLayout>
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                  Payroll Run V2
                </h1>
                <Badge variant="secondary" className="text-[11px] font-semibold">
                  Overall Run
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Consolidated overall employee payroll list across all connected companies and payroll departments.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data?.generated_at && (
              <span className="text-xs text-muted-foreground mr-1">
                Synced {formatDateSafe(data.generated_at)}
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5"
              disabled={loading || refreshing}
              onClick={() => void loadEmployees(true)}
            >
              <RefreshCw className={cn("h-4 w-4", (loading || refreshing) && "animate-spin")} />
              Refresh
            </Button>
          </div>
        </div>

        <Separator />

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card className="rounded-2xl border shadow-xs">
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Total Employees
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600">
                  <Users className="h-4 w-4" />
                </div>
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-8 w-24" />
              ) : (
                <div className="mt-2 text-2xl font-bold tracking-tight">
                  {(summary?.total_employees ?? 0).toLocaleString()}
                </div>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                Active payroll employees across all companies
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border shadow-xs">
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Connected Companies
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600">
                  <Building2 className="h-4 w-4" />
                </div>
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-8 w-20" />
              ) : (
                <div className="mt-2 text-2xl font-bold tracking-tight">
                  {summary?.online_companies ?? 0} / {summary?.total_companies ?? 0}
                </div>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                Automatically included in overall run
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border shadow-xs">
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Total Monthly Salary
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <PhilippinePeso className="h-4 w-4" />
                </div>
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-8 w-36" />
              ) : (
                <div className="mt-2 text-2xl font-bold tracking-tight tabular-nums">
                  {formatPeso(summary?.total_monthly_salary ?? 0)}
                </div>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                Combined monthly base across all entities
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Connected Companies Status Pills */}
        {!loading && companies.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {companies.map((c) => (
              <Badge
                key={c.company_id}
                variant="outline"
                className={cn(
                  "gap-1.5 px-2.5 py-1 text-xs font-medium",
                  !c.ok && "border-destructive/40 text-destructive bg-destructive/5"
                )}
                title={c.error || `${c.company_name}: ${c.employee_count} employees`}
              >
                {c.ok ? (
                  <Wifi className="h-3 w-3 text-emerald-500" />
                ) : (
                  <WifiOff className="h-3 w-3 text-destructive" />
                )}
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: c.company_color }}
                />
                <span>{c.company_name}</span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  ({c.ok ? c.employee_count : "offline"})
                </span>
              </Badge>
            ))}
          </div>
        )}

        {/* Overall Employee List Table */}
        <Card className="rounded-2xl border shadow-xs">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4">
            <div>
              <CardTitle className="text-base font-semibold">Employee List</CardTitle>
              <CardDescription>
                Showing{" "}
                <span className="font-semibold text-foreground">
                  {filteredRows.length.toLocaleString()}
                </span>{" "}
                {filteredRows.length === 1 ? "employee" : "employees"} sorted by Last Name, First Name, Middle Name.
              </CardDescription>
            </div>

            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search name, company, department, position..."
                value={search}
                onChange={(e) => handleSearchChange(e.target.value)}
                className="pl-9 h-9"
              />
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="rounded-xl border overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/40">
                  <TableRow>
                    <TableHead className="w-14">#</TableHead>
                    <TableHead className="min-w-[240px]">Employee Name</TableHead>
                    <TableHead className="min-w-[190px]">Company</TableHead>
                    <TableHead className="min-w-[170px]">Department</TableHead>
                    <TableHead className="min-w-[170px]">Position</TableHead>
                    <TableHead className="min-w-[150px] text-right">Monthly Salary</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    Array.from({ length: 10 }).map((_, idx) => (
                      <TableRow key={idx}>
                        <TableCell><Skeleton className="h-4 w-8" /></TableCell>
                        <TableCell><Skeleton className="h-4 w-44" /></TableCell>
                        <TableCell><Skeleton className="h-4 w-36" /></TableCell>
                        <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                        <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                        <TableCell className="text-right"><Skeleton className="h-4 w-24 ml-auto" /></TableCell>
                      </TableRow>
                    ))
                  ) : paginatedRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                        {search.trim()
                          ? "No employees match your search."
                          : "No active employees found across connected companies."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginatedRows.map((row, index) => (
                      <TableRow key={row.row_key}>
                        <TableCell className="text-xs text-muted-foreground tabular-nums">
                          {(safePage - 1) * PAGE_SIZE + index + 1}
                        </TableCell>
                        <TableCell className="font-semibold text-foreground">
                          {row.employee_name}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: row.company_color }}
                            />
                            <span className="text-sm text-foreground">{row.company_name}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {row.department_name}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {row.position}
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums">
                          {row.monthly_salary > 0 ? (
                            formatPeso(row.monthly_salary)
                          ) : (
                            <span className="text-xs font-normal text-muted-foreground">₱0.00</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Footer Totals & Pagination */}
            {!loading && filteredRows.length > 0 && (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pt-1">
                <div className="text-xs text-muted-foreground">
                  Showing{" "}
                  <span className="font-semibold text-foreground">
                    {(safePage - 1) * PAGE_SIZE + 1}–
                    {Math.min(safePage * PAGE_SIZE, filteredRows.length)}
                  </span>{" "}
                  of{" "}
                  <span className="font-semibold text-foreground">
                    {filteredRows.length.toLocaleString()}
                  </span>{" "}
                  • Filtered Monthly Total:{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {formatPeso(filteredMonthlyTotal)}
                  </span>
                </div>

                {totalPages > 1 && (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Prev
                    </Button>
                    <span className="text-xs text-muted-foreground px-2 tabular-nums">
                      Page {safePage} of {totalPages}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
