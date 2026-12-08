// modules/unified/thirteenth-month/components/Unified13thCompanyTable.tsx
"use client";

import React from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  CheckCircle2,
  XCircle,
  Users,
  ArrowRight,
  Download,
} from "lucide-react";
import type { Company13thSummary } from "../types";

interface Unified13thCompanyTableProps {
  companies: Company13thSummary[];
  enterpriseTotalNet: number;
  onSelectCompany: (companyId: string) => void;
  onExportCompanyCsv: () => void;
}

function peso(v: number): string {
  return `₱${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function Unified13thCompanyTable({
  companies,
  enterpriseTotalNet,
  onSelectCompany,
  onExportCompanyCsv,
}: Unified13thCompanyTableProps) {
  const totalDisplayed = companies.reduce((s, c) => s + c.displayed_employees, 0);
  const totalBasic = companies.reduce((s, c) => s + c.total_basic_earned, 0);
  const totalGross = companies.reduce((s, c) => s + c.total_gross_13th, 0);
  const totalTax = companies.reduce((s, c) => s + c.total_tax_withheld, 0);
  const totalNet = companies.reduce((s, c) => s + c.total_net_13th, 0);

  return (
    <Card className="p-5 sm:p-6 rounded-2xl border-border/70 bg-card/80 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-foreground">Company-by-Company Breakdown</h3>
          <p className="text-xs text-muted-foreground">
            Consolidated 13th month pay liability across all connected enterprise entities.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onExportCompanyCsv}
          className="rounded-xl text-xs h-8 gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export Summary CSV
        </Button>
      </div>

      <div className="border border-border/60 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border/70 bg-muted/50 text-muted-foreground font-semibold">
                <th className="py-3 px-4 text-left">Company / Entity</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-3 text-right">Headcount</th>
                <th className="py-3 px-3 text-right">Total Basic Earned</th>
                <th className="py-3 px-3 text-right">Gross 13th</th>
                <th className="py-3 px-3 text-right">Tax Withheld</th>
                <th className="py-3 px-3 text-right">Net 13th Payout</th>
                <th className="py-3 px-3 text-right">Share %</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {companies.map((c) => {
                const sharePct =
                  enterpriseTotalNet > 0
                    ? Math.round((c.total_net_13th / enterpriseTotalNet) * 1000) / 10
                    : 0;
                return (
                  <tr key={c.company_id} className="hover:bg-muted/25 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: c.company_color }}
                        />
                        <div>
                          <div className="font-semibold text-foreground">{c.company_name}</div>
                          {!c.online && c.error && (
                            <div className="text-[10px] text-rose-600 dark:text-rose-400">
                              {c.error}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      {c.online ? (
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 gap-1"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Online
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30 gap-1"
                        >
                          <XCircle className="w-3 h-3" />
                          Offline
                        </Badge>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono">
                      <span className="font-semibold text-foreground">{c.displayed_employees}</span>
                      <span className="block text-[10px] text-muted-foreground">
                        {c.active_employees} act / {c.inactive_employees} inact
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-indigo-600 dark:text-indigo-400 font-medium">
                      {peso(c.total_basic_earned)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-foreground">
                      {peso(c.total_gross_13th)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-rose-600 dark:text-rose-400">
                      {c.total_tax_withheld > 0 ? peso(c.total_tax_withheld) : "—"}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {peso(c.total_net_13th)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-muted-foreground">
                      {sharePct.toFixed(1)}%
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!c.online || c.displayed_employees === 0}
                        onClick={() => onSelectCompany(c.company_id)}
                        className="h-7 px-2.5 rounded-lg text-[11px] gap-1 cursor-pointer"
                      >
                        <Users className="w-3 h-3" />
                        Inspect
                        <ArrowRight className="w-3 h-3" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border bg-muted/60 font-bold text-foreground">
                <td colSpan={2} className="py-3 px-4">
                  Enterprise Consolidated Total
                </td>
                <td className="py-3 px-3 text-right font-mono">{totalDisplayed}</td>
                <td className="py-3 px-3 text-right font-mono text-indigo-600 dark:text-indigo-400">
                  {peso(totalBasic)}
                </td>
                <td className="py-3 px-3 text-right font-mono">{peso(totalGross)}</td>
                <td className="py-3 px-3 text-right font-mono text-rose-600 dark:text-rose-400">
                  {peso(totalTax)}
                </td>
                <td className="py-3 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400 text-sm">
                  {peso(totalNet)}
                </td>
                <td className="py-3 px-3 text-right font-mono">100%</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </Card>
  );
}
