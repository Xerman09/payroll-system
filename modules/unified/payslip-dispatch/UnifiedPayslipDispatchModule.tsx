"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Filter,
  Layers,
  Loader2,
  Mail,
  MailCheck,
  MailX,
  RefreshCw,
  Search,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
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

type CompanySummary = {
  id: string;
  name: string;
  color: string;
  totalCount: number;
  unsentCount: number;
  sentCount: number;
  error: string | null;
};

type UnifiedPayslipRecord = {
  uid: string;
  id: number;
  payroll_run_id: number;
  payroll_ref_no: string | null;
  user_id: number;
  employee_name: string;
  user_email: string | null;
  position: string;
  department_name: string;
  basic_pay: number;
  gross_pay: number;
  net_pay: number;
  cutoff_start: string;
  cutoff_end: string;
  cutoff_period: string;
  is_payslip_sent: boolean;
  payslip_sent_at: string | null;
  company_id: string;
  company_name: string;
  company_color: string;
};

function formatDisplayDate(dateStr?: string | null): string {
  if (!dateStr) return "—";
  try {
    const parsed = parseISO(dateStr);
    if (isValid(parsed)) return format(parsed, "MMM dd, yyyy");
    const fallback = new Date(dateStr);
    if (isValid(fallback)) return format(fallback, "MMM dd, yyyy");
    return "—";
  } catch {
    return "—";
  }
}

function formatSentAt(dateStr?: string | null): string {
  if (!dateStr) return "";
  try {
    const parsed = parseISO(dateStr);
    if (isValid(parsed)) return format(parsed, "MMM dd, yyyy p");
    const fallback = new Date(dateStr);
    if (isValid(fallback)) return format(fallback, "MMM dd, yyyy p");
    return "";
  } catch {
    return "";
  }
}

function formatCutoffLabel(period: string): string {
  if (!period || !period.includes(" to ")) return period || "Unknown";
  const [start, end] = period.split(" to ");
  return `${formatDisplayDate(start)} – ${formatDisplayDate(end)}`;
}

