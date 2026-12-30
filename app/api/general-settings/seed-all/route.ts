import { NextRequest, NextResponse } from "next/server";
import { COMPANIES } from "@/lib/companies";
import { buildForwardHeaders } from "@/lib/api-helper";
import { getDefaultAnnualWorkingDaysSettings } from "@/lib/working-days";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_PAYROLL_RATE_SETTINGS: ReadonlyArray<{ setting_key: string; setting_value: string }> = [
  { setting_key: "payroll_overtime_rate", setting_value: "1.25" },
  { setting_key: "payroll_ot_rate_rest_day", setting_value: "1.69" },
  { setting_key: "payroll_ot_rate_special_holiday", setting_value: "1.69" },
  { setting_key: "payroll_ot_rate_special_rest_day", setting_value: "1.95" },
  { setting_key: "payroll_ot_rate_regular_holiday", setting_value: "2.60" },
  { setting_key: "payroll_ot_rate_regular_rest_day", setting_value: "3.38" },
  { setting_key: "payroll_base_rate_rest_day", setting_value: "1.30" },
  { setting_key: "payroll_base_rate_special_holiday", setting_value: "1.30" },
  { setting_key: "payroll_base_rate_special_rest_day", setting_value: "1.50" },
  { setting_key: "payroll_base_rate_regular_holiday", setting_value: "2.00" },
  { setting_key: "payroll_base_rate_regular_rest_day", setting_value: "2.60" },
  { setting_key: "payroll_night_diff_rate", setting_value: "0.10" },
  { setting_key: "payroll_night_diff_start_time", setting_value: "22:00" },
  { setting_key: "payroll_night_diff_end_time", setting_value: "06:00" },
  { setting_key: "payroll_ot_minimum_minutes", setting_value: "30" },
  { setting_key: "payroll_ot_incremental_minutes", setting_value: "30" },
  { setting_key: "payroll_max_working_hours", setting_value: "12" },
  { setting_key: "payroll_variance_threshold_pct", setting_value: "10" },
  { setting_key: "payroll_special_holiday_no_work_policy", setting_value: "no_work_no_pay" },
  { setting_key: "payroll_minimum_wage_daily", setting_value: "0" },
  { setting_key: "payroll_minimum_wage_effective_date", setting_value: "" },
  { setting_key: "payroll_minimum_wage_region", setting_value: "" },
  { setting_key: "payroll_minimum_wage_history", setting_value: "[]" },
  { setting_key: "payroll_excluded_department_ids", setting_value: "[]" },
];

function getDefaultPayrollSettings(): ReadonlyArray<{ setting_key: string; setting_value: string }> {
  return [...DEFAULT_PAYROLL_RATE_SETTINGS, ...getDefaultAnnualWorkingDaysSettings()];
}

function buildUrl(base: string, path: string) {
  const b = String(base || "").replace(/\/+$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${b}${p}`;
}

export async function POST(req: NextRequest) {
  try {
    const targetCompanies = COMPANIES.filter((c) => Boolean(c.apiBase));
    const nowIso = new Date().toISOString();

    const results = await Promise.all(
      targetCompanies.map(async (company) => {
        try {
          const getHeaders = buildForwardHeaders(req, company, { forceServiceToken: true });
          const jsonHeaders = buildForwardHeaders(req, company, {
            forceServiceToken: true,
            contentType: "application/json",
          });

          const getRes = await fetch(
            buildUrl(company.apiBase, "/items/general_setting?limit=500"),
            {
              method: "GET",
              headers: getHeaders,
              cache: "no-store",
              signal: AbortSignal.timeout(15000),
            }
          );

          const getJson = await getRes.json().catch(() => null);
          if (!getRes.ok) {
            return {
              id: company.id,
              name: company.name,
              ok: false,
              seededCount: 0,
              existingCount: 0,
              seededKeys: [] as string[],
              error: getJson?.errors?.[0]?.message || `Directus GET failed (${getRes.status})`,
            };
          }

          const rows = Array.isArray(getJson?.data)
            ? (getJson.data as Array<{ setting_key?: string }>)
            : [];
          const existingKeys = new Set(
            rows.map((r) => String(r?.setting_key ?? "").trim()).filter(Boolean)
          );

          const missing = getDefaultPayrollSettings().filter(
            (item) => !existingKeys.has(item.setting_key)
          );

          const seededKeys: string[] = [];
          const errors: string[] = [];

          for (const item of missing) {
            const postRes = await fetch(buildUrl(company.apiBase, "/items/general_setting"), {
              method: "POST",
              headers: jsonHeaders,
              body: JSON.stringify({
                setting_key: item.setting_key,
                setting_value: item.setting_value,
                created_at: nowIso,
                updated_at: nowIso,
              }),
              signal: AbortSignal.timeout(15000),
            });

            if (postRes.ok) {
              seededKeys.push(item.setting_key);
            } else {
              const postJson = await postRes.json().catch(() => null);
              errors.push(
                `${item.setting_key}: ${postJson?.errors?.[0]?.message || `HTTP ${postRes.status}`}`
              );
            }
          }

          return {
            id: company.id,
            name: company.name,
            ok: errors.length === 0,
            seededCount: seededKeys.length,
            existingCount: existingKeys.size,
            seededKeys,
            error: errors.length > 0 ? errors[0] : null,
          };
        } catch (err: unknown) {
          return {
            id: company.id,
            name: company.name,
            ok: false,
            seededCount: 0,
            existingCount: 0,
            seededKeys: [] as string[],
            error: err instanceof Error ? err.message : "Database unreachable",
          };
        }
      })
    );

    const totalSeeded = results.reduce((sum, r) => sum + r.seededCount, 0);
    const succeededCount = results.filter((r) => r.ok).length;

    return NextResponse.json({
      success: true,
      totalDatabases: results.length,
      succeededCount,
      totalSeeded,
      results,
    });
  } catch (err: unknown) {
    console.error("General Settings Seed All error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to seed databases" },
      { status: 500 }
    );
  }
}
