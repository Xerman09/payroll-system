"use client";

import React from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileSearch,
  FileText,
  Folders,
  GraduationCap,
  HandCoins,
  Layers,
  LayoutDashboard,
  LineChart,
  PhilippinePeso,
  PiggyBank,
  Send,
  Settings,
  Users,
} from "lucide-react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { getLoggedUser } from "@/lib/auth";

interface UnifiedModuleCard {
  title: string;
  description: string;
  href: string;
  icon: React.ElementType;
  accent: string;
  group: "Approvals & Dispatch" | "Unified Reports";
}

const UNIFIED_MODULES: UnifiedModuleCard[] = [
  {
    title: "Unified Dashboard",
    description: "Consolidated executive overview of headcount, cutoff progress, payroll totals, and pending approvals.",
    href: "/unified/dashboard",
    icon: LayoutDashboard,
    accent: "text-primary bg-primary/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Payroll Run",
    description: "Run, adjust, process, and submit payroll across any business unit.",
    href: "/unified/payroll-run",
    icon: Calculator,
    accent: "text-primary bg-primary/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Payroll Run V2",
    description: "Overall consolidated payroll run across all companies and departments.",
    href: "/unified/payroll-run-v2",
    icon: Calculator,
    accent: "text-emerald-600 bg-emerald-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Payroll Checking",
    description: "Review, verify, hold, or reject submitted payroll runs per company.",
    href: "/unified/payroll-checking",
    icon: FileSearch,
    accent: "text-blue-600 bg-blue-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Attendance Approval",
    description: "Approve daily and cutoff attendance logs across all connected entities.",
    href: "/unified/attendance-approval",
    icon: ClipboardCheck,
    accent: "text-blue-600 bg-blue-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Edit Attendance",
    description: "Manually adjust employee time-in/out timestamps, lunch, and break logs per company.",
    href: "/unified/edit-attendance",
    icon: Clock,
    accent: "text-orange-600 bg-orange-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Change Request Approval",
    description: "Review and approve employee attendance change requests with attachments.",
    href: "/unified/change-requests",
    icon: FileSearch,
    accent: "text-indigo-600 bg-indigo-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Overtime Approval",
    description: "Review, approve, or reject filed overtime requests across all hubs.",
    href: "/unified/overtime-approval",
    icon: Clock,
    accent: "text-amber-600 bg-amber-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Leave Approval",
    description: "Process employee leave applications across every business unit.",
    href: "/unified/leave-approval",
    icon: Calendar,
    accent: "text-emerald-600 bg-emerald-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Undertime Approval",
    description: "Approve or reject undertime requests across all companies.",
    href: "/unified/undertime-approval",
    icon: CheckCircle2,
    accent: "text-teal-600 bg-teal-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Payslip Dispatch",
    description: "Bulk-generate and email processed PDF payslips across all entities.",
    href: "/unified/payslip-dispatch",
    icon: Send,
    accent: "text-cyan-600 bg-cyan-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Payroll Records",
    description: "Inspect historical posted runs, top sheets, and bank/cash registers per company.",
    href: "/unified/payroll-records",
    icon: Folders,
    accent: "text-blue-600 bg-blue-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "User Management",
    description: "Manage employees and register new users across all business units.",
    href: "/unified/users",
    icon: Users,
    accent: "text-violet-600 bg-violet-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Department Management",
    description: "Register departments, configure schedules, and toggle payroll inclusion per company.",
    href: "/unified/departments",
    icon: Building2,
    accent: "text-sky-600 bg-sky-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Compensation Management",
    description: "Manage employee wage profiles, daily/monthly rates, allowances, loans, and salary grades per company.",
    href: "/unified/compensation",
    icon: PhilippinePeso,
    accent: "text-emerald-600 bg-emerald-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Minimum Wage Update",
    description: "Review affected employees and apply bulk minimum wage adjustments per company.",
    href: "/unified/minimum-wage-update",
    icon: PhilippinePeso,
    accent: "text-amber-600 bg-amber-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Salary Grade Registration",
    description: "Register salary grades, manage grade steps, and maintain salary schedules per company.",
    href: "/unified/salary-grade-registration",
    icon: GraduationCap,
    accent: "text-indigo-600 bg-indigo-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Benefits Management",
    description: "Configure SSS, PhilHealth, and Pag-IBIG cutoff settings, contributions, and benefit loans per company.",
    href: "/unified/benefits",
    icon: HandCoins,
    accent: "text-teal-600 bg-teal-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "COOP",
    description: "Manage cooperative member savings, loans, and amortizations per company.",
    href: "/unified/coop",
    icon: PiggyBank,
    accent: "text-pink-600 bg-pink-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "System Settings",
    description: "Configure per-company payroll rates, special holiday policy, minimum wage, and workflow.",
    href: "/unified/settings",
    icon: Settings,
    accent: "text-slate-600 bg-slate-500/10",
    group: "Approvals & Dispatch",
  },
  {
    title: "Payroll Status",
    description: "Track payroll run completion and posting status per company.",
    href: "/unified/payroll-status",
    icon: LineChart,
    accent: "text-violet-600 bg-violet-500/10",
    group: "Unified Reports",
  },
  {
    title: "Payroll Report",
    description: "Generate and export detailed payroll summary reports per company.",
    href: "/unified/payroll-report",
    icon: FileText,
    accent: "text-blue-600 bg-blue-500/10",
    group: "Unified Reports",
  },
  {
    title: "Overtime Report",
    description: "Review and export employee overtime hours and pay reports per company.",
    href: "/unified/overtime-report",
    icon: Clock,
    accent: "text-amber-600 bg-amber-500/10",
    group: "Unified Reports",
  },
  {
    title: "Undertime Report",
    description: "Review and export employee undertime minutes and deduction reports per company.",
    href: "/unified/undertime-report",
    icon: Clock,
    accent: "text-orange-600 bg-orange-500/10",
    group: "Unified Reports",
  },
  {
    title: "Employee Cutoff Summary",
    description: "Consolidated cutoff earnings and deductions summary per employee.",
    href: "/unified/employee-cutoff",
    icon: Users,
    accent: "text-sky-600 bg-sky-500/10",
    group: "Unified Reports",
  },
  {
    title: "13th Month Pay",
    description: "Multi-entity 13th month pay computation and consolidated overview.",
    href: "/unified/thirteenth-month",
    icon: HandCoins,
    accent: "text-emerald-600 bg-emerald-500/10",
    group: "Unified Reports",
  },
  {
    title: "Benefit Logs",
    description: "Consolidated SSS, PhilHealth, and Pag-IBIG contribution logs.",
    href: "/unified/benefits-logs",
    icon: PiggyBank,
    accent: "text-rose-600 bg-rose-500/10",
    group: "Unified Reports",
  },
  {
    title: "Leave Report",
    description: "Cross-entity employee leave utilization and balance report.",
    href: "/unified/leave-report",
    icon: FileText,
    accent: "text-orange-600 bg-orange-500/10",
    group: "Unified Reports",
  },
  {
    title: "Employee Salaries",
    description: "Master daily and monthly employee salary directory across all entities.",
    href: "/unified/employee-salary",
    icon: PhilippinePeso,
    accent: "text-blue-600 bg-blue-500/10",
    group: "Unified Reports",
  },
];

