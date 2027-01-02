"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { Building2, GraduationCap, Loader2, PhilippinePeso } from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { WageModule } from "@/modules/wage/WageModule";

interface EntityOption {
  id: string;
  name: string;
  description: string;
  color: string;
}

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop()?.split(";").shift() ?? null;
  return null;
}

function setCompanyCookie(companyId: string) {
  const date = new Date();
  date.setTime(date.getTime() + 24 * 60 * 60 * 1000);
  document.cookie = `selected_company_id=${companyId}; expires=${date.toUTCString()}; path=/`;
}

export default function UnifiedCompensationManagementModule({
  initialTab,
}: {
  initialTab?: string;
} = {}) {
  const isSalaryGradeView =
    initialTab === "salary-grade-registration" || initialTab === "salary-grade";
  const [entities, setEntities] = useState<EntityOption[]>([]);
  const [loadingEntities, setLoadingEntities] = useState(true);
  const [activeCompanyId, setActiveCompanyId] = useState<string>("");

  useEffect(() => {
    let mounted = true;
    async function loadEntities() {
      try {
        setLoadingEntities(true);
        const res = await fetch("/api/entities", { cache: "no-store" });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success || !Array.isArray(json.data)) {
          throw new Error(json?.error || "Failed to load entities");
        }
        const list: EntityOption[] = json.data;
        if (!mounted) return;
        setEntities(list);

        const currentCookie = getCookie("selected_company_id");
        const matched = list.find((e) => e.id === currentCookie) ?? list[0] ?? null;
        if (matched) {
          setCompanyCookie(matched.id);
          setActiveCompanyId(matched.id);
        }
      } catch (err: unknown) {
        if (mounted) {
          toast.error(err instanceof Error ? err.message : "Failed to load companies");
        }
      } finally {
        if (mounted) setLoadingEntities(false);
      }
    }
    void loadEntities();
    return () => {
      mounted = false;
    };
  }, []);

  const activeEntity = useMemo(
    () => entities.find((e) => e.id === activeCompanyId) ?? null,
    [entities, activeCompanyId]
  );

  const handleSelectCompany = (entity: EntityOption) => {
    if (entity.id === activeCompanyId) return;
    setCompanyCookie(entity.id);
    setActiveCompanyId(entity.id);
    toast.info(
      `Switched ${isSalaryGradeView ? "Salary Grade Management" : "Compensation Management"} to ${entity.name}`
    );
  };

  return (
    <DashboardLayout>
      <div className="mx-auto w-full max-w-7xl space-y-4 px-2 pt-4 sm:px-4">
        {/* Per-Company Switcher Header */}
        <Card className="rounded-2xl border bg-card shadow-sm">
          <CardContent className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
                  {isSalaryGradeView ? (
                    <GraduationCap className="h-5 w-5" />
                  ) : (
                    <PhilippinePeso className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold tracking-tight">
                      {isSalaryGradeView
                        ? "Unified Salary Grade Registration & Management"
                        : "Unified Compensation Management"}
                    </h2>
                    {activeEntity && (
                      <Badge
                        variant="outline"
                        className="gap-1.5 font-medium"
                        style={{ borderColor: `${activeEntity.color}55` }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: activeEntity.color }}
                        />
                        {activeEntity.name}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {isSalaryGradeView
                      ? "Select a company below to register salary grades, manage grade steps, and maintain standardized salary schedules."
                      : "Select a company below to manage employee wage profiles, daily/monthly rates, allowances, loans, and salary grades."}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-muted-foreground shrink-0">
                <Building2 className="h-3.5 w-3.5" />
                <span>{entities.length} companies</span>
              </div>
            </div>

            {loadingEntities ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Loading companies...</span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {entities.map((entity) => {
                  const selected = entity.id === activeCompanyId;
                  return (
                    <Button
                      key={entity.id}
                      type="button"
                      size="sm"
                      variant={selected ? "default" : "outline"}
                      className="h-8 text-xs gap-1.5 rounded-full"
                      onClick={() => handleSelectCompany(entity)}
                    >
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: entity.color }}
                      />
                      <span>{entity.name}</span>
                    </Button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Embedded Wage / Compensation Management scoped to the selected company */}
      {loadingEntities ? (
        <div className="mx-auto w-full max-w-7xl px-4 py-16 flex flex-col items-center justify-center text-muted-foreground gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <span className="text-sm">Loading compensation management...</span>
        </div>
      ) : activeCompanyId ? (
        <div className="pt-4">
          <Suspense
            fallback={
              <div className="mx-auto w-full max-w-7xl px-4 py-12 flex items-center justify-center text-muted-foreground gap-2">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span className="text-sm">Loading wage profiles...</span>
              </div>
            }
          >
            <WageModule
              key={`${activeCompanyId}-${initialTab || "wage"}`}
              initialTab={initialTab}
              embedded
              companyName={activeEntity?.name}
            />
          </Suspense>
        </div>
      ) : (
        <div className="mx-auto w-full max-w-7xl px-4 py-16 text-center text-sm text-muted-foreground">
          No business units available to manage.
        </div>
      )}
    </DashboardLayout>
  );
}
