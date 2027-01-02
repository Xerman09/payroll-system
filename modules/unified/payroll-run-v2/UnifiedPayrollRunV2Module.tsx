"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  Building2,
  Calculator,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  PauseCircle,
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
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { getLoggedUser } from "@/lib/auth";
import type {
  PayrollRunV2CutoffOption,
  PayrollRunV2EmployeeRow,
  PayrollRunV2EmployeesResponse,
} from "@/app/api/unified/payroll-run-v2/route";
import { EmployeeDetailsSheet } from "@/modules/payroll-run/components/EmployeeDetailsSheet";
import type { PayrollComputedLine } from "@/modules/payroll-run/types";

function formatPeso(amount: number): string {
  const n = Number.isFinite(amount) ? amount : 0;
  return `₱${n.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateSafe(dateStr?: string | null, pattern = "MMM dd, yyyy"): string {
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

function formatCutoffType(cutoffType?: string | null): string {
  const upper = String(cutoffType || "").toUpperCase();
  if (upper === "FIRST") return "1st Cutoff";
  if (upper === "SECOND") return "2nd Cutoff";
  return cutoffType ? String(cutoffType) : "";
}

function formatCutoffLabel(c: PayrollRunV2CutoffOption): string {
  const startLabel = formatDateSafe(c.start_date, "MMM dd");
  const endLabel = formatDateSafe(c.end_date, "MMM dd, yyyy");
  const typeLabel = formatCutoffType(c.cutoff_type);
  return typeLabel ? `${startLabel} – ${endLabel} (${typeLabel})` : `${startLabel} – ${endLabel}`;
}

function toComputedLine(
  row: PayrollRunV2EmployeeRow,
  cutoff: PayrollRunV2CutoffOption | null
): PayrollComputedLine {
  const hourlyRate = row.hourly_rate ?? Math.round((row.daily_rate / 8) * 100) / 100;
  return {
    user_id: row.user_id,
    employee_name: row.employee_name,
    first_name: row.first_name,
    last_name: row.last_name,
    position: row.position,
    department_name: `${row.company_name} • ${row.department_name}`,
    daily_rate: row.daily_rate,
    basic_daily_rate: row.daily_rate,
    hourly_rate: hourlyRate,
    monthly_rate: row.monthly_salary,
    total_days_worked: 0,
    total_work_minutes: 0,
    total_hours_worked: 0,
    late_minutes: 0,
    undertime_minutes: 0,
    overtime_minutes: 0,
    night_diff_minutes: 0,
    basic_pay: 0,
    ot_amount: 0,
    leave_amount: 0,
    holiday: 0,
    holiday_pay: 0,
    holiday_days: 0,
    rest_day_amount: 0,
    night_diff_amount: 0,
    allowance: 0,
    retro_pay: 0,
    manual_additions: 0,
    late_deduction: 0,
    undertime_deduction: 0,
    shortage_deduction: 0,
    benefit_sss: 0,
    benefit_philhealth: 0,
    benefit_pagibig: 0,
    loan_vale: 0,
    loan_car: 0,
    loan_coop: 0,
    loan_electronics: 0,
    loan_total: 0,
    benefit_loan_sss: 0,
    benefit_loan_pagibig: 0,
    benefit_loan_total: 0,
    dr_deduction: 0,
    other_deductions: 0,
    manual_deductions: 0,
    total_additions: 0,
    total_deductions: 0,
    gross_pay: 0,
    net_pay: 0,
    previous_net_pay: 0,
    variance_pct: null,
    variance_flag: false,
    on_hold: row.on_hold,
    is_card: row.payment_method === "BANK" ? 1 : 0,
    breakdown_json: {
      is_card: row.payment_method === "BANK" ? 1 : 0,
      rates: {
        wage_profile: {
          daily: row.daily_rate,
          hourly: hourlyRate,
          monthly: row.monthly_salary,
        },
        base_daily: row.daily_rate,
        base_hourly: hourlyRate,
      },
      earnings: {
        basic_pay: 0,
        ot_amount: 0,
        holiday_pay: 0,
        rest_day_amount: 0,
        night_diff_amount: 0,
        allowance_total: 0,
        manual_additions: 0,
        allowance_items: [],
        manual_addition_items: [],
      },
      deductions: {
        late_deduction: 0,
        undertime_deduction: 0,
        shortage_deduction: 0,
        dr_deduction: 0,
        other_deductions: 0,
        manual_deductions: 0,
        benefits: { sss: 0, philhealth: 0, pagibig: 0 },
        benefit_loans: { total: 0, items: [] },
        employee_loan_items: [],
        manual_deduction_items: [],
      },
      totals: {
        gross_pay: 0,
        total_deductions: 0,
        net_pay: 0,
      },
      cutoff: cutoff
        ? {
            start: cutoff.start_date,
            end: cutoff.end_date,
            type: cutoff.cutoff_type ?? undefined,
          }
        : undefined,
    },
  };
}

const PAGE_SIZE = 50;

export default function UnifiedPayrollRunV2Module() {
  const [data, setData] = useState<PayrollRunV2EmployeesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [selectedCutoffKey, setSelectedCutoffKey] = useState<string>("");
  const [cutoffPopoverOpen, setCutoffPopoverOpen] = useState(false);

  const [search, setSearch] = useState("");
  const [holdFilter, setHoldFilter] = useState<"ALL" | "INCLUDED" | "ON_HOLD">("ALL");
  const [page, setPage] = useState(1);

  // Hold dialog & per-row mutation state
  const [holdDialogTarget, setHoldDialogTarget] = useState<PayrollRunV2EmployeeRow | null>(null);
  const [holdReason, setHoldReason] = useState("");
  const [togglingRowKey, setTogglingRowKey] = useState<string | null>(null);

  // Employee details modal state
  const [activeDetailsRowKey, setActiveDetailsRowKey] = useState<string | null>(null);

  const loadData = useCallback(async (cutoffKey?: string | null, isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      const url = cutoffKey
        ? `/api/unified/payroll-run-v2?cutoff=${encodeURIComponent(cutoffKey)}`
        : "/api/unified/payroll-run-v2";

      const res = await fetch(url, { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load overall employee list");
      }
      const typed = json as PayrollRunV2EmployeesResponse;
      setData(typed);
      setSelectedCutoffKey(typed.selected_cutoff_key ?? "");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load employees");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData(null, false);
  }, [loadData]);

  const cutoffs = useMemo(() => data?.cutoffs ?? [], [data?.cutoffs]);
  const rows: PayrollRunV2EmployeeRow[] = useMemo(() => data?.rows ?? [], [data?.rows]);
  const companies = useMemo(() => data?.companies ?? [], [data?.companies]);

  const selectedCutoff = useMemo(
    () => cutoffs.find((c) => c.key === selectedCutoffKey) ?? null,
    [cutoffs, selectedCutoffKey]
  );

  const activeDetailsEmployee = useMemo(
    () => (activeDetailsRowKey ? rows.find((r) => r.row_key === activeDetailsRowKey) ?? null : null),
    [rows, activeDetailsRowKey]
  );

  const activeDetailsLine = useMemo(
    () => (activeDetailsEmployee ? toComputedLine(activeDetailsEmployee, selectedCutoff) : null),
    [activeDetailsEmployee, selectedCutoff]
  );

  const onHoldCount = useMemo(() => rows.filter((r) => r.on_hold).length, [rows]);
  const includedCount = rows.length - onHoldCount;

  const activeMonthlySalary = useMemo(
    () =>
      Math.round(
        rows.filter((r) => !r.on_hold).reduce((sum, r) => sum + r.monthly_salary, 0) * 100
      ) / 100,
    [rows]
  );

  const totalMonthlySalary = useMemo(
    () => Math.round(rows.reduce((sum, r) => sum + r.monthly_salary, 0) * 100) / 100,
    [rows]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (holdFilter === "INCLUDED" && r.on_hold) return false;
      if (holdFilter === "ON_HOLD" && !r.on_hold) return false;
      if (!q) return true;
      return (
        r.employee_name.toLowerCase().includes(q) ||
        r.company_name.toLowerCase().includes(q) ||
        r.department_name.toLowerCase().includes(q) ||
        r.position.toLowerCase().includes(q) ||
        (r.hold_reason || "").toLowerCase().includes(q)
      );
    });
  }, [rows, search, holdFilter]);

  const filteredMonthlyTotal = useMemo(
    () =>
      Math.round(
        filteredRows.filter((r) => !r.on_hold).reduce((sum, r) => sum + r.monthly_salary, 0) * 100
      ) / 100,
    [filteredRows]
  );

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRows.slice(start, start + PAGE_SIZE);
  }, [filteredRows, safePage]);

  const handleSelectCutoff = (cutoffKey: string) => {
    setCutoffPopoverOpen(false);
    if (cutoffKey === selectedCutoffKey) return;
    setSelectedCutoffKey(cutoffKey);
    setPage(1);
    void loadData(cutoffKey, true);
  };

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const handleFilterChange = (next: "ALL" | "INCLUDED" | "ON_HOLD") => {
    setHoldFilter(next);
    setPage(1);
  };

  const getCurrentActorName = (): string | undefined => {
    const logged = getLoggedUser() as {
      user_fname?: string;
      user_lname?: string;
      name?: string;
      email?: string;
    } | null;
    if (!logged) return undefined;
    const combined = [logged.user_fname, logged.user_lname].filter(Boolean).join(" ").trim();
    return combined || logged.name || logged.email || undefined;
  };

  const openHoldDialog = (row: PayrollRunV2EmployeeRow) => {
    if (!selectedCutoffKey) {
      toast.error("Please select a cutoff first before holding an employee.");
      return;
    }
    setHoldReason("");
    setHoldDialogTarget(row);
  };

  const persistHoldChange = async (
    row: PayrollRunV2EmployeeRow,
    onHold: boolean,
    reason?: string
  ) => {
    if (!selectedCutoffKey) {
      toast.error("Please select a cutoff first.");
      return;
    }

    setTogglingRowKey(row.row_key);
    try {
      const res = await fetch("/api/unified/payroll-run-v2/hold", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_id: row.company_id,
          user_id: row.user_id,
          cutoff_key: selectedCutoffKey,
          on_hold: onHold,
          reason: onHold ? (reason || "").trim() : undefined,
          held_by: onHold ? getCurrentActorName() : undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "Failed to update hold status");
      }

      setData((prev) => {
        if (!prev) return prev;
        const nextRows = prev.rows.map((r) =>
          r.row_key === row.row_key
            ? {
                ...r,
                on_hold: onHold,
                hold_reason: onHold ? json.hold?.reason ?? (reason || "").trim() : null,
                held_at: onHold ? json.hold?.held_at ?? new Date().toISOString() : null,
                held_by: onHold ? json.hold?.held_by ?? null : null,
              }
            : r
        );
        return { ...prev, rows: nextRows };
      });

      toast.success(
        onHold
          ? `${row.employee_name} placed on hold for this cutoff.`
          : `Hold removed for ${row.employee_name}.`
      );
      if (onHold) {
        setHoldDialogTarget(null);
        setHoldReason("");
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update hold status");
    } finally {
      setTogglingRowKey(null);
    }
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
                Synced {formatDateSafe(data.generated_at, "MMM dd, yyyy • hh:mm a")}
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5"
              disabled={loading || refreshing}
              onClick={() => void loadData(selectedCutoffKey || null, true)}
            >
              <RefreshCw className={cn("h-4 w-4", (loading || refreshing) && "animate-spin")} />
              Refresh
            </Button>
          </div>
        </div>

        <Separator />

        {/* Cutoff Selection Bar */}
        <Card className="rounded-2xl border shadow-xs">
          <CardContent className="p-4 sm:p-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-primary" />
                <span className="text-sm font-semibold text-foreground">Payroll Cutoff Period</span>
                {selectedCutoff?.payout_date && (
                  <Badge variant="outline" className="text-[11px] font-normal">
                    Payout: {formatDateSafe(selectedCutoff.payout_date, "MMM dd, yyyy")}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Select the cutoff period for this overall run. Employee holds are saved per cutoff.
              </p>
            </div>

            <div className="w-full md:w-[340px]">
              {loading && cutoffs.length === 0 ? (
                <Skeleton className="h-10 w-full rounded-xl" />
              ) : (
                <Popover open={cutoffPopoverOpen} onOpenChange={setCutoffPopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={loading || cutoffs.length === 0}
                      className={cn(
                        "h-10 w-full justify-between rounded-xl px-3 text-left font-normal",
                        !selectedCutoff && "text-muted-foreground"
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="truncate text-sm">
                          {selectedCutoff
                            ? formatCutoffLabel(selectedCutoff)
                            : "No cutoff configured"}
                        </span>
                      </span>
                      <ChevronDown className="h-4 w-4 shrink-0 opacity-60" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[340px] p-0" align="end">
                    <Command>
                      <CommandInput placeholder="Search cutoff period..." />
                      <CommandList>
                        <CommandEmpty>No cutoff found.</CommandEmpty>
                        <CommandGroup heading="Available Cutoffs">
                          {cutoffs.map((c) => {
                            const isSelected = c.key === selectedCutoffKey;
                            const label = formatCutoffLabel(c);
                            return (
                              <CommandItem
                                key={c.key}
                                value={`${label} ${c.start_date} ${c.end_date}`}
                                onSelect={() => handleSelectCutoff(c.key)}
                                className="flex items-start gap-2"
                              >
                                <span
                                  className={cn(
                                    "mt-0.5 inline-flex h-4 w-4 items-center justify-center rounded border",
                                    isSelected
                                      ? "bg-primary text-primary-foreground border-primary"
                                      : "bg-background"
                                  )}
                                >
                                  <Check
                                    className={cn(
                                      "h-3 w-3",
                                      isSelected ? "opacity-100" : "opacity-0"
                                    )}
                                  />
                                </span>
                                <div className="flex min-w-0 flex-1 flex-col">
                                  <span className="truncate text-sm font-medium">{label}</span>
                                  {c.payout_date && (
                                    <span className="text-[11px] text-muted-foreground">
                                      Payout: {formatDateSafe(c.payout_date, "MMM dd, yyyy")}
                                    </span>
                                  )}
                                </div>
                              </CommandItem>
                            );
                          })}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="rounded-2xl border shadow-xs">
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Included Employees
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600">
                  <Users className="h-4 w-4" />
                </div>
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-8 w-24" />
              ) : (
                <div className="mt-2 text-2xl font-bold tracking-tight">
                  {includedCount.toLocaleString()}
                </div>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                Out of {rows.length.toLocaleString()} total payroll employees
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border shadow-xs">
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  On Hold
                </span>
                <div
                  className={cn(
                    "flex h-9 w-9 items-center justify-center rounded-xl",
                    onHoldCount > 0
                      ? "bg-amber-500/15 text-amber-600"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  <PauseCircle className="h-4 w-4" />
                </div>
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-8 w-16" />
              ) : (
                <div className="mt-2 text-2xl font-bold tracking-tight">
                  {onHoldCount.toLocaleString()}
                </div>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                {onHoldCount > 0
                  ? "Excluded from this cutoff run"
                  : "No employees on hold"}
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
                  {data?.summary.online_companies ?? 0} / {data?.summary.total_companies ?? 0}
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
                  Active Monthly Salary
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <PhilippinePeso className="h-4 w-4" />
                </div>
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-8 w-36" />
              ) : (
                <div className="mt-2 text-2xl font-bold tracking-tight tabular-nums">
                  {formatPeso(activeMonthlySalary)}
                </div>
              )}
              <p className="mt-1 text-xs text-muted-foreground truncate">
                {onHoldCount > 0
                  ? `Gross all: ${formatPeso(totalMonthlySalary)}`
                  : "Combined monthly base across all entities"}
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
          <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between pb-4">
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

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="flex items-center gap-1 rounded-lg border bg-muted/40 p-1">
                <Button
                  type="button"
                  size="sm"
                  variant={holdFilter === "ALL" ? "default" : "ghost"}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => handleFilterChange("ALL")}
                >
                  All ({rows.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={holdFilter === "INCLUDED" ? "default" : "ghost"}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => handleFilterChange("INCLUDED")}
                >
                  Included ({includedCount})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={holdFilter === "ON_HOLD" ? "default" : "ghost"}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => handleFilterChange("ON_HOLD")}
                >
                  On Hold ({onHoldCount})
                </Button>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search name, company, dept, position..."
                  value={search}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  className="pl-9 h-9"
                />
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="rounded-xl border overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/40">
                  <TableRow>
                    <TableHead className="w-12">#</TableHead>
                    <TableHead className="min-w-[130px]">Hold</TableHead>
                    <TableHead className="min-w-[230px]">Employee Name</TableHead>
                    <TableHead className="min-w-[180px]">Company</TableHead>
                    <TableHead className="min-w-[160px]">Department</TableHead>
                    <TableHead className="min-w-[160px]">Position</TableHead>
                    <TableHead className="min-w-[130px] text-right">Monthly Salary</TableHead>
                    <TableHead className="min-w-[120px] text-right">Cutoff</TableHead>
                    <TableHead className="min-w-[120px] text-right">Daily</TableHead>
                    <TableHead className="min-w-[115px] text-right">Per Hour</TableHead>
                    <TableHead className="w-[100px] text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    Array.from({ length: 10 }).map((_, idx) => (
                      <TableRow key={idx}>
                        <TableCell><Skeleton className="h-4 w-8" /></TableCell>
                        <TableCell><Skeleton className="h-5 w-20" /></TableCell>
                        <TableCell><Skeleton className="h-4 w-44" /></TableCell>
                        <TableCell><Skeleton className="h-4 w-36" /></TableCell>
                        <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                        <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                        <TableCell className="text-right"><Skeleton className="h-4 w-24 ml-auto" /></TableCell>
                        <TableCell className="text-right"><Skeleton className="h-4 w-20 ml-auto" /></TableCell>
                        <TableCell className="text-right"><Skeleton className="h-4 w-20 ml-auto" /></TableCell>
                        <TableCell className="text-right"><Skeleton className="h-4 w-16 ml-auto" /></TableCell>
                        <TableCell className="text-right"><Skeleton className="h-8 w-16 ml-auto" /></TableCell>
                      </TableRow>
                    ))
                  ) : paginatedRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={11} className="py-12 text-center text-sm text-muted-foreground">
                        {search.trim() || holdFilter !== "ALL"
                          ? "No employees match your current filter."
                          : "No active employees found across connected companies."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginatedRows.map((row, index) => {
                      const isToggling = togglingRowKey === row.row_key;
                      const holdTooltip = row.on_hold
                        ? [
                            row.hold_reason ? `Reason: ${row.hold_reason}` : null,
                            row.held_by ? `Held by: ${row.held_by}` : null,
                            row.held_at
                              ? `Held at: ${formatDateSafe(row.held_at, "MMM dd, yyyy • hh:mm a")}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join("\n")
                        : undefined;

                      return (
                        <TableRow
                          key={row.row_key}
                          className={cn(
                            row.on_hold && "bg-amber-500/[0.06] hover:bg-amber-500/[0.09] opacity-75"
                          )}
                        >
                          <TableCell className="text-xs text-muted-foreground tabular-nums">
                            {(safePage - 1) * PAGE_SIZE + index + 1}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2.5" title={holdTooltip}>
                              <Switch
                                checked={row.on_hold}
                                disabled={isToggling || !selectedCutoffKey}
                                onCheckedChange={(checked) => {
                                  if (checked) {
                                    openHoldDialog(row);
                                  } else {
                                    void persistHoldChange(row, false);
                                  }
                                }}
                                aria-label={`Toggle hold for ${row.employee_name}`}
                              />
                              <span className="text-[11px] font-medium whitespace-nowrap">
                                {isToggling ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                                ) : row.on_hold ? (
                                  <span className="text-amber-700 dark:text-amber-400 font-semibold">
                                    On Hold
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground">Active</span>
                                )}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div
                              className={cn(
                                "font-semibold",
                                row.on_hold
                                  ? "text-muted-foreground line-through decoration-amber-500/60"
                                  : "text-foreground"
                              )}
                            >
                              {row.employee_name}
                            </div>
                            {row.on_hold && row.hold_reason && (
                              <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5 line-clamp-1">
                                Hold reason: {row.hold_reason}
                              </div>
                            )}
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
                          <TableCell
                            className={cn(
                              "text-right font-mono font-semibold tabular-nums",
                              row.on_hold && "text-muted-foreground"
                            )}
                          >
                            {row.monthly_salary > 0 ? (
                              formatPeso(row.monthly_salary)
                            ) : (
                              <span className="text-xs font-normal text-muted-foreground">
                                ₱0.00
                              </span>
                            )}
                          </TableCell>
                          <TableCell
                            className={cn(
                              "text-right font-mono text-sm tabular-nums",
                              row.on_hold && "text-muted-foreground"
                            )}
                            title="Monthly Salary ÷ 2"
                          >
                            {row.cutoff_rate > 0 ? (
                              formatPeso(row.cutoff_rate)
                            ) : (
                              <span className="text-xs text-muted-foreground">₱0.00</span>
                            )}
                          </TableCell>
                          <TableCell
                            className={cn(
                              "text-right font-mono text-sm tabular-nums",
                              row.on_hold && "text-muted-foreground"
                            )}
                            title={`(Monthly × 12) ÷ ${row.annual_working_days} working days/yr`}
                          >
                            {row.daily_rate > 0 ? (
                              formatPeso(row.daily_rate)
                            ) : (
                              <span className="text-xs text-muted-foreground">₱0.00</span>
                            )}
                          </TableCell>
                          <TableCell
                            className={cn(
                              "text-right font-mono text-sm tabular-nums",
                              row.on_hold && "text-muted-foreground"
                            )}
                            title="Daily Rate ÷ 8 hrs"
                          >
                            {row.hourly_rate > 0 ? (
                              formatPeso(row.hourly_rate)
                            ) : (
                              <span className="text-xs text-muted-foreground">₱0.00</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8"
                              onClick={() => setActiveDetailsRowKey(row.row_key)}
                            >
                              Details
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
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
                  • Active Filtered Monthly Total:{" "}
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

      {/* Employee Details Modal (exact Payroll Run EmployeeDetailsSheet) */}
      <EmployeeDetailsSheet
        open={activeDetailsLine !== null}
        line={activeDetailsLine}
        manualEntries={[]}
        isPosted={false}
        onOpenAdjust={() => {
          toast.info("Manual adjustments for Payroll Run V2 will be wired next.");
        }}
        onEditEntry={() => {
          toast.info("Manual adjustments for Payroll Run V2 will be wired next.");
        }}
        onDeleteEntry={() => {
          toast.info("Manual adjustments for Payroll Run V2 will be wired next.");
        }}
        onOpenChange={(open) => {
          if (!open) setActiveDetailsRowKey(null);
        }}
      />

      {/* Hold Reason Dialog */}
      <Dialog
        open={holdDialogTarget !== null}
        onOpenChange={(open) => {
          if (!open && togglingRowKey === null) {
            setHoldDialogTarget(null);
            setHoldReason("");
          }
        }}
      >
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PauseCircle className="h-5 w-5 text-amber-600" />
              Put Employee on Hold
            </DialogTitle>
            <DialogDescription>
              {holdDialogTarget
                ? `Hold ${holdDialogTarget.employee_name} (${holdDialogTarget.company_name}) for ${
                    selectedCutoff ? formatCutoffLabel(selectedCutoff) : "this cutoff"
                  }. Held employees are excluded from the cutoff payroll totals.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <Label htmlFor="v2-hold-reason">Reason for Hold *</Label>
            <Input
              id="v2-hold-reason"
              value={holdReason}
              onChange={(e) => setHoldReason(e.target.value)}
              placeholder="e.g. Pending attendance verification or clearance"
              autoFocus
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  holdDialogTarget &&
                  holdReason.trim() &&
                  togglingRowKey === null
                ) {
                  e.preventDefault();
                  void persistHoldChange(holdDialogTarget, true, holdReason);
                }
              }}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={togglingRowKey !== null}
              onClick={() => {
                setHoldDialogTarget(null);
                setHoldReason("");
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!holdReason.trim() || togglingRowKey !== null || !holdDialogTarget}
              onClick={() => {
                if (holdDialogTarget) {
                  void persistHoldChange(holdDialogTarget, true, holdReason);
                }
              }}
            >
              {togglingRowKey !== null ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                "Confirm Hold"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
