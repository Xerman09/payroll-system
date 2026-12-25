"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Building2, Calculator, Loader2 } from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import PayrollRunModule from "@/modules/payroll-run/PayrollRunModule";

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

export default function UnifiedPayrollRunModule() {
  const [entities, setEntities] = useState<EntityOption[]>([]);
  const [loadingEntities, setLoadingEntities] = useState(true);
  const [activeCompanyId, setActiveCompanyId] = useState<string>("");
  const [pendingSwitchEntity, setPendingSwitchEntity] = useState<EntityOption | null>(null);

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
    setPendingSwitchEntity(entity);
  };

  const confirmSwitchCompany = () => {
    if (!pendingSwitchEntity) return;
    setCompanyCookie(pendingSwitchEntity.id);
    setActiveCompanyId(pendingSwitchEntity.id);
    toast.info(`Switched Payroll Run workspace to ${pendingSwitchEntity.name}`);
    setPendingSwitchEntity(null);
  };

  return (
    <DashboardLayout>
      <div className="mx-auto w-full max-w-7xl space-y-4 px-2 pt-4 sm:px-4">
        {/* Entity Switcher Header */}
        <Card className="rounded-2xl border bg-card shadow-sm">
          <CardContent className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
                  <Calculator className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold tracking-tight">Unified Payroll Run</h2>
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
                    Switch between business units to configure, adjust, process, and submit payroll runs without leaving Unified Workspace.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Building2 className="h-3.5 w-3.5" />
                <span>{entities.length} business units</span>
              </div>
            </div>

            {loadingEntities ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Loading business units...</span>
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

      {/* Embedded Payroll Run Wizard scoped to the selected entity */}
      {loadingEntities ? (
        <div className="mx-auto w-full max-w-7xl px-4 py-16 flex flex-col items-center justify-center text-muted-foreground gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <span className="text-sm">Initializing Unified Payroll Run...</span>
        </div>
      ) : activeCompanyId ? (
        <div className="pt-2">
          <PayrollRunModule
            key={activeCompanyId}
            embedded
            showLaborLawModal={false}
          />
        </div>
      ) : (
        <div className="mx-auto w-full max-w-7xl px-4 py-16 text-center text-sm text-muted-foreground">
          No business units available to run payroll.
        </div>
      )}

      <AlertDialog
        open={pendingSwitchEntity !== null}
        onOpenChange={(open) => !open && setPendingSwitchEntity(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Switch Business Unit?</AlertDialogTitle>
            <AlertDialogDescription>
              Switch Payroll Run from{" "}
              <span className="font-semibold text-foreground">
                {activeEntity?.name || "current company"}
              </span>{" "}
              to{" "}
              <span className="font-semibold text-foreground">
                {pendingSwitchEntity?.name}
              </span>
              ? Any unsaved adjustments in the current payroll step will be cleared.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay Here</AlertDialogCancel>
            <AlertDialogAction onClick={confirmSwitchCompany}>
              Switch Company
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
