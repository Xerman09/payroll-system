"use client";

import React, { useEffect, useMemo, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  AlertTriangle,
  Calendar,
  Clock,
  Database,
  Loader2,
  Moon,
  Percent,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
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

type GeneralSettingRow = {
  id: number;
  setting_key: string;
  setting_value: string;
  created_at?: string | null;
  updated_at?: string | null;
};

/**
 * Form state stores human-friendly percentages (e.g. "125" for 125% = 1.25x, "10" for 10% = 0.10x)
 * and converts to/from the decimal multiplier format stored in Directus `general_setting`.
 */
interface PayrollPercentageFormState {
  // Overtime pay percentages (%)
  payroll_overtime_rate: string;
  payroll_ot_rate_rest_day: string;
  payroll_ot_rate_special_holiday: string;
  payroll_ot_rate_special_rest_day: string;
  payroll_ot_rate_regular_holiday: string;
  payroll_ot_rate_regular_rest_day: string;

  // Base holiday & rest day pay percentages (%)
  payroll_base_rate_rest_day: string;
  payroll_base_rate_special_holiday: string;
  payroll_base_rate_special_rest_day: string;
  payroll_base_rate_regular_holiday: string;
  payroll_base_rate_regular_rest_day: string;

  // Night differential & general rules
  payroll_night_diff_rate: string;
  payroll_night_diff_start_time: string;
  payroll_night_diff_end_time: string;
  payroll_ot_minimum_minutes: string;
  payroll_ot_incremental_minutes: string;
  payroll_max_working_hours: string;
  payroll_variance_threshold_pct: string;
  payroll_special_holiday_no_work_policy: string;
}

const MULTIPLIER_KEYS = new Set<keyof PayrollPercentageFormState>([
  "payroll_overtime_rate",
  "payroll_ot_rate_rest_day",
  "payroll_ot_rate_special_holiday",
  "payroll_ot_rate_special_rest_day",
  "payroll_ot_rate_regular_holiday",
  "payroll_ot_rate_regular_rest_day",
  "payroll_base_rate_rest_day",
  "payroll_base_rate_special_holiday",
  "payroll_base_rate_special_rest_day",
  "payroll_base_rate_regular_holiday",
  "payroll_base_rate_regular_rest_day",
  "payroll_night_diff_rate",
]);

const TIME_KEYS = new Set<keyof PayrollPercentageFormState>([
  "payroll_night_diff_start_time",
  "payroll_night_diff_end_time",
]);

const POLICY_KEYS = new Set<keyof PayrollPercentageFormState>([
  "payroll_special_holiday_no_work_policy",
]);

const DOLE_PCT_DEFAULTS: PayrollPercentageFormState = {
  payroll_overtime_rate: "125",
  payroll_ot_rate_rest_day: "169",
  payroll_ot_rate_special_holiday: "169",
  payroll_ot_rate_special_rest_day: "195",
  payroll_ot_rate_regular_holiday: "260",
  payroll_ot_rate_regular_rest_day: "338",
  payroll_base_rate_rest_day: "130",
  payroll_base_rate_special_holiday: "130",
  payroll_base_rate_special_rest_day: "150",
  payroll_base_rate_regular_holiday: "200",
  payroll_base_rate_regular_rest_day: "260",
  payroll_night_diff_rate: "10",
  payroll_night_diff_start_time: "22:00",
  payroll_night_diff_end_time: "06:00",
  payroll_ot_minimum_minutes: "30",
  payroll_ot_incremental_minutes: "30",
  payroll_max_working_hours: "12",
  payroll_variance_threshold_pct: "10",
  payroll_special_holiday_no_work_policy: "no_work_no_pay",
};

const FLAT_PCT_PRESET: PayrollPercentageFormState = {
  payroll_overtime_rate: "100",
  payroll_ot_rate_rest_day: "130",
  payroll_ot_rate_special_holiday: "130",
  payroll_ot_rate_special_rest_day: "150",
  payroll_ot_rate_regular_holiday: "200",
  payroll_ot_rate_regular_rest_day: "260",
  payroll_base_rate_rest_day: "100",
  payroll_base_rate_special_holiday: "100",
  payroll_base_rate_special_rest_day: "130",
  payroll_base_rate_regular_holiday: "200",
  payroll_base_rate_regular_rest_day: "200",
  payroll_night_diff_rate: "10",
  payroll_night_diff_start_time: "22:00",
  payroll_night_diff_end_time: "06:00",
  payroll_ot_minimum_minutes: "30",
  payroll_ot_incremental_minutes: "30",
  payroll_max_working_hours: "0",
  payroll_variance_threshold_pct: "10",
  payroll_special_holiday_no_work_policy: "no_work_no_pay",
};

const LGU_PCT_PRESET: PayrollPercentageFormState = {
  payroll_overtime_rate: "125",
  payroll_ot_rate_rest_day: "150",
  payroll_ot_rate_special_holiday: "150",
  payroll_ot_rate_special_rest_day: "150",
  payroll_ot_rate_regular_holiday: "200",
  payroll_ot_rate_regular_rest_day: "200",
  payroll_base_rate_rest_day: "130",
  payroll_base_rate_special_holiday: "130",
  payroll_base_rate_special_rest_day: "150",
  payroll_base_rate_regular_holiday: "200",
  payroll_base_rate_regular_rest_day: "260",
  payroll_night_diff_rate: "10",
  payroll_night_diff_start_time: "22:00",
  payroll_night_diff_end_time: "06:00",
  payroll_ot_minimum_minutes: "60",
  payroll_ot_incremental_minutes: "30",
  payroll_max_working_hours: "12",
  payroll_variance_threshold_pct: "10",
  payroll_special_holiday_no_work_policy: "no_work_no_pay",
};

function decimalToPctString(raw: string): string {
  const num = parseFloat(raw);
  if (!Number.isFinite(num)) return "0";
  const pct = Math.round(num * 10000) / 100;
  return Number.isInteger(pct) ? String(pct) : pct.toFixed(2).replace(/\.?0+$/, "");
}

function pctStringToDecimal(raw: string): string {
  const num = parseFloat(raw);
  if (!Number.isFinite(num)) return "0.00";
  return (num / 100).toFixed(2);
}

function formatUpdatedAt(dateStr?: string | null): string {
  if (!dateStr) return "Not updated yet";
  try {
    const parsed = parseISO(dateStr);
    if (!isValid(parsed)) return "Recently";
    return format(parsed, "MMM dd, yyyy • hh:mm a");
  } catch {
    return "Recently";
  }
}

type RateFieldConfig = {
  key: keyof PayrollPercentageFormState;
  label: string;
  helper: string;
  doleHint: string;
};

const OVERTIME_FIELDS: RateFieldConfig[] = [
  {
    key: "payroll_overtime_rate",
    label: "Regular Workday Overtime",
    helper: "Applied to OT hours on ordinary working days",
    doleHint: "DOLE: 125% (1.25×)",
  },
  {
    key: "payroll_ot_rate_rest_day",
    label: "Rest Day Overtime",
    helper: "OT hours worked on scheduled rest day (e.g. Sunday)",
    doleHint: "DOLE: 169% (1.69×)",
  },
  {
    key: "payroll_ot_rate_special_holiday",
    label: "Special Holiday Overtime",
    helper: "OT hours worked on Special Non-Working Holiday",
    doleHint: "DOLE: 169% (1.69×)",
  },
  {
    key: "payroll_ot_rate_special_rest_day",
    label: "Special Holiday + Rest Day OT",
    helper: "OT hours when Special Holiday falls on a Rest Day",
    doleHint: "DOLE: 195% (1.95×)",
  },
  {
    key: "payroll_ot_rate_regular_holiday",
    label: "Regular Holiday Overtime",
    helper: "OT hours worked on Regular Legal Holiday",
    doleHint: "DOLE: 260% (2.60×)",
  },
  {
    key: "payroll_ot_rate_regular_rest_day",
    label: "Regular Holiday + Rest Day OT",
    helper: "OT hours when Regular Holiday falls on a Rest Day",
    doleHint: "DOLE: 338% (3.38×)",
  },
];

const BASE_PREMIUM_FIELDS: RateFieldConfig[] = [
  {
    key: "payroll_base_rate_rest_day",
    label: "Rest Day Work (First 8 hrs)",
    helper: "Base pay percentage for regular hours worked on a rest day",
    doleHint: "DOLE: 130% (1.30×)",
  },
  {
    key: "payroll_base_rate_special_holiday",
    label: "Special Holiday Work (First 8 hrs)",
    helper: "Base pay percentage for regular hours on Special Holiday",
    doleHint: "DOLE: 130% (1.30×)",
  },
  {
    key: "payroll_base_rate_special_rest_day",
    label: "Special Holiday + Rest Day (First 8 hrs)",
    helper: "Base pay percentage when Special Holiday falls on Rest Day",
    doleHint: "DOLE: 150% (1.50×)",
  },
  {
    key: "payroll_base_rate_regular_holiday",
    label: "Regular Holiday Work (First 8 hrs)",
    helper: "Base pay percentage for regular hours on Regular Holiday",
    doleHint: "DOLE: 200% (2.00×)",
  },
  {
    key: "payroll_base_rate_regular_rest_day",
    label: "Regular Holiday + Rest Day (First 8 hrs)",
    helper: "Base pay percentage when Regular Holiday falls on Rest Day",
    doleHint: "DOLE: 260% (2.60×)",
  },
];

export function PayrollGeneralSettingsPanel() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [seedingAll, setSeedingAll] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [savedForm, setSavedForm] = useState<PayrollPercentageFormState>({ ...DOLE_PCT_DEFAULTS });
  const [form, setForm] = useState<PayrollPercentageFormState>({ ...DOLE_PCT_DEFAULTS });
  const [presetDialog, setPresetDialog] = useState<"dole" | "flat" | "lgu" | null>(null);

  const isDirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(savedForm), [form, savedForm]);

  useEffect(() => {
    void loadSettings();
  }, []);

  async function loadSettings() {
    setLoading(true);
    try {
      const res = await fetch("/api/general-settings?prefix=payroll_", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load payroll general settings");
      }

      const rows: GeneralSettingRow[] = Array.isArray(json?.data) ? json.data : [];
      const next: PayrollPercentageFormState = { ...DOLE_PCT_DEFAULTS };
      let latest: string | null = null;

      for (const row of rows) {
        const key = row.setting_key as keyof PayrollPercentageFormState;
        if (key in next && row.setting_value != null) {
          next[key] = MULTIPLIER_KEYS.has(key)
            ? decimalToPctString(String(row.setting_value))
            : String(row.setting_value);
        }
        if (row.updated_at) {
          if (!latest || new Date(row.updated_at) > new Date(latest)) {
            latest = row.updated_at;
          }
        }
      }

      setSavedForm(next);
      setForm(next);
      setLastUpdated(latest);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to load payroll settings";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  function handleChange(key: keyof PayrollPercentageFormState, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function applyPreset(preset: "dole" | "flat" | "lgu") {
    if (preset === "dole") {
      setForm({ ...DOLE_PCT_DEFAULTS });
      toast.info("DOLE standard percentages loaded. Click Save Settings to apply.");
    } else if (preset === "flat") {
      setForm({ ...FLAT_PCT_PRESET });
      toast.info("Flat 100% preset loaded. Click Save Settings to apply.");
    } else {
      setForm({ ...LGU_PCT_PRESET });
      toast.info("LGU preset loaded. Click Save Settings to apply.");
    }
    setPresetDialog(null);
  }

  async function handleSeedAllDatabases() {
    setSeedingAll(true);
    try {
      const res = await fetch("/api/general-settings/seed-all", { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to seed general_setting keys");
      }
      const results: Array<{
        name: string;
        ok: boolean;
        seededCount: number;
        error?: string | null;
      }> = Array.isArray(json?.results) ? json.results : [];
      const okCount = results.filter((r) => r.ok).length;
      const failed = results.filter((r) => !r.ok);
      const totalSeeded = Number(json?.totalSeeded ?? 0);

      if (okCount > 0) {
        toast.success(
          `Seeded ${totalSeeded} missing key${totalSeeded === 1 ? "" : "s"} across ${okCount}/${results.length} database${results.length === 1 ? "" : "s"}.`
        );
      }
      if (failed.length > 0) {
        toast.error(
          `${failed.length} database${failed.length === 1 ? "" : "s"} unreachable: ${failed
            .map((f) => f.name)
            .join(", ")}`
        );
      }
      await loadSettings();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to seed databases");
    } finally {
      setSeedingAll(false);
    }
  }

  async function handleSave() {
    // Validate numeric and time values
    for (const [rawKey, rawValue] of Object.entries(form)) {
      const key = rawKey as keyof PayrollPercentageFormState;
      if (TIME_KEYS.has(key)) {
        if (!rawValue || !rawValue.includes(":")) {
          toast.error(`Please enter a valid time for ${key}.`);
          return;
        }
        continue;
      }
      if (POLICY_KEYS.has(key)) {
        if (rawValue !== "no_work_no_pay" && rawValue !== "paid_if_present_before") {
          toast.error("Please select a valid Special Non-Working Holiday policy.");
          return;
        }
        continue;
      }
      const parsed = parseFloat(rawValue);
      if (!Number.isFinite(parsed) || parsed < 0) {
        toast.error(`Invalid value for ${key}: must be a non-negative number.`);
        return;
      }
    }

    setSaving(true);
    try {
      const items = (Object.entries(form) as Array<[keyof PayrollPercentageFormState, string]>).map(
        ([key, value]) => ({
          setting_key: key,
          setting_value: MULTIPLIER_KEYS.has(key) ? pctStringToDecimal(value) : value.trim(),
        })
      );

      const res = await fetch("/api/general-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to save payroll general settings");
      }

      setSavedForm({ ...form });
      setLastUpdated(new Date().toISOString());
      toast.success("Payroll general settings saved to general_setting.");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to save payroll settings";
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <Card className="border-none shadow-sm bg-white dark:bg-gray-900/50">
        <CardContent className="flex items-center justify-center py-16 gap-3 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <span className="text-sm font-medium">Loading payroll general settings...</span>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header / Presets Bar */}
      <Card className="border-none shadow-sm bg-white dark:bg-gray-900/50">
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg flex items-center gap-2">
              <Sliders className="h-5 w-5 text-primary" />
              Payroll Rate Percentages & General Rules
            </CardTitle>
            <CardDescription className="mt-1">
              Manage overtime, holiday, rest day, night differential, and variance percentages stored in{" "}
              <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded">general_setting</code>.
            </CardDescription>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>Last updated: {formatUpdatedAt(lastUpdated)}</span>
              {isDirty && (
                <Badge variant="outline" className="border-amber-500/40 text-amber-600 dark:text-amber-400">
                  Unsaved changes
                </Badge>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleSeedAllDatabases()}
              disabled={saving || seedingAll}
              title="Insert any missing payroll general_setting keys into all configured databases without overwriting existing values"
            >
              {seedingAll ? (
                <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
              ) : (
                <Database className="h-4 w-4 mr-1.5 text-blue-600" />
              )}
              {seedingAll ? "Seeding..." : "Seed All Databases"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPresetDialog("dole")}
              disabled={saving}
            >
              <ShieldCheck className="h-4 w-4 mr-1.5 text-emerald-600" />
              DOLE Standard
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPresetDialog("flat")}
              disabled={saving}
            >
              Flat 100%
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPresetDialog("lgu")}
              disabled={saving}
            >
              LGU
            </Button>
          </div>
        </CardHeader>
      </Card>

      {/* Overtime Percentages */}
      <Card className="border-none shadow-sm bg-white dark:bg-gray-900/50">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Clock className="h-4 w-4 text-primary" />
            Overtime Pay Percentages (%)
          </CardTitle>
          <CardDescription>
            Percentage of the employee&apos;s hourly rate applied to overtime hours for each day type.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {OVERTIME_FIELDS.map((field) => {
              const pctVal = parseFloat(form[field.key]) || 0;
              const multVal = (pctVal / 100).toFixed(2);
              return (
                <div
                  key={field.key}
                  className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950/30 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={field.key} className="text-sm font-semibold">
                      {field.label}
                    </Label>
                    <Badge variant="secondary" className="font-mono text-[11px]">
                      {multVal}×
                    </Badge>
                  </div>
                  <div className="relative">
                    <Input
                      id={field.key}
                      type="number"
                      step="1"
                      min="0"
                      value={form[field.key]}
                      onChange={(e) => handleChange(field.key, e.target.value)}
                      className="pr-8 font-mono"
                    />
                    <Percent className="h-3.5 w-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-snug">{field.helper}</p>
                  <p className="text-[10px] font-medium text-primary/80">{field.doleHint}</p>
                </div>
              );
            })}
          </div>

          <Separator className="my-5" />

          {/* Special Non-Working Holiday Unworked Policy */}
          <div className="space-y-3">
            <div>
              <Label className="text-sm font-semibold">
                Special Non-Working Holiday Policy (No Work)
              </Label>
              <p className="text-xs text-muted-foreground mt-0.5">
                Choose how employees who do <span className="font-medium">not</span> work on a Special Non-Working Holiday are paid. Employees who work on the holiday always receive the configured Special Holiday Work rate ({form.payroll_base_rate_special_holiday || "130"}%).
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() =>
                  handleChange("payroll_special_holiday_no_work_policy", "no_work_no_pay")
                }
                className={`text-left p-4 rounded-xl border transition-all ${
                  form.payroll_special_holiday_no_work_policy !== "paid_if_present_before"
                    ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                    : "border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950/30 hover:border-primary/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">No Work, No Pay</span>
                  <Badge
                    variant={
                      form.payroll_special_holiday_no_work_policy !== "paid_if_present_before"
                        ? "default"
                        : "secondary"
                    }
                    className="text-[10px]"
                  >
                    DOLE Default
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                  Unworked Special Non-Working Holidays are <strong className="text-foreground">unpaid (0%)</strong>. Only employees who report to work receive{" "}
                  <strong className="text-foreground">
                    {form.payroll_base_rate_special_holiday || "130"}%
                  </strong>{" "}
                  of their daily rate.
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  handleChange("payroll_special_holiday_no_work_policy", "paid_if_present_before")
                }
                className={`text-left p-4 rounded-xl border transition-all ${
                  form.payroll_special_holiday_no_work_policy === "paid_if_present_before"
                    ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                    : "border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950/30 hover:border-primary/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">
                    100% Pay if Present on Last Working Day
                  </span>
                  <Badge
                    variant={
                      form.payroll_special_holiday_no_work_policy === "paid_if_present_before"
                        ? "default"
                        : "secondary"
                    }
                    className="text-[10px]"
                  >
                    Company Policy
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                  Unworked employees who worked on the <strong className="text-foreground">last working day</strong> before the holiday receive{" "}
                  <strong className="text-foreground">100%</strong> daily pay (0% if absent). Employees who work on the holiday receive{" "}
                  <strong className="text-foreground">
                    {form.payroll_base_rate_special_holiday || "130"}%
                  </strong>.
                </p>
              </button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Holiday & Rest Day Base Pay Percentages */}
      <Card className="border-none shadow-sm bg-white dark:bg-gray-900/50">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Calendar className="h-4 w-4 text-primary" />
            Holiday & Rest Day Base Percentages (%)
          </CardTitle>
          <CardDescription>
            Percentage of the employee&apos;s regular rate applied to the first 8 hours worked on rest days and holidays.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {BASE_PREMIUM_FIELDS.map((field) => {
              const pctVal = parseFloat(form[field.key]) || 0;
              const multVal = (pctVal / 100).toFixed(2);
              return (
                <div
                  key={field.key}
                  className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950/30 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={field.key} className="text-sm font-semibold">
                      {field.label}
                    </Label>
                    <Badge variant="secondary" className="font-mono text-[11px]">
                      {multVal}×
                    </Badge>
                  </div>
                  <div className="relative">
                    <Input
                      id={field.key}
                      type="number"
                      step="1"
                      min="0"
                      value={form[field.key]}
                      onChange={(e) => handleChange(field.key, e.target.value)}
                      className="pr-8 font-mono"
                    />
                    <Percent className="h-3.5 w-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-snug">{field.helper}</p>
                  <p className="text-[10px] font-medium text-primary/80">{field.doleHint}</p>
                </div>
              );
            })}
          </div>

          <Separator className="my-5" />

          {/* Special Non-Working Holiday Unworked Policy */}
          <div className="space-y-3">
            <div>
              <Label className="text-sm font-semibold">
                Special Non-Working Holiday Policy (No Work)
              </Label>
              <p className="text-xs text-muted-foreground mt-0.5">
                Choose how employees who do <span className="font-medium">not</span> work on a Special Non-Working Holiday are paid. Employees who work on the holiday always receive the configured Special Holiday Work rate ({form.payroll_base_rate_special_holiday || "130"}%).
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() =>
                  handleChange("payroll_special_holiday_no_work_policy", "no_work_no_pay")
                }
                className={`text-left p-4 rounded-xl border transition-all ${
                  form.payroll_special_holiday_no_work_policy !== "paid_if_present_before"
                    ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                    : "border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950/30 hover:border-primary/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">No Work, No Pay</span>
                  <Badge
                    variant={
                      form.payroll_special_holiday_no_work_policy !== "paid_if_present_before"
                        ? "default"
                        : "secondary"
                    }
                    className="text-[10px]"
                  >
                    DOLE Default
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                  Unworked Special Non-Working Holidays are <strong className="text-foreground">unpaid (0%)</strong>. Only employees who report to work receive{" "}
                  <strong className="text-foreground">
                    {form.payroll_base_rate_special_holiday || "130"}%
                  </strong>{" "}
                  of their daily rate.
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  handleChange("payroll_special_holiday_no_work_policy", "paid_if_present_before")
                }
                className={`text-left p-4 rounded-xl border transition-all ${
                  form.payroll_special_holiday_no_work_policy === "paid_if_present_before"
                    ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                    : "border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950/30 hover:border-primary/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">
                    100% Pay if Present on Last Working Day
                  </span>
                  <Badge
                    variant={
                      form.payroll_special_holiday_no_work_policy === "paid_if_present_before"
                        ? "default"
                        : "secondary"
                    }
                    className="text-[10px]"
                  >
                    Company Policy
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                  Unworked employees who worked on the <strong className="text-foreground">last working day</strong> before the holiday receive{" "}
                  <strong className="text-foreground">100%</strong> daily pay (0% if absent). Employees who work on the holiday receive{" "}
                  <strong className="text-foreground">
                    {form.payroll_base_rate_special_holiday || "130"}%
                  </strong>.
                </p>
              </button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Night Differential & General Payroll Policies */}
      <Card className="border-none shadow-sm bg-white dark:bg-gray-900/50">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Moon className="h-4 w-4 text-primary" />
            Night Differential & General Payroll Policies
          </CardTitle>
          <CardDescription>
            Configure night shift premium percentage, OT qualification brackets, daily work hour cap, and variance alert threshold.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950/30 space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="payroll_night_diff_rate" className="text-sm font-semibold">
                  Night Shift Differential
                </Label>
                <Badge variant="secondary" className="font-mono text-[11px]">
                  +{(parseFloat(form.payroll_night_diff_rate) || 0).toFixed(0)}%
                </Badge>
              </div>
              <div className="relative">
                <Input
                  id="payroll_night_diff_rate"
                  type="number"
                  step="1"
                  min="0"
                  value={form.payroll_night_diff_rate}
                  onChange={(e) => handleChange("payroll_night_diff_rate", e.target.value)}
                  className="pr-8 font-mono"
                />
                <Percent className="h-3.5 w-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              <p className="text-[11px] text-muted-foreground">DOLE minimum: 10% (0.10× additional)</p>
            </div>

            <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950/30 space-y-2">
              <Label htmlFor="payroll_night_diff_start_time" className="text-sm font-semibold">
                Night Shift Start Time
              </Label>
              <Input
                id="payroll_night_diff_start_time"
                type="time"
                value={form.payroll_night_diff_start_time}
                onChange={(e) => handleChange("payroll_night_diff_start_time", e.target.value)}
                className="font-mono"
              />
              <p className="text-[11px] text-muted-foreground">Standard: 22:00 (10:00 PM)</p>
            </div>

            <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-950/30 space-y-2">
              <Label htmlFor="payroll_night_diff_end_time" className="text-sm font-semibold">
                Night Shift End Time
              </Label>
              <Input
                id="payroll_night_diff_end_time"
                type="time"
                value={form.payroll_night_diff_end_time}
                onChange={(e) => handleChange("payroll_night_diff_end_time", e.target.value)}
                className="font-mono"
              />
              <p className="text-[11px] text-muted-foreground">Standard: 06:00 (6:00 AM)</p>
            </div>
          </div>

          <Separator />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label htmlFor="payroll_ot_minimum_minutes" className="text-sm font-semibold">
                Min. OT Minutes
              </Label>
              <Input
                id="payroll_ot_minimum_minutes"
                type="number"
                step="1"
                min="0"
                value={form.payroll_ot_minimum_minutes}
                onChange={(e) => handleChange("payroll_ot_minimum_minutes", e.target.value)}
                className="font-mono"
              />
              <p className="text-[11px] text-muted-foreground">Minimum minutes to qualify for OT</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="payroll_ot_incremental_minutes" className="text-sm font-semibold">
                OT Increment (mins)
              </Label>
              <Input
                id="payroll_ot_incremental_minutes"
                type="number"
                step="1"
                min="1"
                value={form.payroll_ot_incremental_minutes}
                onChange={(e) => handleChange("payroll_ot_incremental_minutes", e.target.value)}
                className="font-mono"
              />
              <p className="text-[11px] text-muted-foreground">Rounding bracket (e.g. 30 mins)</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="payroll_max_working_hours" className="text-sm font-semibold">
                Max Daily Hours Cap
              </Label>
              <Input
                id="payroll_max_working_hours"
                type="number"
                step="1"
                min="0"
                value={form.payroll_max_working_hours}
                onChange={(e) => handleChange("payroll_max_working_hours", e.target.value)}
                className="font-mono"
              />
              <p className="text-[11px] text-muted-foreground">Set 0 for no daily cap</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="payroll_variance_threshold_pct" className="text-sm font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                Variance Alert (%)
              </Label>
              <div className="relative">
                <Input
                  id="payroll_variance_threshold_pct"
                  type="number"
                  step="1"
                  min="0"
                  value={form.payroll_variance_threshold_pct}
                  onChange={(e) => handleChange("payroll_variance_threshold_pct", e.target.value)}
                  className="pr-8 font-mono"
                />
                <Percent className="h-3.5 w-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              <p className="text-[11px] text-muted-foreground">Flags net pay variance ≥ threshold</p>
            </div>
          </div>

          <Separator />

          <div className="flex flex-wrap items-center justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setForm({ ...savedForm });
                toast.info("Reverted unsaved changes.");
              }}
              disabled={!isDirty || saving}
            >
              <RotateCcw className="h-4 w-4 mr-2" />
              Discard Changes
            </Button>
            <Button type="button" onClick={handleSave} disabled={saving || !isDirty}>
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4 mr-2" />
                  Save Payroll Settings
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Preset Confirmation Dialog */}
      <AlertDialog open={presetDialog !== null} onOpenChange={(open) => !open && setPresetDialog(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Apply{" "}
              {presetDialog === "dole"
                ? "DOLE Standard"
                : presetDialog === "flat"
                  ? "Flat 100%"
                  : "LGU"}{" "}
              Preset?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will replace the current form values with the selected preset percentages. You can review the
              numbers before clicking &quot;Save Payroll Settings&quot;.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => presetDialog && applyPreset(presetDialog)}>
              Load Preset
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