export default function UnifiedHubModule() {
  const router = useRouter();

  const handleOpen = (href: string) => {
    const logged = getLoggedUser() as { user_id?: number; id?: number } | null;
    const uid = logged?.user_id ?? logged?.id;
    router.push(uid ? `${href}/${uid}` : href);
  };

  return (
    <DashboardLayout>
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Layers className="h-5 w-5" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight">Unified Hub</h1>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage cross-entity approvals, payslip dispatch, and consolidated reports from one workspace.
            </p>
          </div>
        </div>

        <Separator />

        {(["Approvals & Dispatch", "Unified Reports"] as const).map((group) => {
          const items = UNIFIED_MODULES.filter((m) => m.group === group);
          return (
            <section key={group} className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {group}
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((mod) => {
                  const Icon = mod.icon;
                  return (
                    <Card
                      key={mod.href}
                      onClick={() => handleOpen(mod.href)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleOpen(mod.href);
                        }
                      }}
                      className="group cursor-pointer rounded-2xl border shadow-xs transition-all hover:border-primary/40 hover:shadow-md active:scale-[0.99]"
                    >
                      <CardContent className="flex items-start gap-4 p-5">
                        <div
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${mod.accent}`}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-semibold text-sm text-foreground group-hover:text-primary transition-colors">
                              {mod.title}
                            </h3>
                            <ChevronRight className="h-4 w-4 text-muted-foreground/50 group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0" />
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                            {mod.description}
                          </p>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </DashboardLayout>
  );
}
