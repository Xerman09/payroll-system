// modules/payroll-run/PayrollRunModule.tsx
"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  CheckCircle2,
  ClipboardCheck,
  PlayCircle,
  RefreshCcw,
  Scale,
  Loader2,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

import type {
  CutoffSetting,
  Department,
  PayrollConfigState,
  PayrollRunHeader,
  PayrollStep,
  PayrollWorkspace,
} from "./types";

import { PayrollStepper } from "./components/PayrollStepper";
import { PayrollConfigStep } from "./components/PayrollConfigStep";
import { PayrollAdjustStep } from "./components/PayrollAdjustStep";
import { PayrollProcessStep } from "./components/PayrollProcessStep";
import { PayrollReviewStep } from "./components/PayrollReviewStep";
import PasswordDialog from "./components/PasswordDialog";

import { getLoggedUser } from "@/lib/auth";
import * as svc from "./providers/payrollRunService";
import * as api from "./providers/payrollApi";
import { formatCutoffLabel } from "./utils/payroll";
import LguPayrollRunModule from "@/modules/lgu-payroll-run/LguPayrollRunModule";

const loggedUser = getLoggedUser();
const isCheckerOrApprover =
  loggedUser?.role === "CHECKER" || loggedUser?.role === "APPROVER";

const DEFAULT_CONFIG: PayrollConfigState = {
  cutoffId: null,
  departmentId: null, // null = ALL
};

function stepLabel(step: PayrollStep) {
  switch (step) {
    case 1:
      return "Configure";
    case 2:
      return "Adjust";
    case 3:
      return "Processing";
    case 4:
      return "Review";
    default:
      return "Payroll Run";
  }
}

function statusClasses(status?: string | null) {
  const s = String(status ?? "").toUpperCase();
  if (s === "POSTED")
    return "border-emerald-200/60 bg-emerald-50 text-emerald-700";
  if (s === "DRAFT") return "border-amber-200/60 bg-amber-50 text-amber-700";
  return "border-border bg-muted/40 text-muted-foreground";
}

