// modules/thirteenth-month-basic/ThirteenthMonthBasicModule.tsx
"use client";

import React, { useState, useEffect, useCallback } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/components/ui/card";
import type {
  BasicThirteenthMonthHeader,
  BasicThirteenthMonthLine,
  BasicThirteenthMonthSummary,
  BasicManualAdjustment,
} from "./types";
import {
  loadBasic13thWorkspace,
  computeBasicEmployeeLines,
  BasicWorkspaceData,
} from "./providers/thirteenthMonthBasicService";
import {
  fetchBasic13thConfig,
  saveBasic13thConfig,
  fetchBasic13thAdjustments,
  saveBasic13thAdjustments,
} from "./providers/thirteenthMonthBasicApi";
import { BasicHeaderCard } from "./components/BasicHeaderCard";
import { BasicThirteenthMonthTable } from "./components/BasicThirteenthMonthTable";
import { BasicConfigModal } from "./components/BasicConfigModal";
import { BasicCalculationDetailModal } from "./components/BasicCalculationDetailModal";
import {
  export13thMonthExcel,
  formatCutoffHeaderLabel,
  type Excel13thRow,
} from "@/lib/thirteenthMonthExcel";

const currentYear = new Date().getFullYear();
const defaultStartDate = `${currentYear}-01-01`;
const defaultEndDate = `${currentYear}-12-31`;