function formatPhp(amount: number): string {
  return `₱${Number(amount || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function UnifiedPayslipDispatchModule() {
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [records, setRecords] = useState<UnifiedPayslipRecord[]>([]);

  // Filters
  const [selectedCompany, setSelectedCompany] = useState<string>("ALL");
  const [selectedCutoff, setSelectedCutoff] = useState<string>("ALL");
  const [selectedDept, setSelectedDept] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "UNSENT" | "SENT">("ALL");
  const [searchTerm, setSearchTerm] = useState("");

  // Selection & Dispatch state
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [sendingUid, setSendingUid] = useState<string | null>(null);
  const [bulkTargets, setBulkTargets] = useState<UnifiedPayslipRecord[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [bulkSending, setBulkSending] = useState(false);
  const [dispatchProgress, setDispatchProgress] = useState<{
    total: number;
    processed: number;
    sent: number;
    failed: number;
  } | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/unified/payslip-dispatch", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load unified payslip dispatch data");
      }
      setCompanies(Array.isArray(json?.companies) ? json.companies : []);
      setRecords(Array.isArray(json?.records) ? json.records : []);
      setSelectedUids([]);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load payslip data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const cutoffs = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (selectedCompany !== "ALL" && r.company_id !== selectedCompany) return;
      if (r.cutoff_period && r.cutoff_period !== "Unknown") set.add(r.cutoff_period);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [records, selectedCompany]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (selectedCompany !== "ALL" && r.company_id !== selectedCompany) return;
      if (r.department_name) set.add(r.department_name);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [records, selectedCompany]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return records.filter((r) => {
      if (selectedCompany !== "ALL" && r.company_id !== selectedCompany) return false;
      if (selectedCutoff !== "ALL" && r.cutoff_period !== selectedCutoff) return false;
      if (selectedDept !== "ALL" && r.department_name !== selectedDept) return false;
      if (statusFilter === "UNSENT" && r.is_payslip_sent) return false;
      if (statusFilter === "SENT" && !r.is_payslip_sent) return false;
      if (!q) return true;
      return (
        r.employee_name.toLowerCase().includes(q) ||
        (r.user_email || "").toLowerCase().includes(q) ||
        r.department_name.toLowerCase().includes(q) ||
        r.company_name.toLowerCase().includes(q) ||
        r.cutoff_period.toLowerCase().includes(q)
      );
    });
  }, [records, selectedCompany, selectedCutoff, selectedDept, statusFilter, searchTerm]);

  const unsentInView = useMemo(
    () => filteredRecords.filter((r) => !r.is_payslip_sent),
    [filteredRecords]
  );

  const selectedInView = useMemo(
    () => filteredRecords.filter((r) => selectedUids.includes(r.uid)),
    [filteredRecords, selectedUids]
  );

  const allVisibleSelected =
    filteredRecords.length > 0 &&
    filteredRecords.every((r) => selectedUids.includes(r.uid));

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedUids(filteredRecords.map((r) => r.uid));
    } else {
      const visibleSet = new Set(filteredRecords.map((r) => r.uid));
      setSelectedUids((prev) => prev.filter((id) => !visibleSet.has(id)));
    }
  };

  const toggleSelectOne = (uid: string, checked: boolean) => {
    setSelectedUids((prev) =>
      checked ? Array.from(new Set([...prev, uid])) : prev.filter((id) => id !== uid)
    );
  };

  const kpis = useMemo(() => {
    const total = filteredRecords.length;
    const sent = filteredRecords.filter((r) => r.is_payslip_sent).length;
    const unsent = total - sent;
    const entitiesWithData = new Set(filteredRecords.map((r) => r.company_id)).size;
    return { total, sent, unsent, entitiesWithData };
  }, [filteredRecords]);

  const getSentBy = (): number | null => {
    const u = getLoggedUser() as { user_id?: number; id?: number } | null;
    const id = Number(u?.user_id ?? u?.id);
    return Number.isFinite(id) && id > 0 ? id : null;
  };

  const markSentLocally = (sentUids: Set<string>) => {
    if (sentUids.size === 0) return;
    const nowIso = new Date().toISOString();
    setRecords((prev) =>
      prev.map((r) =>
        sentUids.has(r.uid)
          ? { ...r, is_payslip_sent: true, payslip_sent_at: nowIso }
          : r
      )
    );
    setCompanies((prev) =>
      prev.map((c) => {
        let newlySent = 0;
        for (const uid of sentUids) {
          if (uid.startsWith(`${c.id}:`)) newlySent++;
        }
        if (newlySent === 0) return c;
        return {
          ...c,
          sentCount: Math.min(c.totalCount, c.sentCount + newlySent),
          unsentCount: Math.max(0, c.unsentCount - newlySent),
        };
      })
    );
  };

  const handleSingleSend = async (row: UnifiedPayslipRecord) => {
    try {
      setSendingUid(row.uid);
      const res = await fetch("/api/unified/payslip-dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ companyId: row.company_id, empId: row.id }],
          sentBy: getSentBy(),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to send payslip");
      }
      const result = Array.isArray(json?.results) ? json.results[0] : null;
      if (result?.success) {
        toast.success(`Payslip sent to ${row.employee_name}.`);
        markSentLocally(new Set([row.uid]));
      } else {
        toast.error(
          `Failed to send to ${row.employee_name}: ${result?.error || "Unknown error"}`
        );
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to send payslip");
    } finally {
      setSendingUid(null);
    }
  };

  const openBulkConfirm = (targets: UnifiedPayslipRecord[]) => {
    if (targets.length === 0) return;
    setBulkTargets(targets);
    setConfirmOpen(true);
  };

  const handleConfirmBulkSend = async () => {
    if (bulkTargets.length === 0) return;
    const sentBy = getSentBy();
    const CHUNK_SIZE = 5;

    setBulkSending(true);
    setDispatchProgress({
      total: bulkTargets.length,
      processed: 0,
      sent: 0,
      failed: 0,
    });

    let totalSent = 0;
    let totalFailed = 0;
    let totalProcessed = 0;
    let firstError: string | null = null;
    const succeededUids = new Set<string>();

    try {
      for (let i = 0; i < bulkTargets.length; i += CHUNK_SIZE) {
        const chunk = bulkTargets.slice(i, i + CHUNK_SIZE);
        const res = await fetch("/api/unified/payslip-dispatch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: chunk.map((r) => ({ companyId: r.company_id, empId: r.id })),
            sentBy,
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          totalFailed += chunk.length;
          totalProcessed += chunk.length;
          if (!firstError) firstError = json?.error || "Dispatch request failed";
          setDispatchProgress({
            total: bulkTargets.length,
            processed: totalProcessed,
            sent: totalSent,
            failed: totalFailed,
          });
          continue;
        }

        const results: Array<{ uid?: string; success?: boolean; error?: string }> =
          Array.isArray(json?.results) ? json.results : [];

        for (const r of results) {
          if (r.success) {
            totalSent++;
            if (r.uid) succeededUids.add(r.uid);
          } else {
            totalFailed++;
            if (!firstError && r.error) firstError = r.error;
          }
        }
        totalProcessed += chunk.length;
        setDispatchProgress({
          total: bulkTargets.length,
          processed: totalProcessed,
          sent: totalSent,
          failed: totalFailed,
        });
      }

      if (succeededUids.size > 0) {
        markSentLocally(succeededUids);
      }

      if (totalSent > 0) {
        toast.success(
          `Successfully sent ${totalSent} payslip${totalSent === 1 ? "" : "s"}${totalFailed > 0 ? ` (${totalFailed} failed)` : ""}.`
        );
      }
      if (totalFailed > 0) {
        toast.error(
          `${totalFailed} payslip${totalFailed === 1 ? "" : "s"} failed.${firstError ? ` Example: ${firstError}` : ""}`
        );
      }

      setConfirmOpen(false);
      setSelectedUids([]);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Bulk payslip dispatch failed");
    } finally {
      setBulkSending(false);
      setDispatchProgress(null);
    }
  };

  const targetCompanyCount = useMemo(
    () => new Set(bulkTargets.map((t) => t.company_id)).size,
    [bulkTargets]
  );

  return (
    <DashboardLayout>
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6">
        {/* Header */}
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Send className="h-5 w-5" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight">Unified Payslip Dispatch</h1>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Send processed payslips to employee emails across all enterprise entities from one dashboard.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadData()}
              disabled={loading || bulkSending}
            >
              <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>

            {selectedInView.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => openBulkConfirm(selectedInView)}
                disabled={loading || bulkSending}
                className="border-emerald-600/40 text-emerald-700 hover:bg-emerald-50"
              >
                <Mail className="h-4 w-4 mr-1.5" />
                Send Selected ({selectedInView.length})
              </Button>
            )}

            <Button
              size="sm"
              onClick={() => openBulkConfirm(unsentInView)}
              disabled={loading || bulkSending || unsentInView.length === 0}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {bulkSending ? (
                <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
              ) : (
                <Send className="h-4 w-4 mr-1.5" />
              )}
              Bulk Send Unsent ({unsentInView.length})
            </Button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Card className="rounded-xl border shadow-xs">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Total Payslips</span>
                <Layers className="h-4 w-4 text-primary" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums">{kpis.total}</div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Posted runs (excluding on-hold)
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-xl border shadow-xs">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Unsent</span>
                <MailX className="h-4 w-4 text-amber-600" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-amber-600">
                {kpis.unsent}
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Ready for email dispatch
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-xl border shadow-xs">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Sent</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-emerald-600">
                {kpis.sent}
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Dispatched to corporate email
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-xl border shadow-xs">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>Entities Loaded</span>
                <Building2 className="h-4 w-4 text-blue-600" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums">
                {kpis.entitiesWithData}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  / {companies.length}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Active companies with posted payroll
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Entity Filter Pills */}
        {companies.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={selectedCompany === "ALL" ? "default" : "outline"}
              className="h-8 rounded-full text-xs"
              onClick={() => {
                setSelectedCompany("ALL");
                setSelectedDept("ALL");
                setSelectedCutoff("ALL");
              }}
            >
              All Entities
              <Badge variant="secondary" className="ml-1.5 px-1.5 py-0 text-[10px]">
                {records.filter((r) => !r.is_payslip_sent).length} unsent
              </Badge>
            </Button>

            {companies.map((c) => {
              const active = selectedCompany === c.id;
              return (
                <Button
                  key={c.id}
                  type="button"
                  size="sm"
                  variant={active ? "default" : "outline"}
                  className="h-8 rounded-full text-xs"
                  title={c.error ? `Error: ${c.error}` : `${c.totalCount} total, ${c.unsentCount} unsent`}
                  onClick={() => {
                    setSelectedCompany(c.id);
                    setSelectedDept("ALL");
                    setSelectedCutoff("ALL");
                  }}
                >
                  <span
                    className="mr-1.5 h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: c.color }}
                  />
                  <span className="max-w-[160px] truncate">{c.name}</span>
                  {c.error ? (
                    <AlertCircle className="ml-1.5 h-3.5 w-3.5 text-destructive" />
                  ) : (
                    <Badge
                      variant={active ? "secondary" : "outline"}
                      className="ml-1.5 px-1.5 py-0 text-[10px]"
                    >
                      {c.unsentCount}
                    </Badge>
                  )}
                </Button>
              );
            })}
          </div>
        )}

        {/* Main Table Card */}
        <Card className="rounded-2xl border shadow-sm">
          <CardContent className="p-0">
            {/* Toolbar */}
            <div className="flex flex-col gap-3 border-b bg-muted/20 p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search employee, email, entity, dept..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-9 bg-background pl-9"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Filter className="h-4 w-4 text-muted-foreground hidden sm:block" />

                <Select
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as "ALL" | "UNSENT" | "SENT")}
                >
                  <SelectTrigger className="h-9 w-[140px] bg-background">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Statuses</SelectItem>
                    <SelectItem value="UNSENT">Unsent Only</SelectItem>
                    <SelectItem value="SENT">Sent Only</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={selectedCutoff} onValueChange={setSelectedCutoff}>
                  <SelectTrigger className="h-9 w-[220px] bg-background">
                    <SelectValue placeholder="Cutoff Period" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Cutoffs</SelectItem>
                    {cutoffs.map((c) => (
                      <SelectItem key={c} value={c}>
                        {formatCutoffLabel(c)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={selectedDept} onValueChange={setSelectedDept}>
                  <SelectTrigger className="h-9 w-[190px] bg-background">
                    <SelectValue placeholder="Department" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Departments</SelectItem>
                    {departments.map((d) => (
                      <SelectItem key={d} value={d}>
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="w-10 text-center">
                      <Checkbox
                        checked={allVisibleSelected}
                        onCheckedChange={(v) => toggleSelectAll(Boolean(v))}
                        aria-label="Select all visible payslips"
                      />
                    </TableHead>
                    <TableHead>Entity</TableHead>
                    <TableHead>Employee</TableHead>
                    <TableHead>Department</TableHead>
                    <TableHead>Cutoff Period</TableHead>
                    <TableHead className="text-right">Net Pay</TableHead>
                    <TableHead className="text-center">Email Status</TableHead>
                    <TableHead className="text-center">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={8} className="h-36 text-center">
                        <div className="flex items-center justify-center gap-2 text-muted-foreground">
                          <Loader2 className="h-5 w-5 animate-spin" />
                          <span>Loading payslips across all entities...</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : filteredRecords.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="h-36 text-center text-muted-foreground">
                        No processed payslips found matching your filters.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredRecords.map((row) => {
                      const isChecked = selectedUids.includes(row.uid);
                      const isSendingThis = sendingUid === row.uid;
                      return (
                        <TableRow key={row.uid} className="hover:bg-muted/30">
                          <TableCell className="text-center">
                            <Checkbox
                              checked={isChecked}
                              onCheckedChange={(v) => toggleSelectOne(row.uid, Boolean(v))}
                              aria-label={`Select ${row.employee_name}`}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium bg-background">
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: row.company_color }}
                              />
                              <span className="max-w-[130px] truncate">{row.company_name}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="font-medium text-foreground">{row.employee_name}</div>
                            <div className="text-xs text-muted-foreground">
                              {row.user_email ? (
                                <span>{row.user_email}</span>
                              ) : (
                                <span className="text-amber-600 font-medium">No email on file</span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            <div>{row.department_name}</div>
                            {row.position && (
                              <div className="text-[11px] text-muted-foreground/80">
                                {row.position}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                            {formatDisplayDate(row.cutoff_start)} – {formatDisplayDate(row.cutoff_end)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-sm font-semibold">
                            {formatPhp(row.net_pay)}
                          </TableCell>
                          <TableCell className="text-center">
                            {row.is_payslip_sent ? (
                              <div className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                                <MailCheck className="h-3 w-3" />
                                Sent
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                                Unsent
                              </div>
                            )}
                            {row.payslip_sent_at && (
                              <div className="mt-0.5 text-[10px] text-muted-foreground">
                                {formatSentAt(row.payslip_sent_at)}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-center">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void handleSingleSend(row)}
                              disabled={bulkSending || isSendingThis || !row.user_email}
                              title={
                                !row.user_email
                                  ? "Employee has no email address"
                                  : row.is_payslip_sent
                                    ? "Resend payslip"
                                    : "Send payslip"
                              }
                            >
                              {isSendingThis ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                              ) : (
                                <Send className="h-3.5 w-3.5 mr-1" />
                              )}
                              {row.is_payslip_sent ? "Resend" : "Send"}
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bulk Dispatch Confirmation Dialog with Live Progress Bar */}
      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => !bulkSending && setConfirmOpen(open)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Dispatch {bulkTargets.length} Payslip{bulkTargets.length === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will generate PDF payslips and send them via email to{" "}
              <span className="font-semibold">{bulkTargets.length}</span> employee
              {bulkTargets.length === 1 ? "" : "s"} across{" "}
              <span className="font-semibold">{targetCompanyCount}</span>{" "}
              {targetCompanyCount === 1 ? "entity" : "entities"}. Employees without a
              configured email address will be skipped.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {bulkSending && dispatchProgress && (
            <div className="space-y-2 rounded-lg border bg-muted/30 p-3.5">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="text-foreground">Sending payslip emails...</span>
                <span className="font-mono tabular-nums text-emerald-700">
                  {dispatchProgress.processed} / {dispatchProgress.total} (
                  {dispatchProgress.total > 0
                    ? Math.round((dispatchProgress.processed / dispatchProgress.total) * 100)
                    : 0}
                  %)
                </span>
              </div>
              <div
                className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={dispatchProgress.total}
                aria-valuenow={dispatchProgress.processed}
              >
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-300 ease-out"
                  style={{
                    width: `${
                      dispatchProgress.total > 0
                        ? Math.min(
                            100,
                            Math.round((dispatchProgress.processed / dispatchProgress.total) * 100)
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Please keep this window open until dispatch finishes.</span>
                <span className="tabular-nums">
                  Sent: <strong className="text-emerald-700">{dispatchProgress.sent}</strong>
                  {dispatchProgress.failed > 0 && (
                    <>
                      {" • "}
                      Failed: <strong className="text-destructive">{dispatchProgress.failed}</strong>
                    </>
                  )}
                </span>
              </div>
            </div>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkSending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmBulkSend();
              }}
              disabled={bulkSending}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {bulkSending && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
              {bulkSending && dispatchProgress
                ? `Sending (${dispatchProgress.processed}/${dispatchProgress.total})...`
                : bulkSending
                  ? "Sending Payslips..."
                  : "Confirm & Dispatch"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