function PrivatePayrollRunContent({
  showLaborLawModal = true,
  embedded = false,
}: {
  showLaborLawModal?: boolean;
  embedded?: boolean;
}) {
  const [step, setStep] = useState<PayrollStep>(1);

  // master data
  const [cutoffs, setCutoffs] = useState<CutoffSetting[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loadingMaster, setLoadingMaster] = useState(false);

  // config
  const [config, setConfig] = useState<PayrollConfigState>(DEFAULT_CONFIG);

  // run header
  const [run, setRun] = useState<PayrollRunHeader | null>(null);

  // loaded workspace inputs
  const [ws, setWs] = useState<PayrollWorkspace | null>(null);
  const [loadingWs, setLoadingWs] = useState(false);

  // hold/exclude
  const [holdMap, setHoldMap] = useState<Map<number, boolean>>(new Map());

  // posted employees (read-only in adjust step)
  const [postedMap, setPostedMap] = useState<Map<number, boolean>>(new Map());
  const [submittingToChecker, setSubmittingToChecker] = useState(false);


  // password dialog
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [showLaborLaw, setShowLaborLaw] = useState(false);

  // Flags from the DB (e.g. is_rejected)
  const [flagsMap, setFlagsMap] = useState<Map<number, any>>(new Map());
  useEffect(() => {
    if (showLaborLawModal) {
      setShowLaborLaw(true);
    }
  }, [showLaborLawModal]);

  // computed register
  const computed = useMemo(() => {
    if (!ws) return null;
    const result = svc.computeRegister({ ws, holdMap });
    
    // Inject flags (like is_rejected) into breakdown_json
    result.lines.forEach(line => {
      const flags = flagsMap.get(line.user_id);
      if (flags) {
        const currentJson = (line.breakdown_json as any) || {};
        currentJson.flags = { ...(currentJson.flags || {}), ...flags };
        line.breakdown_json = currentJson;
      }
    });
    
    return result;
  }, [ws, holdMap, flagsMap]);

  const selectedCutoff = useMemo(
    () => cutoffs.find((c) => c.id === config.cutoffId) ?? null,
    [cutoffs, config.cutoffId],
  );

  const selectedDepartment = useMemo(
    () =>
      config.departmentId == null
        ? null
        : (departments.find((d) => d.id === config.departmentId) ?? null),
    [departments, config.departmentId],
  );

  useEffect(() => {
    (async () => {
      try {
        setLoadingMaster(true);
        const [c, d] = await Promise.all([
          svc.listCutoffs(),
          svc.listDepartments(),
        ]);
        setCutoffs(c);
        setDepartments(d);

        // preselect first cutoff if none
        if (c.length && config.cutoffId == null) {
          setConfig((p) => ({ ...p, cutoffId: c[0].id }));
        }
      } catch (e: unknown) {
        const err = e as Error;
        toast.error(err?.message || "Failed to load payroll masters");
      } finally {
        setLoadingMaster(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleContinueClick = () => {
    if (!selectedCutoff) {
      toast.error("Please select a cutoff.");
      return;
    }
    setPasswordDialogOpen(true);
  };

  const handlePasswordSubmit = async (passwordInput: string) => {
    try {
      const logged = getLoggedUser();
      if (!logged) {
        toast.error("User not logged in.");
        return;
      }

      // Secure backend verification
      await api.verifyPassword(Number(logged.user_id), passwordInput);

      const ts = new Date().toISOString();
      const deptName = selectedDepartment ? selectedDepartment.name : "All Departments";
      const cutoffLabel = selectedCutoff ? formatCutoffLabel(selectedCutoff) : "Unknown";
      const remarks = `Accessed payroll run for ${cutoffLabel} - ${deptName} at ${ts}`;
      
      await api.logPayrollRunAccess(
        logged.user_id as number,
        selectedCutoff!.id,
        config.departmentId,
        remarks
      );

      setPasswordDialogOpen(false);
      await loadOrCreateRunAndWorkspace();
    } catch (e: unknown) {
      console.error(e);
      toast.error(e instanceof Error ? e.message : "Error verifying password. Try again.");
    }
  };

  async function loadOrCreateRunAndWorkspace() {
    if (!selectedCutoff) {
      toast.error("Please select a cutoff.");
      return;
    }

    try {
      setLoadingWs(true);

      // 1) Load existing draft run (if exists)
      const existing = await svc.findExistingDraftRun({
        cutoffId: selectedCutoff.id,
        departmentId: config.departmentId,
        cutoffStart: selectedCutoff.start_date,
        cutoffEnd: selectedCutoff.end_date,
      });

      let activeRun = existing;

      // 2) If none, create DRAFT run
      if (!activeRun) {
        const refNo = svc.generatePayrollRefNo({
          cutoff: selectedCutoff,
          department: selectedDepartment,
        });

        activeRun = await svc.createDraftRun({
          cutoff: selectedCutoff,
          departmentId: config.departmentId,
          createdBy: 1, // TODO: replace with logged-in user id
          payrollRefNo: refNo,
        });
      }

      setRun(activeRun);

      // 3) Load workspace inputs for computation
      const workspace = await svc.loadWorkspace({
        cutoff: selectedCutoff,
        departmentId: config.departmentId,
      });

      setWs(workspace);

      // 4) Load persisted hold and posted status if this is an existing run
      if (activeRun && activeRun.payroll_run_id) {
        const persistedHold = await svc.loadPersistedHoldMap(activeRun.payroll_run_id);
        setHoldMap(persistedHold);

        const persistedFlags = await svc.loadPersistedFlags(activeRun.payroll_run_id);
        setFlagsMap(persistedFlags);

        // If the run is POSTED, load posted employees (on_hold != 1) for read-only display
        if (String(activeRun.status).toUpperCase() === "POSTED") {
          const posted = await svc.loadPostedEmployeesMap(activeRun.payroll_run_id);
          setPostedMap(posted);
        } else {
          setPostedMap(new Map());
        }
      } else {
        // New run - reset maps
        setHoldMap(new Map());
        setPostedMap(new Map());
        setFlagsMap(new Map());
      }

      setStep(2);

    } catch (e: unknown) {
      const err = e as Error;
      toast.error(err?.message || "Failed to load payroll workspace");
    } finally {
      setLoadingWs(false);
    }
  }

  function toggleHold(userId: number) {
    setHoldMap((prev) => {
      const next = new Map(prev);
      next.set(userId, !Boolean(next.get(userId)));
      return next;
    });
  }

  async function processAndSave() {
    if (!run || !ws || !computed) return;

    try {
      setStep(3);

      // 1) Persist computed lines to payroll_run_employee
      await svc.saveLines({
        payrollRunId: run.payroll_run_id,
        cutoff: ws.cutoff,
        lines: computed.lines,
      });

      // 2) Persist header totals
      await svc.updateRunTotals({
        payrollRunId: run.payroll_run_id,
        summary: computed.summary,
      });

      setStep(4);
      toast.success("Payroll computed and saved (DRAFT lines).");
    } catch (e: unknown) {
      const err = e as Error;
      toast.error(err?.message || "Failed to process payroll");
      setStep(2);
    }
  }

  async function submitForChecking() {
    if (!run || !loggedUser || submittingToChecker) return;

    try {
      setSubmittingToChecker(true);
      await svc.submitToChecker({
        payrollRunId: run.payroll_run_id,
        submittedBy: Number(loggedUser.user_id),
        userName: [loggedUser.user_fname, loggedUser.user_lname].filter(Boolean).join(" "),
      });

      toast.success("Payroll Submitted to Checker.");
      setRun((p) => (p ? { ...p, status: "PENDING_CHECKER" } : p));
    } catch (e: unknown) {
      const err = e as Error;
      toast.error(err?.message || "Failed to submit payroll to checker");
    } finally {
      setSubmittingToChecker(false);
    }
  }

  const startOver = useCallback(() => {
    setConfig(DEFAULT_CONFIG);
    setRun(null);
    setWs(null);
    setHoldMap(new Map());
    setPostedMap(new Map());
    setFlagsMap(new Map());
    setStep(1);
  }, []);


  useEffect(() => {
    const handler = () => startOver();
    window.addEventListener("payroll-run:confirm-start-over", handler as EventListener);
    return () =>
      window.removeEventListener(
        "payroll-run:confirm-start-over",
        handler as EventListener,
      );
  }, [startOver]);

  const busy = loadingMaster || loadingWs || step === 3;
  const canPost = Boolean(run) && (run?.status === "DRAFT" || run?.status === "REJECTED") && step === 4;

  if (loadingMaster) {
    return (
      <DashboardLayout>
        <div className="mx-auto w-full max-w-7xl space-y-6 px-2 pb-10 sm:px-4">
          <Card className="p-6">
            <div className="space-y-4">
              <Skeleton className="h-8 w-[200px]" />
              <Skeleton className="h-4 w-[400px]" />
              <div className="flex gap-2 pt-2">
                 <Skeleton className="h-6 w-[80px] rounded-lg" />
                 <Skeleton className="h-6 w-[120px] rounded-lg" />
              </div>
            </div>
            <div className="flex justify-end pt-4">
               <Skeleton className="h-10 w-[120px]" />
            </div>
          </Card>
          
          <Card className="p-6">
              <div className="flex justify-between items-center mb-6">
                 <div className="space-y-2">
                    <Skeleton className="h-4 w-[100px]" />
                    <Skeleton className="h-3 w-[180px]" />
                 </div>
                 <div className="flex gap-2">
                    <Skeleton className="h-6 w-[100px] rounded-full" />
                    <Skeleton className="h-6 w-[100px] rounded-full" />
                 </div>
              </div>
              <div className="flex justify-between px-10">
                 <Skeleton className="h-10 w-10 rounded-full" />
                 <Skeleton className="h-10 w-10 rounded-full" />
                 <Skeleton className="h-10 w-10 rounded-full" />
                 <Skeleton className="h-10 w-10 rounded-full" />
              </div>
          </Card>

           <Card className="h-[400px] p-6">
              <div className="space-y-6">
                 <Skeleton className="h-10 w-full" />
                 <Skeleton className="h-[200px] w-full" />
              </div>
           </Card>
        </div>
      </DashboardLayout>
    )
  }

  const content = (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-2 pb-10 sm:px-4">
        {/* Header / Hero */}
        <Card className="relative overflow-hidden rounded-2xl border bg-card shadow-sm">
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-muted/60 via-transparent to-muted/30" />
          <div className="relative p-5 sm:p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                    Payroll Run
                  </h1>

                  <span className="rounded-full border bg-background/60 px-2.5 py-1 text-xs text-muted-foreground">
                    {stepLabel(step)}
                  </span>

                  {run ? (
                    <span
                      className={[
                        "rounded-full border px-2.5 py-1 text-xs font-medium",
                        statusClasses(run.status),
                      ].join(" ")}
                      title="Payroll run status"
                    >
                      {String(run.status ?? "—")}
                    </span>
                  ) : null}
                </div>

                <p className="max-w-2xl text-sm text-muted-foreground">
                  Data-driven payroll register using Attendance, Holidays,
                  Manual Entries, and Wage Profiles.
                </p>

                {run ? (
                  <div className="flex flex-wrap gap-2 pt-1 text-xs text-muted-foreground">
                    <span className="rounded-lg border bg-background/70 px-2 py-1">
                      Ref:{" "}
                      <span className="font-mono text-foreground">
                        {run.payroll_ref_no}
                      </span>
                    </span>
                    {selectedCutoff ? (
                      <span className="rounded-lg border bg-background/70 px-2 py-1">
                        Cutoff:{" "}
                        <span className="font-medium text-foreground">
                          {formatCutoffLabel(selectedCutoff)}
                        </span>
                      </span>
                    ) : null}
                    <span className="rounded-lg border bg-background/70 px-2 py-1">
                      Department:{" "}
                      <span className="font-medium text-foreground">
                        {selectedDepartment ? selectedDepartment.name : "None selected"}
                      </span>
                    </span>
                  </div>
                ) : null}

                {run?.remarks ? (
                  <div className="mt-2 rounded-lg bg-yellow-50 dark:bg-yellow-900/20 px-3 py-2 text-sm text-yellow-800 dark:text-yellow-200 border border-yellow-200 dark:border-yellow-800/50 whitespace-pre-wrap">
                    <div className="font-semibold mb-1">History / Remarks:</div>
                    {run.remarks}
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                {!isCheckerOrApprover && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      // ✅ Trigger shadcn AlertDialog when user is in Adjust step.
                      if (step === 2) {
                        window.dispatchEvent(
                          new CustomEvent("payroll-run:request-start-over"),
                        );
                        return;
                      }
                      startOver();
                    }}
                    disabled={busy}
                    className="gap-2"
                  >
                    <RefreshCcw className="h-4 w-4" />
                    Start Over
                  </Button>
                )}

                {step === 4 ? (
                  <Button
                    onClick={submitForChecking}
                    disabled={!canPost || submittingToChecker}
                    className="gap-2"
                  >
                    {submittingToChecker ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Submitting...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        Submit to Checker
                      </>
                    )}
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </Card>

        {/* Stepper */}
        <Card className="rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-sm font-semibold">Workflow</div>
              <div className="text-xs text-muted-foreground">
                Configure, adjust, compute, then review and post.
              </div>
            </div>

            <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
              <span className="inline-flex items-center gap-1 rounded-full border bg-muted/30 px-2 py-1">
                <ClipboardCheck className="h-3.5 w-3.5" />
                Draft-safe
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border bg-muted/30 px-2 py-1">
                <PlayCircle className="h-3.5 w-3.5" />
                Data-driven
              </span>
            </div>
          </div>

          <PayrollStepper activeStep={step} />
        </Card>

        {/* Password Dialog */}
        <PasswordDialog
          open={passwordDialogOpen}
          onOpenChange={setPasswordDialogOpen}
          onSubmit={handlePasswordSubmit}
        />

        {/* Step body */}
        <div className="space-y-6">
          {step === 1 ? (
            <Card className="rounded-2xl border bg-card shadow-sm">
              <div className="p-4 sm:p-6">
                <PayrollConfigStep
                  loading={loadingMaster || loadingWs}
                  config={config}
                  cutoffs={cutoffs}
                  departments={departments}
                  onChange={(patch) => setConfig((c) => ({ ...c, ...patch }))}
                  onNext={handleContinueClick}
                />
              </div>
            </Card>
          ) : null}

          {step === 2 && ws && computed ? (
            <Card className="rounded-2xl border bg-card shadow-sm">
              <div className="p-4 sm:p-6">
                <PayrollAdjustStep
                  cutoff={ws.cutoff}
                  department={ws.department}
                  run={run}
                  lines={computed.lines}
                  summary={computed.summary}
                  holdMap={holdMap}
                  postedMap={postedMap}
                  onToggleHold={toggleHold}
                  onRecompute={async () => {
                    try {
                      const updatedWorkspace = await svc.loadWorkspace({
                        cutoff: selectedCutoff!,
                        departmentId: config.departmentId,
                      });
                      setWs(updatedWorkspace);
                      toast.success("Payroll updated with latest adjustments.");
                    } catch (e: unknown) {
                      const err = e as Error;
                      toast.error(
                        err?.message || "Failed to reload payroll data",
                      );
                    }
                  }}
                  onNext={processAndSave}
                />
              </div>
            </Card>
          ) : null}

          {step === 3 ? (
            <Card className="rounded-2xl border bg-card shadow-sm">
              <div className="p-4 sm:p-6">
                <PayrollProcessStep />
              </div>
            </Card>
          ) : null}

          {step === 4 && computed ? (
            <Card className="rounded-2xl border bg-card shadow-sm">
              <div className="p-4 sm:p-6">
                <PayrollReviewStep
                  run={run}
                  rows={computed.lines}
                  summary={computed.summary}
                  onBackToAdjust={() => setStep(2)}
                  onStartOver={startOver}
                  onPost={submitForChecking}
                  postLabel="Submit to Checker"
                />
              </div>
            </Card>
          ) : null}
        </div>

        {/* Notes */}
        <Card className="rounded-2xl border bg-card shadow-sm">
          <div className="p-4 sm:p-6">
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold">Version notes</div>
                  <div className="text-xs text-muted-foreground">
                    Implementation details and current assumptions.
                  </div>
                </div>
                <span className="rounded-full border bg-muted/30 px-2.5 py-1 text-xs text-muted-foreground group-open:hidden">
                  Show
                </span>
                <span className="hidden rounded-full border bg-muted/30 px-2.5 py-1 text-xs text-muted-foreground group-open:inline-flex">
                  Hide
                </span>
              </summary>

              <div className="mt-4 rounded-xl border bg-muted/20 p-4">
                <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
                  <li>
                    Holiday/Rest Day premiums follow your finalized rules
                    (Regular: entitled/worked; Special: +30%; Sunday: +30%).
                  </li>
                  <li>
                    Night differential uses placeholder logic until{" "}
                    <code className="rounded bg-background px-1 py-0.5 text-xs text-foreground">
                      attendance_approval.night_diff_minutes
                    </code>{" "}
                    exists.
                  </li>
                  <li>
                    Government contributions are manual values split 50/50 per
                    cutoff.
                  </li>
                  <li>
                    Shortage deductions are encoded in{" "}
                    <code className="rounded bg-background px-1 py-0.5 text-xs text-foreground">
                      payroll_other_deductions
                    </code>{" "}
                    (category=SHORTAGE).
                  </li>
                </ul>
              </div>
            </details>
          </div>
        </Card>

        {/* Premium Labor Law Modal */}
        <Dialog open={showLaborLaw} onOpenChange={setShowLaborLaw}>
          <DialogContent className="sm:max-w-[550px] p-0 overflow-hidden border-none shadow-2xl rounded-2xl bg-background [&>button]:hidden">
            <div className="relative p-6 pb-5 bg-gradient-to-br from-indigo-50/80 via-background to-background dark:from-indigo-950/30 dark:via-background dark:to-background border-b border-indigo-100/50 dark:border-indigo-900/50">
              <div className="absolute top-0 right-0 p-6 opacity-10 pointer-events-none">
                <Scale className="w-24 h-24 text-indigo-500" />
              </div>
              <DialogHeader className="relative z-10 space-y-2">
                <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center mb-1 shadow-sm border border-indigo-200/50 dark:border-indigo-800/50">
                  <Scale className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                </div>
                <DialogTitle className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Labor Code of the Philippines
                </DialogTitle>
                <DialogDescription className="text-sm text-slate-600 dark:text-slate-400">
                  Important compliance reminder regarding wage payment frequency.
                </DialogDescription>
              </DialogHeader>
            </div>
            
            <div className="p-6 space-y-5 bg-slate-50/50 dark:bg-slate-900/20 max-h-[45vh] overflow-y-auto">
              <div className="bg-white dark:bg-slate-950 p-6 rounded-xl border border-slate-200/60 dark:border-slate-800/60 shadow-sm relative overflow-hidden">
                <div className="absolute left-0 top-0 bottom-0 w-1 bg-indigo-500"></div>
                <h4 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
                  <span className="text-indigo-600 dark:text-indigo-400">Art. 103.</span> Time of payment
                </h4>
                <div className="space-y-4 text-slate-700 dark:text-slate-300 leading-relaxed text-sm">
                  <p>
                    Wages shall be paid at least once every two (2) weeks or twice a month at intervals not exceeding <strong className="font-semibold text-slate-900 dark:text-slate-100">sixteen (16) days</strong>.
                  </p>
                  <p>
                    If on account of force majeure or circumstances beyond the employer&apos;s control, payment of wages on or within the time herein provided cannot be made, the employer shall pay the wages immediately after such force majeure or circumstances have ceased.
                  </p>
                  <p className="font-medium text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 p-3 rounded-lg border border-amber-200/50 dark:border-amber-900/50">
                    No employer shall make payment with less frequency than once a month.
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-950 p-6 rounded-xl border border-slate-200/60 dark:border-slate-800/60 shadow-sm relative overflow-hidden">
                <div className="absolute left-0 top-0 bottom-0 w-1 bg-rose-500"></div>
                <h4 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
                  <span className="text-rose-600 dark:text-rose-400">Strict Prohibition</span> on Delay of Payment
                </h4>
                <div className="space-y-4 text-slate-700 dark:text-slate-300 leading-relaxed text-sm">
                  <p>
                    The Labor Code strictly mandates the timely payment of wages. There is <strong className="font-semibold text-rose-600 dark:text-rose-400">no legal excuse</strong> for delayed payments outside of legitimate force majeure events.
                  </p>
                  <ul className="list-disc pl-5 space-y-2">
                    <li>Financial difficulties or &quot;cash flow problems&quot; are <strong>not considered valid legal grounds</strong> for delaying salary payments.</li>
                    <li>If a scheduled payday falls on a weekend or a holiday, wages must be released on the last working day prior to that date.</li>
                    <li>Failure to pay wages on time can result in labor complaints and penalties from the Department of Labor and Employment (DOLE).</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-background border-t flex justify-end">
              <Button 
                onClick={() => setShowLaborLaw(false)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-200 dark:shadow-none transition-all px-6 rounded-lg font-medium"
              >
                Acknowledge & Continue
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
  );

  if (embedded) return content;
  return <DashboardLayout>{content}</DashboardLayout>;
}

export default function PayrollRunModule({
  showLaborLawModal = true,
  embedded = false,
}: {
  showLaborLawModal?: boolean;
  embedded?: boolean;
}) {
  const [industryLoading, setIndustryLoading] = useState(true);
  const [isGovernment, setIsGovernment] = useState(false);

  useEffect(() => {
    let active = true;
    async function checkIndustry() {
      try {
        const res = await fetch(
          "/api/departments?path=" +
            encodeURIComponent("/items/general_setting?filter[setting_key][_eq]=payroll_industry")
        );
        if (res.ok) {
          const json = await res.json();
          const rows = json?.data || [];
          if (active && rows.length > 0 && rows[0]?.setting_value) {
            const val = String(rows[0].setting_value).trim().toLowerCase();
            if (val === "government" || val === "lgu") {
              setIsGovernment(true);
            }
          }
        }
      } catch (err) {
        console.error("Failed to check payroll industry:", err);
      } finally {
        if (active) {
          setIndustryLoading(false);
        }
      }
    }
    checkIndustry();
    return () => {
      active = false;
    };
  }, []);

  if (industryLoading) {
    const skeleton = (
      <div className="space-y-4 p-4">
        <div className="rounded-xl border border-slate-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 shadow-sm space-y-4">
          <div className="flex justify-between items-center">
            <div className="space-y-2">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-96" />
            </div>
            <Skeleton className="h-9 w-28" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-4">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        </div>
      </div>
    );
    return embedded ? skeleton : <DashboardLayout>{skeleton}</DashboardLayout>;
  }

  if (isGovernment) {
    return <LguPayrollRunModule embedded={embedded} />;
  }

  return <PrivatePayrollRunContent showLaborLawModal={showLaborLawModal} embedded={embedded} />;
}