const initialHeader: BasicThirteenthMonthHeader = {
  id: "basic-batch-current",
  batch_number: `13TH-BASIC-${currentYear}-01`,
  title: `${currentYear} 13th Month Pay (Actual Basic Salary)`,
  year: currentYear,
  start_date: defaultStartDate,
  end_date: defaultEndDate,
  divisor: 12,
  deduct_late_undertime: true,
  include_paid_leave: false,
  forecasted_months: [`${currentYear}-12`],
  status: "CALCULATED",
  department_filter: "ALL",
  notes: "DOLE PD 851 statutory computation: Total Basic Salary Earned ÷ 12",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

interface ThirteenthMonthBasicModuleProps {
  initialUserId?: string | number;
}

export default function ThirteenthMonthBasicModule({
  initialUserId,
}: ThirteenthMonthBasicModuleProps = {}) {
  const [loading, setLoading] = useState(true);
  const [recalculating, setRecalculating] = useState(false);
  const [workspace, setWorkspace] = useState<BasicWorkspaceData | null>(null);

  const [header, setHeader] = useState<BasicThirteenthMonthHeader>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("13th_month_basic_header_config");
        if (saved) return { ...initialHeader, ...JSON.parse(saved) };
      } catch {}
    }
    return initialHeader;
  });

  const [manualAdjustments, setManualAdjustments] = useState<
    Record<number, BasicManualAdjustment>
  >(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(`13th_month_basic_adjustments_${currentYear}`);
        return saved ? JSON.parse(saved) : {};
      } catch {
        return {};
      }
    }
    return {};
  });

  const [lines, setLines] = useState<BasicThirteenthMonthLine[]>([]);
  const [showInactive, setShowInactive] = useState(false);
  const [inactiveCount, setInactiveCount] = useState(0);
  const [summary, setSummary] = useState<BasicThirteenthMonthSummary>({
    total_employees: 0,
    active_employees: 0,
    on_hold_employees: 0,
    total_basic_earned: 0,
    total_gross_13th_month: 0,
    total_advances: 0,
    total_tax_withheld: 0,
    total_net_payout: 0,
    average_payout: 0,
  });

  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [detailModalLine, setDetailModalLine] = useState<BasicThirteenthMonthLine | null>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);

  // 1. Initial load
  useEffect(() => {
    let active = true;
    async function init() {
      try {
        setLoading(true);
        const ws = await loadBasic13thWorkspace();
        if (!active) return;
        setWorkspace(ws);

        let activeHeader = header;
        try {
          const savedServer = await fetchBasic13thConfig();
          if (savedServer && active) {
            activeHeader = { ...initialHeader, ...savedServer } as BasicThirteenthMonthHeader;
            setHeader(activeHeader);
            if (typeof window !== "undefined") {
              localStorage.setItem("13th_month_basic_header_config", JSON.stringify(activeHeader));
            }
          }
        } catch (e) {
          console.warn("Could not load basic 13th month config from DB:", e);
        }

        let activeAdjustments = manualAdjustments;
        try {
          const savedAdj = await fetchBasic13thAdjustments(activeHeader.year || currentYear);
          if (savedAdj && active) {
            activeAdjustments = savedAdj as Record<number, BasicManualAdjustment>;
            setManualAdjustments(activeAdjustments);
            if (typeof window !== "undefined") {
              localStorage.setItem(
                `13th_month_basic_adjustments_${activeHeader.year || currentYear}`,
                JSON.stringify(activeAdjustments)
              );
            }
          }
        } catch (e) {
          console.warn("Could not load basic 13th month adjustments from DB:", e);
        }

        const result = computeBasicEmployeeLines(activeHeader, ws, activeAdjustments, showInactive);
        if (active) {
          setLines(result.lines);
          setSummary(result.summary);
          setInactiveCount(result.inactiveCount);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to load basic 13th month workspace";
        toast.error(msg);
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUserId]);

  const runComputation = useCallback(
    (
      targetHeader: BasicThirteenthMonthHeader,
      targetWs: BasicWorkspaceData | null,
      targetAdj: Record<number, BasicManualAdjustment>,
      targetIncludeInactive: boolean
    ) => {
      if (!targetWs) return;
      const result = computeBasicEmployeeLines(targetHeader, targetWs, targetAdj, targetIncludeInactive);
      setLines(result.lines);
      setSummary(result.summary);
      setInactiveCount(result.inactiveCount);
    },
    []
  );

  const handleToggleShowInactive = () => {
    const next = !showInactive;
    setShowInactive(next);
    runComputation(header, workspace, manualAdjustments, next);
  };

  const handleSaveHeader = async (updated: BasicThirteenthMonthHeader) => {
    setHeader(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem("13th_month_basic_header_config", JSON.stringify(updated));
    }
    runComputation(updated, workspace, manualAdjustments, showInactive);

    const ok = await saveBasic13thConfig(updated as unknown as Record<string, unknown>);
    if (ok) {
      toast.success("Basic 13th month configuration saved and recalculated.");
    } else {
      toast.info("Recalculated locally (could not sync config to server).");
    }
  };

  const handleRecalculate = async () => {
    try {
      setRecalculating(true);
      const freshWs = await loadBasic13thWorkspace();
      setWorkspace(freshWs);
      runComputation(header, freshWs, manualAdjustments, showInactive);
      toast.success("Recalculated from latest posted payroll runs.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to recalculate";
      toast.error(msg);
    } finally {
      setRecalculating(false);
    }
  };

  const persistAdjustments = async (nextAdj: Record<number, BasicManualAdjustment>) => {
    setManualAdjustments(nextAdj);
    const yr = header.year || currentYear;
    if (typeof window !== "undefined") {
      localStorage.setItem(`13th_month_basic_adjustments_${yr}`, JSON.stringify(nextAdj));
    }
    runComputation(header, workspace, nextAdj, showInactive);
    await saveBasic13thAdjustments(yr, nextAdj as unknown as Record<string, unknown>);
  };

  const handleSaveAdjustment = async (userId: number, data: BasicManualAdjustment) => {
    const nextAdj = {
      ...manualAdjustments,
      [userId]: data,
    };
    await persistAdjustments(nextAdj);
  };

  const handleToggleHold = async (userId: number, currentHold: boolean) => {
    const existing = manualAdjustments[userId] || {};
    const nextAdj: Record<number, BasicManualAdjustment> = {
      ...manualAdjustments,
      [userId]: {
        ...existing,
        on_hold: !currentHold,
      },
    };
    await persistAdjustments(nextAdj);
    toast.success(!currentHold ? "Employee placed on hold." : "Employee released from hold.");
  };

  const handleExportCsv = () => {
    if (!lines.length) {
      toast.error("No records to export.");
      return;
    }

    const csvHeaders = [
      "User ID",
      "Employee Name",
      "Department",
      "Position",
      "Monthly Rate",
      "Cutoffs Count",
      "DB Actual Basic Earned",
      "Adjustment Amount",
      "Total Basic Earned",
      "Divisor",
      "Gross 13th Month",
      "Advance Deduction",
      "Taxable Excess",
      "Tax Withheld",
      "Net 13th Month",
      "Payment Method",
      "Status",
      "Remarks",
    ];

    const rows = lines.map((l) => [
      l.user_id,
      `"${l.employee_name.replace(/"/g, '""')}"`,
      `"${l.department_name.replace(/"/g, '""')}"`,
      `"${l.position.replace(/"/g, '""')}"`,
      l.monthly_salary.toFixed(2),
      l.cutoffs_count,
      l.db_actual_basic_earned.toFixed(2),
      l.adjustment_amount.toFixed(2),
      l.total_basic_earned.toFixed(2),
      l.divisor,
      l.computed_13th_month.toFixed(2),
      l.advance_deduction.toFixed(2),
      l.taxable_amount.toFixed(2),
      l.tax_withheld.toFixed(2),
      l.net_13th_month.toFixed(2),
      l.payment_method,
      l.on_hold ? "ON_HOLD" : "ACTIVE",
      `"${(l.remarks || "").replace(/"/g, '""')}"`,
    ]);

    const csvContent = [csvHeaders.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `13th-month-basic-salary-${header.year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported Basic Salary 13th Month CSV.");
  };

  const handleExportExcel = (targetLines: BasicThirteenthMonthLine[]) => {
    const exportList = targetLines.length > 0 ? targetLines : lines;
    if (!exportList.length) {
      toast.error("No records to export.");
      return;
    }

    const excelRows: Excel13thRow[] = exportList.map((l) => {
      const cutoffs = l.cutoff_breakdown.map((c) => {
        const key =
          c.cutoff_start && c.cutoff_end
            ? `${c.cutoff_start}_${c.cutoff_end}`
            : String(c.cutoff_id);
        return {
          key,
          label: formatCutoffHeaderLabel(c.cutoff_start, c.cutoff_end, c.cutoff_label),
          value: c.net_basic_earned,
        };
      });

      const forecastedMonths = l.monthly_breakdown
        .filter((m) => m.is_forecasted)
        .map((m) => ({
          key: `FORECAST_${m.month_key}`,
          label: `${m.month_short} ${m.month_key.slice(0, 4)} (Fixed)`,
          value: m.basic_earned,
        }));

      return {
        name: l.employee_name,
        hireDate: l.hire_date,
        cutoffs,
        forecastedMonths,
        totalBasis: l.total_basic_earned,
        total13th: l.net_13th_month,
      };
    });

    export13thMonthExcel({
      rows: excelRows,
      filename: `13th-month-basic-${header.year}.xlsx`,
      sheetName: `13th Month ${header.year}`,
      basisColumnLabel: "Total Basic Earned",
      totalColumnLabel: "Total (13th Month Pay)",
      isCurrencyCutoff: true,
    });
    toast.success("Exported 13th Month Pay Excel (.xlsx).");
  };

  const departmentOptions = (workspace?.departments || [])
    .filter((d) => {
      const del = d.is_delete;
      return !(del === 1 || del === true || del === "1");
    })
    .map((d) => ({
      id: (d.department_id || d.id) as number | string,
      name: String(d.department_name || d.name || "Unknown"),
    }));

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto space-y-6">
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-1"
        >
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            13th Month Pay (Basic Salary Computation)
          </h1>
          <p className="text-sm text-muted-foreground">
            Statutory DOLE PD 851 calculation based on actual basic salary earned across posted payroll runs divided by 12.
          </p>
        </motion.div>

        {loading ? (
          <div className="space-y-6">
            <Card className="p-6 rounded-2xl space-y-4">
              <Skeleton className="h-8 w-80" />
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <Skeleton className="h-24 rounded-xl" />
                <Skeleton className="h-24 rounded-xl" />
                <Skeleton className="h-24 rounded-xl" />
                <Skeleton className="h-24 rounded-xl" />
              </div>
            </Card>
            <Card className="p-6 rounded-2xl space-y-3">
              <Skeleton className="h-10 w-full rounded-xl" />
              <Skeleton className="h-64 w-full rounded-xl" />
            </Card>
          </div>
        ) : (
          <>
            <BasicHeaderCard
              header={header}
              summary={summary}
              onEditHeader={() => setConfigModalOpen(true)}
              onRecalculate={handleRecalculate}
              isRecalculating={recalculating}
            />

            <BasicThirteenthMonthTable
              lines={lines}
              departments={departmentOptions}
              showInactive={showInactive}
              inactiveCount={inactiveCount}
              onToggleShowInactive={handleToggleShowInactive}
              onOpenDetail={(line) => {
                setDetailModalLine(line);
                setDetailModalOpen(true);
              }}
              onToggleHold={handleToggleHold}
              onExportCsv={handleExportCsv}
              onExportExcel={handleExportExcel}
            />
          </>
        )}

        <BasicConfigModal
          open={configModalOpen}
          onOpenChange={setConfigModalOpen}
          currentHeader={header}
          departments={departmentOptions}
          onSave={handleSaveHeader}
        />

        <BasicCalculationDetailModal
          open={detailModalOpen}
          onOpenChange={setDetailModalOpen}
          line={detailModalLine}
          onSaveAdjustment={handleSaveAdjustment}
        />
      </div>
    </DashboardLayout>
  );
}
