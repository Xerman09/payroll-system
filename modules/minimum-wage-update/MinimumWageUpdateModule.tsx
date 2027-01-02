"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { format, isValid, parseISO } from "date-fns";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Inbox,
  Loader2,
  PhilippinePeso,
  RefreshCw,
  Search,
  Settings,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getLoggedUser } from "@/lib/auth";

type MinimumWageEntry = {
  id: string;
  daily_rate: number;
  effective_date: string;
  region: string;
  remarks: string;
  created_at: string;
};

type AffectedEmployee = {
  wage_id: number;
  user_id: number;
  employee_name: string;
  department_id: number | null;
  department_name: string | null;
  position: string | null;
  current_daily_wage: number;
  monthly_rate: number | null;
  working_days_per_month: number | null;
  match_type: "previous_minimum" | "below_minimum";
  matched_previous_rate: number | null;
};

type DepartmentOption = {
  department_id: number;
  department_name: string;
};

function formatDisplayDate(ymd?: string | null): string {
  if (!ymd) return "—";
  try {
    const parsed = parseISO(ymd);
    if (isValid(parsed)) return format(parsed, "MMM dd, yyyy");
    const fallback = new Date(ymd);
    if (isValid(fallback)) return format(fallback, "MMM dd, yyyy");
    return "—";
  } catch {
    return "—";
  }
}

