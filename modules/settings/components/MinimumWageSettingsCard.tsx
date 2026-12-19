"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  Calendar,
  Edit2,
  Loader2,
  PhilippinePeso,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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

export interface MinimumWageEntry {
  id: string;
  daily_rate: number;
  effective_date: string; // YYYY-MM-DD
  region: string;
  remarks: string;
  created_at: string;
}

type GeneralSettingRow = {
  setting_key: string;
  setting_value: string;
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

function sortEntriesDesc(list: MinimumWageEntry[]): MinimumWageEntry[] {
  return [...list].sort((a, b) => {
    const cmp = b.effective_date.localeCompare(a.effective_date);
    if (cmp !== 0) return cmp;
    return b.created_at.localeCompare(a.created_at);
  });
}

function resolveActiveEntry(list: MinimumWageEntry[], todayYmd: string): MinimumWageEntry | null {
  const sorted = sortEntriesDesc(list);
  const effective = sorted.find((e) => e.effective_date && e.effective_date <= todayYmd);
  return effective ?? sorted[0] ?? null;
}

export function MinimumWageSettingsCard() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [entries, setEntries] = useState<MinimumWageEntry[]>([]);

  // Add / Edit modal state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formDailyRate, setFormDailyRate] = useState("");
  const [formEffectiveDate, setFormEffectiveDate] = useState(() =>
    format(new Date(), "yyyy-MM-dd")
  );
  const [formRegion, setFormRegion] = useState("");
  const [formRemarks, setFormRemarks] = useState("");

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<MinimumWageEntry | null>(null);

  const todayYmd = useMemo(() => format(new Date(), "yyyy-MM-dd"), []);

  const loadMinimumWage = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/general-settings?prefix=payroll_minimum_wage", {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load minimum wage settings");
      }

      const rows: GeneralSettingRow[] = Array.isArray(json?.data) ? json.data : [];
      const map = new Map<string, string>();
      for (const r of rows) {
        if (r.setting_key) map.set(r.setting_key, String(r.setting_value ?? ""));
      }

      let parsedHistory: MinimumWageEntry[] = [];
      const rawHistory = map.get("payroll_minimum_wage_history");
      if (rawHistory) {
        try {
          const arr = JSON.parse(rawHistory);
          if (Array.isArray(arr)) {
            parsedHistory = arr
              .filter((x) => x && typeof x === "object" && Number.isFinite(Number(x.daily_rate)))
              .map((x) => ({
                id: String(x.id || `${x.effective_date}-${x.daily_rate}`),
                daily_rate: Number(x.daily_rate),
                effective_date: String(x.effective_date || ""),
                region: String(x.region || ""),
                remarks: String(x.remarks || ""),
                created_at: String(x.created_at || new Date().toISOString()),
              }));
          }
        } catch {
          parsedHistory = [];
        }
      }

      // If history is empty but scalar daily rate exists (> 0), hydrate one entry
      if (parsedHistory.length === 0) {
        const scalarRate = parseFloat(map.get("payroll_minimum_wage_daily") || "0");
        const scalarDate = map.get("payroll_minimum_wage_effective_date") || "";
        const scalarRegion = map.get("payroll_minimum_wage_region") || "";
        if (Number.isFinite(scalarRate) && scalarRate > 0) {
          parsedHistory = [
            {
              id: `legacy-${scalarDate || todayYmd}`,
              daily_rate: scalarRate,
              effective_date: scalarDate || todayYmd,
              region: scalarRegion,
              remarks: "",
              created_at: new Date().toISOString(),
            },
          ];
        }
      }

      setEntries(sortEntriesDesc(parsedHistory));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load minimum wage setup";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [todayYmd]);

  useEffect(() => {
    void loadMinimumWage();
  }, [loadMinimumWage]);

  const activeEntry = useMemo(
    () => resolveActiveEntry(entries, todayYmd),
    [entries, todayYmd]
  );

  const persistEntries = async (nextEntries: MinimumWageEntry[], successMsg: string) => {
    const sorted = sortEntriesDesc(nextEntries);
    const active = resolveActiveEntry(sorted, todayYmd);

    setSaving(true);
    try {
      const res = await fetch("/api/general-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [
            {
              setting_key: "payroll_minimum_wage_daily",
              setting_value: active ? active.daily_rate.toFixed(2) : "0",
            },
            {
              setting_key: "payroll_minimum_wage_effective_date",
              setting_value: active ? active.effective_date : "",
            },
            {
              setting_key: "payroll_minimum_wage_region",
              setting_value: active ? active.region : "",
            },
            {
              setting_key: "payroll_minimum_wage_history",
              setting_value: JSON.stringify(sorted),
            },
          ],
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to save minimum wage settings");
      }
      setEntries(sorted);
      toast.success(successMsg);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save minimum wage settings";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const openAddDialog = () => {
    setEditingId(null);
    setFormDailyRate("");
    setFormEffectiveDate(todayYmd);
    setFormRegion(activeEntry?.region || "");
    setFormRemarks("");
    setDialogOpen(true);
  };

  const openEditDialog = (entry: MinimumWageEntry) => {
    setEditingId(entry.id);
    setFormDailyRate(String(entry.daily_rate));
    setFormEffectiveDate(entry.effective_date);
    setFormRegion(entry.region);
    setFormRemarks(entry.remarks);
    setDialogOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const rate = parseFloat(formDailyRate);
    if (!Number.isFinite(rate) || rate <= 0) {
      toast.error("Please enter a valid daily minimum wage greater than 0.");
      return;
    }
    if (!formEffectiveDate) {
      toast.error("Please select an effectivity date.");
      return;
    }

    let next: MinimumWageEntry[];
    if (editingId) {
      next = entries.map((item) =>
        item.id === editingId
          ? {
              ...item,
              daily_rate: Math.round(rate * 100) / 100,
              effective_date: formEffectiveDate,
              region: formRegion.trim(),
              remarks: formRemarks.trim(),
            }
          : item
      );
    } else {
      const newEntry: MinimumWageEntry = {
        id: `mw-${Date.now()}`,
        daily_rate: Math.round(rate * 100) / 100,
        effective_date: formEffectiveDate,
        region: formRegion.trim(),
        remarks: formRemarks.trim(),
        created_at: new Date().toISOString(),
      };
      next = [newEntry, ...entries];
    }

    await persistEntries(
      next,
      editingId ? "Minimum wage entry updated." : "Minimum wage rate added."
    );
    setDialogOpen(false);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const next = entries.filter((item) => item.id !== deleteTarget.id);
    await persistEntries(next, "Minimum wage entry deleted.");
    setDeleteTarget(null);
  };

  const getEntryStatus = (entry: MinimumWageEntry): "active" | "scheduled" | "past" => {
    if (entry.effective_date > todayYmd) return "scheduled";
    if (activeEntry && entry.id === activeEntry.id) return "active";
    return "past";
  };

  return (
    <>
      <Card className="border-none shadow-sm bg-white dark:bg-gray-900/50">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <PhilippinePeso className="h-4 w-4 text-primary" />
              Minimum Wage Setup & Effectivity Dates
            </CardTitle>
            <CardDescription>
              Configure statutory daily minimum pay rates with effectivity dates and maintain wage order history.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={openAddDialog}
            disabled={loading || saving}
            className="gap-1.5"
          >
            <Plus className="h-4 w-4" />
            Add Minimum Wage
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-8 gap-2 text-muted-foreground text-sm">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              Loading minimum wage configuration...
            </div>
          ) : (
            <>
              {/* Current Active Minimum Wage Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl border border-primary/20 bg-primary/5">
                  <div className="text-[11px] font-bold uppercase text-muted-foreground">
                    Current Effective Daily Rate
                  </div>
                  <div className="mt-1 text-2xl font-bold font-mono text-primary">
                    {activeEntry ? formatPhp(activeEntry.daily_rate) : "Not Set"}
                  </div>
                  {activeEntry && (
                    <div className="text-xs text-muted-foreground mt-0.5 font-mono">
                      {formatPhp(activeEntry.daily_rate / 8)} / hr (8h basis)
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl border bg-muted/20">
                  <div className="text-[11px] font-bold uppercase text-muted-foreground">
                    Effectivity Date
                  </div>
                  <div className="mt-1 text-lg font-semibold flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-primary" />
                    {activeEntry ? formatDisplayDate(activeEntry.effective_date) : "—"}
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {activeEntry && activeEntry.effective_date > todayYmd
                      ? "Scheduled upcoming rate"
                      : activeEntry
                        ? "Currently in effect"
                        : "Add a minimum wage rate to activate"}
                  </div>
                </div>

                <div className="p-4 rounded-xl border bg-muted/20">
                  <div className="text-[11px] font-bold uppercase text-muted-foreground">
                    Region / Wage Order
                  </div>
                  <div className="mt-1 text-base font-semibold truncate">
                    {activeEntry?.region || "—"}
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {entries.length} recorded rate{entries.length === 1 ? "" : "s"}
                  </div>
                </div>
              </div>

              {/* Wage Order History Table */}
              {entries.length > 0 && (
                <div className="rounded-md border overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="font-semibold">Effectivity Date</TableHead>
                        <TableHead className="font-semibold text-right">Daily Rate</TableHead>
                        <TableHead className="font-semibold text-right">Hourly (÷8)</TableHead>
                        <TableHead className="font-semibold">Region / Wage Order</TableHead>
                        <TableHead className="font-semibold">Remarks</TableHead>
                        <TableHead className="font-semibold">Status</TableHead>
                        <TableHead className="font-semibold text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {entries.map((entry) => {
                        const status = getEntryStatus(entry);
                        return (
                          <TableRow key={entry.id}>
                            <TableCell className="font-medium whitespace-nowrap">
                              {formatDisplayDate(entry.effective_date)}
                            </TableCell>
                            <TableCell className="text-right font-mono font-semibold">
                              {formatPhp(entry.daily_rate)}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs text-muted-foreground">
                              {formatPhp(entry.daily_rate / 8)}
                            </TableCell>
                            <TableCell className="text-sm">
                              {entry.region || "—"}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground max-w-[200px] truncate">
                              {entry.remarks || "—"}
                            </TableCell>
                            <TableCell>
                              {status === "active" ? (
                                <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30">
                                  Active
                                </Badge>
                              ) : status === "scheduled" ? (
                                <Badge className="bg-blue-500/15 text-blue-600 border-blue-500/30">
                                  Scheduled
                                </Badge>
                              ) : (
                                <Badge variant="secondary">Past</Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  disabled={saving}
                                  onClick={() => openEditDialog(entry)}
                                  title="Edit"
                                >
                                  <Edit2 className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                                  disabled={saving}
                                  onClick={() => setDeleteTarget(entry)}
                                  title="Delete"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Minimum Wage Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => !saving && setDialogOpen(open)}>
        <DialogContent className="w-[95vw] sm:max-w-md">
          <form onSubmit={handleSubmitForm}>
            <DialogHeader>
              <DialogTitle>
                {editingId ? "Edit Minimum Wage Rate" : "Add Minimum Wage Rate"}
              </DialogTitle>
              <DialogDescription>
                Set the statutory daily minimum pay and its effectivity date. Future dates will be marked as Scheduled until effective.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <Label htmlFor="mw-daily-rate">Daily Minimum Wage (PHP)</Label>
                <Input
                  id="mw-daily-rate"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="e.g. 645.00"
                  value={formDailyRate}
                  onChange={(e) => setFormDailyRate(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="mw-effective-date">Effectivity Date</Label>
                <Input
                  id="mw-effective-date"
                  type="date"
                  value={formEffectiveDate}
                  onChange={(e) => setFormEffectiveDate(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="mw-region">Region / Wage Order (Optional)</Label>
                <Input
                  id="mw-region"
                  type="text"
                  placeholder="e.g. Region I / Wage Order No. RB-I-23"
                  value={formRegion}
                  onChange={(e) => setFormRegion(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="mw-remarks">Remarks (Optional)</Label>
                <Input
                  id="mw-remarks"
                  type="text"
                  placeholder="e.g. Tranche 1 / Non-Agriculture"
                  value={formRemarks}
                  onChange={(e) => setFormRemarks(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
                {editingId ? "Update Rate" : "Save Rate"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && !saving && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Minimum Wage Entry?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove the{" "}
              <span className="font-semibold">
                {deleteTarget ? formatPhp(deleteTarget.daily_rate) : ""}
              </span>{" "}
              minimum wage entry effective{" "}
              <span className="font-semibold">
                {deleteTarget ? formatDisplayDate(deleteTarget.effective_date) : ""}
              </span>
              ?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDelete();
              }}
              disabled={saving}
              className="bg-destructive hover:bg-destructive/90 text-white"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
