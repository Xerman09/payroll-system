"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { format, isValid, parseISO } from "date-fns";
import {
  Activity,
  AlertCircle,
  Building2,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileSearch,
  Layers,
  LayoutDashboard,
  LineChart,
  PhilippinePeso,
  RefreshCw,
  Send,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { getLoggedUser } from "@/lib/auth";
import type { UnifiedDashboardResponse } from "@/app/api/unified/dashboard/route";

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
    const p = parseISO(String(dateStr));
    if (isValid(p)) return format(p, pattern);
    const fallback = new Date(String(dateStr));
    if (isValid(fallback)) return format(fallback, pattern);
    return "—";
  } catch {
    return "—";
  }
}

function formatCutoffRange(start?: string | null, end?: string | null): string | null {
  if (!start || !end) return null;
  try {
    const s = parseISO(String(start));
    const e = parseISO(String(end));
    if (!isValid(s) || !isValid(e)) return null;
    if (format(s, "yyyy") === format(e, "yyyy")) {
      return `${format(s, "MMM dd")} – ${format(e, "MMM dd, yyyy")}`;
    }
    return `${format(s, "MMM dd, yyyy")} – ${format(e, "MMM dd, yyyy")}`;
  } catch {
    return null;
  }
}

export default function UnifiedDashboardModule() {
  const router = useRouter();
  const [data, setData] = useState<UnifiedDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [firstName, setFirstName] = useState<string>("");
  const [userId, setUserId] = useState<string | number>("me");

  useEffect(() => {
    const logged = getLoggedUser() as {
      user_id?: number;
      id?: number;
      user_fname?: string;
      first_name?: string;
      name?: string;
    } | null;
    if (logged) {
      const uid = logged.user_id ?? logged.id;
      if (uid) setUserId(uid);
      const fname =
        logged.user_fname ||
        logged.first_name ||
        (logged.name ? String(logged.name).split(" ")[0] : "");
      if (fname) setFirstName(fname);
    }
  }, []);

  const loadDashboard = useCallback(async (isManualRefresh = false) => {
    try {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);
      const res = await fetch("/api/unified/dashboard", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load unified dashboard");
      }
      setData(json as UnifiedDashboardResponse);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load unified dashboard";
      toast.error(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  const navigateUnified = (basePath: string) => {
    router.push(`${basePath}/${userId}`);
  };

  const summary = data?.summary;
  const companies = useMemo(() => data?.companies ?? [], [data?.companies]);

  const cutoffSummary = useMemo(() => {
    const rangeMap = new Map<
      string,
      { label: string; start: string; companies: string[] }
    >();

    for (const c of companies) {
      if (!c.online || !c.latest_cutoff_start || !c.latest_cutoff_end) continue;
      const key = `${c.latest_cutoff_start}|${c.latest_cutoff_end}`;
      const label = formatCutoffRange(c.latest_cutoff_start, c.latest_cutoff_end);
      if (!label) continue;
      const existing = rangeMap.get(key);
      if (existing) {
        existing.companies.push(c.company_name);
      } else {
        rangeMap.set(key, {
          label,
          start: c.latest_cutoff_start,
          companies: [c.company_name],
        });
      }
    }

    const entries = Array.from(rangeMap.values()).sort((a, b) => {
      if (b.companies.length !== a.companies.length) {
        return b.companies.length - a.companies.length;
      }
      return b.start.localeCompare(a.start);
    });

    if (entries.length === 0) {
      return { primary: null as string | null, extraCount: 0, tooltip: "" };
    }

    const tooltip = entries
      .map((e) => `${e.label}: ${e.companies.join(", ")}`)
      .join("\n");

    return {
      primary: entries[0].label,
      extraCount: entries.length - 1,
      tooltip,
    };
  }, [companies]);

  const approvalQueues = [
    {
      label: "Attendance Logs",
      count: summary?.pending_attendance ?? 0,
      href: "/unified/attendance-approval",
      icon: ClipboardCheck,
      color: "text-blue-600 bg-blue-500/10 border-blue-500/20",
    },
    {
      label: "Change Requests",
      count: summary?.pending_change_requests ?? 0,
      href: "/unified/change-requests",
      icon: FileSearch,
      color: "text-indigo-600 bg-indigo-500/10 border-indigo-500/20",
    },
    {
      label: "Overtime Requests",
      count: summary?.pending_overtime ?? 0,
      href: "/unified/overtime-approval",
      icon: Clock,
      color: "text-purple-600 bg-purple-500/10 border-purple-500/20",
    },
    {
      label: "Leave Requests",
      count: summary?.pending_leave ?? 0,
      href: "/unified/leave-approval",
      icon: Calendar,
      color: "text-emerald-600 bg-emerald-500/10 border-emerald-500/20",
    },
    {
      label: "Undertime Requests",
      count: summary?.pending_undertime ?? 0,
      href: "/unified/undertime-approval",
      icon: CheckCircle2,
      color: "text-orange-600 bg-orange-500/10 border-orange-500/20",
    },
  ];

  return (
    <DashboardLayout>
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <LayoutDashboard className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                  {firstName ? `Welcome back, ${firstName}` : "Unified Payroll Dashboard"}
                </h1>
                <p className="text-sm text-muted-foreground">
                  Consolidated payroll progress, headcount, and pending approvals across all business units.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data?.generated_at && (
              <span className="text-xs text-muted-foreground mr-1">
                Updated {formatDateSafe(data.generated_at, "MMM dd, yyyy • hh:mm a")}
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5"
              onClick={() => router.push("/unified")}
            >
              <Layers className="h-4 w-4" />
              Unified Hub
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5"
              disabled={loading || refreshing}
              onClick={() => void loadDashboard(true)}
            >
              <RefreshCw className={cn("h-4 w-4", (loading || refreshing) && "animate-spin")} />
              Refresh
            </Button>
          </div>
        </div>

        <Separator />

        {/* Top KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {/* Total Employees */}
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
                <Skeleton className="mt-3 h-8 w-20" />
              ) : (
                <div className="mt-2 text-2xl font-bold tracking-tight">
                  {(summary?.total_employees ?? 0).toLocaleString()}
                </div>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                Active across {summary?.online_companies ?? 0} online{" "}
                {(summary?.online_companies ?? 0) === 1 ? "entity" : "entities"}
              </p>
            </CardContent>
          </Card>

          {/* Cutoff Progress */}
          <Card className="rounded-2xl border shadow-xs">
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Cutoff Progress
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-8 w-20" />
              ) : (
                <div className="mt-2 text-2xl font-bold tracking-tight">
                  {summary?.cutoff_progress_pct ?? 0}%
                </div>
              )}
              <p className="mt-1 text-xs text-emerald-600 font-medium">
                {summary?.departments_completed ?? 0}/{summary?.departments_total ?? 0} departments done
              </p>
              {!loading && (
                <p
                  className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground truncate"
                  title={cutoffSummary.tooltip || undefined}
                >
                  <Calendar className="h-3 w-3 shrink-0" />
                  <span className="truncate">
                    {cutoffSummary.primary
                      ? cutoffSummary.extraCount > 0
                        ? `${cutoffSummary.primary} (+${cutoffSummary.extraCount} other)`
                        : cutoffSummary.primary
                      : "No active cutoff"}
                  </span>
                </p>
              )}
            </CardContent>
          </Card>

          {/* Consolidated Payroll (Latest) */}
          <Card className="rounded-2xl border shadow-xs">
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Latest Payroll (Net)
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <PhilippinePeso className="h-4 w-4" />
                </div>
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-8 w-32" />
              ) : (
                <div className="mt-2 text-2xl font-bold tracking-tight truncate">
                  {formatPeso(summary?.total_payroll_net ?? 0)}
                </div>
              )}
              <p className="mt-1 text-xs text-muted-foreground truncate">
                Gross: {formatPeso(summary?.total_payroll_gross ?? 0)}
              </p>
            </CardContent>
          </Card>

          {/* Pending Approvals */}
          <Card className="rounded-2xl border shadow-xs">
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Pending Approvals
                </span>
                <div
                  className={cn(
                    "flex h-9 w-9 items-center justify-center rounded-xl",
                    (summary?.total_pending_approvals ?? 0) > 0
                      ? "bg-amber-500/15 text-amber-600"
                      : "bg-emerald-500/10 text-emerald-600"
                  )}
                >
                  <AlertCircle className="h-4 w-4" />
                </div>
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-8 w-16" />
              ) : (
                <div className="mt-2 text-2xl font-bold tracking-tight">
                  {(summary?.total_pending_approvals ?? 0).toLocaleString()}
                </div>
              )}
              <p
                className={cn(
                  "mt-1 text-xs font-medium",
                  (summary?.total_pending_approvals ?? 0) > 0
                    ? "text-amber-600"
                    : "text-emerald-600"
                )}
              >
                {(summary?.total_pending_approvals ?? 0) > 0
                  ? "Requires attention"
                  : "All clear across entities"}
              </p>
            </CardContent>
          </Card>

          {/* Connected Entities */}
          <Card className="rounded-2xl border shadow-xs">
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Business Units
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600">
                  <Building2 className="h-4 w-4" />
                </div>
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-8 w-16" />
              ) : (
                <div className="mt-2 text-2xl font-bold tracking-tight">
                  {summary?.online_companies ?? 0} / {summary?.total_companies ?? 0}
                </div>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                Connected &amp; synced
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Pending Approvals Quick Queue */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Pending Approval Queues
            </h2>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs gap-1"
                onClick={() => navigateUnified("/unified/payroll-run")}
              >
                <Calculator className="h-3.5 w-3.5" />
                Payroll Run
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs gap-1"
                onClick={() => navigateUnified("/unified/payslip-dispatch")}
              >
                <Send className="h-3.5 w-3.5" />
                Payslip Dispatch
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {approvalQueues.map((q) => {
              const Icon = q.icon;
              return (
                <button
                  key={q.href}
                  type="button"
                  onClick={() => navigateUnified(q.href)}
                  className="group flex items-center justify-between rounded-xl border bg-card p-3.5 text-left transition-all hover:border-primary/40 hover:shadow-sm active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border",
                        q.color
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-foreground truncate group-hover:text-primary transition-colors">
                        {q.label}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {loading ? "Loading..." : q.count > 0 ? `${q.count} pending` : "All clear"}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!loading && q.count > 0 && (
                      <Badge className="bg-amber-500/15 text-amber-700 border-amber-500/30 font-mono text-[11px] px-1.5 py-0">
                        {q.count}
                      </Badge>
                    )}
                    <ChevronRight className="h-4 w-4 text-muted-foreground/50 group-hover:text-primary transition-colors" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Company Breakdown Table */}
        <Card className="rounded-2xl border shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <Activity className="h-4 w-4 text-primary" />
                  Company Payroll &amp; Cutoff Overview
                </CardTitle>
                <CardDescription className="text-xs">
                  Live snapshot of active employees, latest cutoff progress, net payroll, and pending approvals per company.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1.5"
                onClick={() => navigateUnified("/unified/payroll-status")}
              >
                <LineChart className="h-3.5 w-3.5" />
                Full Payroll Status
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-3 py-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full rounded-lg" />
                ))}
              </div>
            ) : (
              <div className="rounded-xl border overflow-x-auto">
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="min-w-[200px] font-semibold">Company</TableHead>
                      <TableHead className="text-center font-semibold">Status</TableHead>
                      <TableHead className="text-right font-semibold">Employees</TableHead>
                      <TableHead className="min-w-[170px] font-semibold">Latest Cutoff</TableHead>
                      <TableHead className="min-w-[160px] font-semibold">Cutoff Progress</TableHead>
                      <TableHead className="text-right font-semibold">Latest Net Payroll</TableHead>
                      <TableHead className="text-center font-semibold">Pending</TableHead>
                      <TableHead className="text-right font-semibold">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {companies.map((c) => (
                      <TableRow key={c.company_id} className="hover:bg-muted/30">
                        <TableCell>
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: c.company_color || "#2563eb" }}
                            />
                            <span className="font-semibold text-sm">{c.company_name}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-center">
                          {c.online ? (
                            <Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-500/30 text-[10px] gap-1">
                              <Wifi className="h-3 w-3" />
                              Online
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-destructive border-destructive/30 text-[10px] gap-1">
                              <WifiOff className="h-3 w-3" />
                              Offline
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm font-medium">
                          {c.online ? c.active_employees.toLocaleString() : "—"}
                        </TableCell>
                        <TableCell className="text-xs">
                          {c.latest_cutoff_start && c.latest_cutoff_end ? (
                            <div>
                              <div className="font-medium text-foreground">
                                {formatDateSafe(c.latest_cutoff_start, "MMM dd")} –{" "}
                                {formatDateSafe(c.latest_cutoff_end, "MMM dd, yyyy")}
                              </div>
                              {c.latest_cutoff_type && (
                                <span className="text-[10px] text-muted-foreground uppercase">
                                  {c.latest_cutoff_type === "FIRST"
                                    ? "1st Cutoff"
                                    : c.latest_cutoff_type === "SECOND"
                                      ? "2nd Cutoff"
                                      : c.latest_cutoff_type}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {c.online ? (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-mono font-semibold">
                                  {c.cutoff_progress_pct}%
                                </span>
                                <span className="text-muted-foreground">
                                  {c.departments_completed}/{c.departments_total} depts
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                <div
                                  className={cn(
                                    "h-full rounded-full transition-all",
                                    c.cutoff_progress_pct >= 100
                                      ? "bg-emerald-500"
                                      : c.cutoff_progress_pct > 0
                                        ? "bg-primary"
                                        : "bg-muted-foreground/30"
                                  )}
                                  style={{ width: `${c.cutoff_progress_pct}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm font-semibold">
                          {c.online ? formatPeso(c.latest_payroll_net) : "—"}
                        </TableCell>
                        <TableCell className="text-center">
                          {!c.online ? (
                            <span className="text-xs text-muted-foreground">—</span>
                          ) : c.total_pending_approvals > 0 ? (
                            <Badge className="bg-amber-500/15 text-amber-700 border-amber-500/30 font-mono text-[11px]">
                              {c.total_pending_approvals}
                            </Badge>
                          ) : (
                            <Badge className="bg-emerald-500/10 text-emerald-700 border-emerald-500/20 text-[10px]">
                              Clear
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              onClick={() => navigateUnified("/unified/payroll-run")}
                            >
                              Run
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() => navigateUnified("/unified/payroll-checking")}
                            >
                              Check
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