function formatPhp(amount: number): string {
  return `₱${amount.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function MinimumWageUpdateModule({
  embedded = false,
  companyName,
  settingsHref,
}: {
  embedded?: boolean;
  companyName?: string;
  settingsHref?: string;
} = {}) {
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<{
    total: number;
    processed: number;
    updated: number;
    failed: number;
  } | null>(null);

  const [activeMinimum, setActiveMinimum] = useState<MinimumWageEntry | null>(null);
  const [previousMinimums, setPreviousMinimums] = useState<MinimumWageEntry[]>([]);
  const [employees, setEmployees] = useState<AffectedEmployee[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);

  // Filters
  const [rateFilter, setRateFilter] = useState<string>("ALL"); // "ALL" | "PREV_ONLY" | "<rate>"
  const [deptFilter, setDeptFilter] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState<string>("");

  // Selection (default: all visible selected so 1-click works smoothly)
  const [selectedWageIds, setSelectedWageIds] = useState<number[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const userIdForSettings = useMemo(() => {
    if (typeof window === "undefined") return "me";
    const u = getLoggedUser() as { user_id?: number; id?: number } | null;
    return String(u?.user_id ?? u?.id ?? "me");
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/minimum-wage-update", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load minimum wage update data");
      }
      const nextActive: MinimumWageEntry | null = json?.activeMinimum ?? null;
      const nextPrev: MinimumWageEntry[] = Array.isArray(json?.previousMinimums)
        ? json.previousMinimums
        : [];
      const nextEmps: AffectedEmployee[] = Array.isArray(json?.employees)
        ? json.employees
        : [];
      const nextDepts: DepartmentOption[] = Array.isArray(json?.departments)
        ? json.departments
        : [];

      setActiveMinimum(nextActive);
      setPreviousMinimums(nextPrev);
      setEmployees(nextEmps);
      setDepartments(nextDepts);
      setSelectedWageIds(nextEmps.map((e) => e.wage_id));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load minimum wage data";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredEmployees = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return employees.filter((e) => {
      if (rateFilter === "PREV_ONLY" && e.match_type !== "previous_minimum") {
        return false;
      }
      if (rateFilter !== "ALL" && rateFilter !== "PREV_ONLY") {
        const targetRate = parseFloat(rateFilter);
        if (Number.isFinite(targetRate) && Math.abs(e.current_daily_wage - targetRate) > 0.005) {
          return false;
        }
      }
      if (deptFilter !== "ALL" && String(e.department_id ?? "") !== deptFilter) {
        return false;
      }
      if (!q) return true;
      return (
        e.employee_name.toLowerCase().includes(q) ||
        (e.department_name || "").toLowerCase().includes(q) ||
        (e.position || "").toLowerCase().includes(q) ||
        String(e.user_id).includes(q)
      );
    });
  }, [employees, rateFilter, deptFilter, searchTerm]);

  const selectedInView = useMemo(
    () => filteredEmployees.filter((e) => selectedWageIds.includes(e.wage_id)),
    [filteredEmployees, selectedWageIds]
  );

  const allVisibleSelected =
    filteredEmployees.length > 0 &&
    filteredEmployees.every((e) => selectedWageIds.includes(e.wage_id));

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedWageIds(filteredEmployees.map((e) => e.wage_id));
    } else {
      const visibleSet = new Set(filteredEmployees.map((e) => e.wage_id));
      setSelectedWageIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    }
  };

  const toggleSelectOne = (wageId: number, checked: boolean) => {
    setSelectedWageIds((prev) =>
      checked ? Array.from(new Set([...prev, wageId])) : prev.filter((id) => id !== wageId)
    );
  };

  const totalDailyIncrease = useMemo(() => {
    if (!activeMinimum) return 0;
    return selectedInView.reduce(
      (sum, e) => sum + Math.max(0, activeMinimum.daily_rate - e.current_daily_wage),
      0
    );
  }, [selectedInView, activeMinimum]);

  const getUpdatedBy = (): number => {
    const u = getLoggedUser() as { user_id?: number; id?: number } | null;
    return Number(u?.user_id ?? u?.id ?? 1) || 1;
  };

  const handleConfirmBulkUpdate = async () => {
    if (!activeMinimum || selectedInView.length === 0) return;
    const allItems = selectedInView.map((e) => ({
      wage_id: e.wage_id,
      user_id: e.user_id,
      previous_daily_wage: e.current_daily_wage,
      working_days_per_month: e.working_days_per_month,
    }));
    const effectiveDate = activeMinimum.effective_date || format(new Date(), "yyyy-MM-dd");
    const updatedBy = getUpdatedBy();
    const CHUNK_SIZE = 10;

    setUpdating(true);
    setUpdateProgress({
      total: allItems.length,
      processed: 0,
      updated: 0,
      failed: 0,
    });

    let totalUpdated = 0;
    let totalFailed = 0;
    let totalProcessed = 0;

    try {
      for (let i = 0; i < allItems.length; i += CHUNK_SIZE) {
        const chunk = allItems.slice(i, i + CHUNK_SIZE);
        const res = await fetch("/api/minimum-wage-update", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            new_daily_wage: activeMinimum.daily_rate,
            effective_date: effectiveDate,
            updated_by: updatedBy,
            items: chunk,
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          totalFailed += chunk.length;
          totalProcessed += chunk.length;
          setUpdateProgress({
            total: allItems.length,
            processed: totalProcessed,
            updated: totalUpdated,
            failed: totalFailed,
          });
          if (i === 0 && !json) {
            throw new Error("Failed to update employee wages");
          }
          continue;
        }
        const chunkUpdated = Number(json?.updated ?? chunk.length);
        const chunkFailed = Number(json?.failed ?? 0);
        totalUpdated += chunkUpdated;
        totalFailed += chunkFailed;
        totalProcessed += chunk.length;
        setUpdateProgress({
          total: allItems.length,
          processed: totalProcessed,
          updated: totalUpdated,
          failed: totalFailed,
        });
      }

      if (totalUpdated > 0) {
        toast.success(
          `Updated ${totalUpdated} employee${totalUpdated === 1 ? "" : "s"} to ${formatPhp(activeMinimum.daily_rate)}${totalFailed > 0 ? ` (${totalFailed} failed)` : ""}.`
        );
      } else {
        toast.error("No employee wages were updated. Please try again.");
      }
      setConfirmOpen(false);
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Bulk wage update failed";
      toast.error(msg);
    } finally {
      setUpdating(false);
      setUpdateProgress(null);
    }
  };

  const countForRate = (rate: number) =>
    employees.filter((e) => Math.abs(e.current_daily_wage - rate) <= 0.005).length;

  const content = (
    <>
      <div className={embedded ? "flex-1 space-y-6 max-w-7xl mx-auto w-full px-2 sm:px-4 pb-8" : "flex-1 space-y-6 max-w-7xl mx-auto w-full pt-6"}>
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
          <div className="space-y-1">
            <h1 className={embedded ? "text-2xl font-bold tracking-tight text-gray-900 dark:text-gray-100 flex items-center gap-2" : "text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100 flex items-center gap-2"}>
              <TrendingUp className={embedded ? "h-6 w-6 text-primary" : "h-7 w-7 text-primary"} />
              {companyName ? `${companyName} — Minimum Wage Adjustment` : "Minimum Wage Adjustment"}
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Review employees on previous or below-minimum daily rates and upgrade all of them to the new active minimum wage in one click.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm" className="h-9 gap-1.5">
              <Link href={settingsHref || `/settings/${userIdForSettings}?tab=payroll-settings`}>
                <Settings className="h-4 w-4" />
                Minimum Wage Setup
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadData()}
              disabled={loading || updating}
              className="h-9 gap-1.5"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>
        </div>

        <Separator className="bg-gray-200 dark:bg-gray-800" />

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="p-4 border-primary/25 bg-primary/5">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              New Active Minimum Rate
            </div>
            <div className="mt-1 text-2xl font-bold font-mono text-primary">
              {activeMinimum ? formatPhp(activeMinimum.daily_rate) : "Not Configured"}
            </div>
            <div className="text-xs text-muted-foreground mt-1 flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" />
              {activeMinimum
                ? `Effective ${formatDisplayDate(activeMinimum.effective_date)}`
                : "Configure in Settings → Payroll Settings"}
            </div>
          </Card>

          <Card className="p-4 border-gray-200 dark:border-gray-800 bg-white/50 dark:bg-gray-900/50">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              Affected Employees
            </div>
            <div className="mt-1 text-2xl font-bold text-amber-600">
              {employees.length}
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              {selectedInView.length} selected for update
            </div>
          </Card>

          <Card className="p-4 border-gray-200 dark:border-gray-800 bg-white/50 dark:bg-gray-900/50">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              Daily Payroll Increase (Selected)
            </div>
            <div className="mt-1 text-2xl font-bold font-mono text-emerald-600">
              +{formatPhp(totalDailyIncrease)}
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              Per working day across {selectedInView.length} employee{selectedInView.length === 1 ? "" : "s"}
            </div>
          </Card>
        </div>

        {/* Previous Minimum Rates Card */}
        <Card className="border-gray-200 dark:border-gray-800 shadow-sm bg-white/50 dark:bg-gray-900/50 backdrop-blur-xl">
          <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <PhilippinePeso className="h-4 w-4 text-primary" />
                Previous Minimum Rates
              </CardTitle>
              <CardDescription>
                Click any previous minimum wage rate to filter affected employees, or click the button to update all eligible employees to the new minimum rate.
              </CardDescription>
            </div>

            <Button
              type="button"
              size="default"
              disabled={loading || updating || !activeMinimum || selectedInView.length === 0}
              onClick={() => setConfirmOpen(true)}
              className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
            >
              {updating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {activeMinimum
                ? `Update ${selectedInView.length === employees.length ? "All" : "Selected"} (${selectedInView.length}) to ${formatPhp(activeMinimum.daily_rate)}`
                : "Configure Minimum Wage First"}
            </Button>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Previous Rates Pills / List */}
            {previousMinimums.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={rateFilter === "ALL" ? "default" : "outline"}
                  className="h-8 text-xs gap-1.5"
                  onClick={() => setRateFilter("ALL")}
                >
                  All Below New Minimum
                  <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                    {employees.length}
                  </Badge>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant={rateFilter === "PREV_ONLY" ? "default" : "outline"}
                  className="h-8 text-xs gap-1.5"
                  onClick={() => setRateFilter("PREV_ONLY")}
                >
                  Exact Previous Minimum Only
                  <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                    {employees.filter((e) => e.match_type === "previous_minimum").length}
                  </Badge>
                </Button>

                {previousMinimums.map((pm) => {
                  const key = String(pm.daily_rate);
                  const cnt = countForRate(pm.daily_rate);
                  return (
                    <Button
                      key={pm.id}
                      type="button"
                      size="sm"
                      variant={rateFilter === key ? "default" : "outline"}
                      className="h-8 text-xs gap-1.5 font-mono"
                      onClick={() => setRateFilter(key)}
                    >
                      <span>{formatPhp(pm.daily_rate)}</span>
                      <span className="font-sans text-[11px] opacity-75">
                        ({formatDisplayDate(pm.effective_date)})
                      </span>
                      <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                        {cnt}
                      </Badge>
                    </Button>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-muted-foreground rounded-lg border bg-muted/20 px-3 py-2">
                No previous (past) minimum wage records found yet. Showing all active employees earning below{" "}
                <span className="font-mono font-semibold text-foreground">
                  {activeMinimum ? formatPhp(activeMinimum.daily_rate) : "the configured minimum"}
                </span>
                .
              </div>
            )}

            {/* Search & Dept Filter */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search employee, department, or position..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 h-9"
                />
              </div>

              <Select value={deptFilter} onValueChange={setDeptFilter}>
                <SelectTrigger className="w-[240px] h-9">
                  <SelectValue placeholder="All Departments" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Departments</SelectItem>
                  {departments.map((d) => (
                    <SelectItem key={d.department_id} value={String(d.department_id)}>
                      {d.department_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Employees Table */}
            <div className="rounded-md border overflow-x-auto">
              {loading ? (
                <div className="h-56 flex flex-col items-center justify-center text-muted-foreground">
                  <div className="h-7 w-7 rounded-full border-4 border-primary/20 border-t-primary animate-spin mb-3" />
                  <p className="text-sm font-medium">Loading employees on previous/below minimum rates...</p>
                </div>
              ) : !activeMinimum ? (
                <div className="h-56 flex flex-col items-center justify-center text-muted-foreground p-6 text-center">
                  <div className="p-3 bg-muted/50 rounded-full mb-3">
                    <Settings className="h-7 w-7 text-muted-foreground/50" />
                  </div>
                  <p className="font-medium text-foreground">No Active Minimum Wage Configured</p>
                  <p className="text-sm mt-1">
                    Go to System Settings → Payroll Settings to add the active minimum wage and effectivity date first.
                  </p>
                </div>
              ) : filteredEmployees.length === 0 ? (
                <div className="h-56 flex flex-col items-center justify-center text-muted-foreground">
                  <div className="p-3 bg-emerald-500/10 rounded-full mb-3">
                    <Inbox className="h-7 w-7 text-emerald-600/70" />
                  </div>
                  <p className="font-medium text-foreground">All Caught Up!</p>
                  <p className="text-sm">
                    No active employees are below {formatPhp(activeMinimum.daily_rate)} for the current filter.
                  </p>
                </div>
              ) : (
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="w-[42px]">
                        <Checkbox
                          checked={allVisibleSelected}
                          disabled={updating}
                          onCheckedChange={(checked) => toggleSelectAll(checked === true)}
                          aria-label="Select all employees"
                        />
                      </TableHead>
                      <TableHead className="font-semibold min-w-[210px]">Employee</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap">Department</TableHead>
                      <TableHead className="font-semibold text-right whitespace-nowrap">
                        Current Daily Rate
                      </TableHead>
                      <TableHead className="w-[36px]" />
                      <TableHead className="font-semibold text-right whitespace-nowrap">
                        New Daily Rate
                      </TableHead>
                      <TableHead className="font-semibold text-right whitespace-nowrap">
                        Increase
                      </TableHead>
                      <TableHead className="font-semibold whitespace-nowrap">Category</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredEmployees.map((emp) => {
                      const isChecked = selectedWageIds.includes(emp.wage_id);
                      const diff = Math.max(0, activeMinimum.daily_rate - emp.current_daily_wage);

                      return (
                        <TableRow key={emp.wage_id} className="hover:bg-muted/30">
                          <TableCell>
                            <Checkbox
                              checked={isChecked}
                              disabled={updating}
                              onCheckedChange={(checked) =>
                                toggleSelectOne(emp.wage_id, checked === true)
                              }
                              aria-label={`Select ${emp.employee_name}`}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="font-semibold text-foreground">{emp.employee_name}</div>
                            <div className="text-xs text-muted-foreground">
                              #{emp.user_id}
                              {emp.position ? ` • ${emp.position}` : ""}
                            </div>
                          </TableCell>
                          <TableCell className="text-sm">
                            {emp.department_name || "No Department"}
                          </TableCell>
                          <TableCell className="text-right font-mono text-sm text-muted-foreground line-through">
                            {formatPhp(emp.current_daily_wage)}
                          </TableCell>
                          <TableCell className="text-center">
                            <ArrowRight className="h-4 w-4 text-primary/60 mx-auto" />
                          </TableCell>
                          <TableCell className="text-right font-mono text-sm font-bold text-primary">
                            {formatPhp(activeMinimum.daily_rate)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-semibold text-emerald-600">
                            +{formatPhp(diff)}
                          </TableCell>
                          <TableCell>
                            {emp.match_type === "previous_minimum" ? (
                              <Badge className="bg-amber-500/15 text-amber-700 border-amber-500/30">
                                Previous Minimum
                              </Badge>
                            ) : (
                              <Badge variant="outline">Below Minimum</Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Confirmation Dialog */}
      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => !updating && setConfirmOpen(open)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Update {selectedInView.length} Employee{selectedInView.length === 1 ? "" : "s"} to{" "}
              {activeMinimum ? formatPhp(activeMinimum.daily_rate) : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will update the daily wage (and recalculated monthly rate) of{" "}
              <span className="font-semibold">{selectedInView.length}</span> selected employee
              {selectedInView.length === 1 ? "" : "s"} to{" "}
              <span className="font-semibold">
                {activeMinimum ? formatPhp(activeMinimum.daily_rate) : ""}
              </span>{" "}
              effective{" "}
              <span className="font-semibold">
                {activeMinimum ? formatDisplayDate(activeMinimum.effective_date) : ""}
              </span>
              , and record wage proration logs if a matching payroll cutoff exists.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {updating && updateProgress && (
            <div className="space-y-2 rounded-lg border bg-muted/30 p-3.5">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="text-foreground">Updating employee wages...</span>
                <span className="font-mono tabular-nums text-emerald-700">
                  {updateProgress.processed} / {updateProgress.total} (
                  {updateProgress.total > 0
                    ? Math.round((updateProgress.processed / updateProgress.total) * 100)
                    : 0}
                  %)
                </span>
              </div>
              <div
                className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={updateProgress.total}
                aria-valuenow={updateProgress.processed}
              >
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-300 ease-out"
                  style={{
                    width: `${
                      updateProgress.total > 0
                        ? Math.min(
                            100,
                            Math.round((updateProgress.processed / updateProgress.total) * 100)
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Please keep this window open until finished.</span>
                <span className="tabular-nums">
                  Updated: <strong className="text-emerald-700">{updateProgress.updated}</strong>
                  {updateProgress.failed > 0 && (
                    <>
                      {" • "}
                      Failed: <strong className="text-destructive">{updateProgress.failed}</strong>
                    </>
                  )}
                </span>
              </div>
            </div>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={updating}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmBulkUpdate();
              }}
              disabled={updating}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {updating && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
              {updating && updateProgress
                ? `Updating (${updateProgress.processed}/${updateProgress.total})...`
                : updating
                  ? "Updating Wages..."
                  : "Confirm Bulk Update"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  if (embedded) return content;

  return <DashboardLayout>{content}</DashboardLayout>;
}
