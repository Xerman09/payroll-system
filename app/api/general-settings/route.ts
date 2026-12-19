import { NextRequest, NextResponse } from "next/server";
import { resolveApiConfig, buildForwardHeaders } from "@/lib/api-helper";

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
  { setting_key: "payroll_minimum_wage_daily", setting_value: "0" },
  { setting_key: "payroll_minimum_wage_effective_date", setting_value: "" },
  { setting_key: "payroll_minimum_wage_region", setting_value: "" },
  { setting_key: "payroll_minimum_wage_history", setting_value: "[]" },
];

function normalizeBaseUrl(url: string) {
  return String(url || "").replace(/\/+$/, "");
}

function buildUrl(base: string, path: string) {
  const b = normalizeBaseUrl(base);
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${b}${p}`;
}

export async function GET(req: NextRequest) {
  try {
    const config = await resolveApiConfig();
    if (!config) {
      return NextResponse.json({ error: "No enterprise entity selected." }, { status: 400 });
    }

    const { searchParams } = new URL(req.url);
    const prefix = searchParams.get("prefix");

    let query = "/items/general_setting?limit=250&sort=setting_key";
    if (prefix) {
      query += `&filter[setting_key][_starts_with]=${encodeURIComponent(prefix)}`;
    }

    const url = buildUrl(config.apiBase, query);
    const headers = buildForwardHeaders(req, config);

    const res = await fetch(url, {
      method: "GET",
      headers,
      cache: "no-store",
    });

    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return NextResponse.json(
        { error: json?.errors?.[0]?.message || `Directus request failed (${res.status})` },
        { status: res.status }
      );
    }

    // Auto-seed any missing default payroll rate keys (never overwrites existing keys)
    const shouldSeedDefaults = !prefix || prefix.startsWith("payroll_");
    const seededKeys: string[] = [];

    if (shouldSeedDefaults && Array.isArray(json?.data)) {
      const existingRows = json.data as Array<{ setting_key?: string }>;
      const existingKeys = new Set(
        existingRows.map((r) => String(r?.setting_key ?? "").trim()).filter(Boolean)
      );

      const missingDefaults = DEFAULT_PAYROLL_RATE_SETTINGS.filter((item) => {
        if (prefix && !item.setting_key.startsWith(prefix)) return false;
        return !existingKeys.has(item.setting_key);
      });

      if (missingDefaults.length > 0) {
        const postUrl = buildUrl(config.apiBase, "/items/general_setting");
        const jsonHeaders = buildForwardHeaders(req, config, { contentType: "application/json" });
        const nowIso = new Date().toISOString();

        const createdRows = await Promise.all(
          missingDefaults.map(async (item) => {
            try {
              const postRes = await fetch(postUrl, {
                method: "POST",
                headers: jsonHeaders,
                body: JSON.stringify({
                  setting_key: item.setting_key,
                  setting_value: item.setting_value,
                  created_at: nowIso,
                  updated_at: nowIso,
                }),
              });
              if (!postRes.ok) return null;
              const postJson = await postRes.json().catch(() => null);
              seededKeys.push(item.setting_key);
              return (
                postJson?.data ?? {
                  setting_key: item.setting_key,
                  setting_value: item.setting_value,
                  created_at: nowIso,
                  updated_at: nowIso,
                }
              );
            } catch {
              return null;
            }
          })
        );

        const validCreated = createdRows.filter(Boolean);
        if (validCreated.length > 0) {
          json.data = [...json.data, ...validCreated];
        }
      }
    }

    return NextResponse.json({
      ...json,
      seededKeys,
    });
  } catch (err: any) {
    console.error("General Settings GET error:", err);
    return NextResponse.json({ error: err?.message || "Failed to load settings" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const config = await resolveApiConfig();
    if (!config) {
      return NextResponse.json({ error: "No enterprise entity selected." }, { status: 400 });
    }

    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    // Support either single { setting_key, setting_value } or batch [{ setting_key, setting_value }]
    const items: Array<{ setting_key: string; setting_value: string }> = Array.isArray(body)
      ? body
      : body.items && Array.isArray(body.items)
      ? body.items
      : [body];

    if (items.length === 0) {
      return NextResponse.json({ error: "No settings provided" }, { status: 400 });
    }

    // 1. Fetch current settings to check existing IDs
    const listUrl = buildUrl(config.apiBase, "/items/general_setting?limit=250");
    const getHeaders = buildForwardHeaders(req, config);
    const listRes = await fetch(listUrl, {
      method: "GET",
      headers: getHeaders,
      cache: "no-store",
    });

    const listJson = await listRes.json().catch(() => null);
    const existingList: Array<{ id: number; setting_key: string; setting_value: string }> =
      listJson?.data || [];

    const existingMap = new Map<string, number>();
    for (const row of existingList) {
      if (row.setting_key && row.id != null) {
        existingMap.set(String(row.setting_key).trim(), row.id);
      }
    }

    const jsonHeaders = buildForwardHeaders(req, config, { contentType: "application/json" });
    const results = [];

    const nowIso = new Date().toISOString();

    for (const item of items) {
      const key = String(item.setting_key || "").trim();
      const val = String(item.setting_value ?? "").trim();
      if (!key) continue;

      const existingId = existingMap.get(key);

      if (existingId) {
        // Update existing setting
        const patchUrl = buildUrl(config.apiBase, `/items/general_setting/${existingId}`);
        const patchRes = await fetch(patchUrl, {
          method: "PATCH",
          headers: jsonHeaders,
          body: JSON.stringify({
            setting_value: val,
            updated_at: nowIso,
          }),
        });
        const patchData = await patchRes.json().catch(() => null);
        results.push({ key, id: existingId, action: "updated", ok: patchRes.ok, data: patchData?.data });
      } else {
        // Insert new setting
        const postUrl = buildUrl(config.apiBase, "/items/general_setting");
        const postRes = await fetch(postUrl, {
          method: "POST",
          headers: jsonHeaders,
          body: JSON.stringify({
            setting_key: key,
            setting_value: val,
            created_at: nowIso,
            updated_at: nowIso,
          }),
        });
        const postData = await postRes.json().catch(() => null);
        results.push({ key, action: "created", ok: postRes.ok, data: postData?.data });
      }
    }

    return NextResponse.json({ success: true, results });
  } catch (err: any) {
    console.error("General Settings POST error:", err);
    return NextResponse.json({ error: err?.message || "Failed to save settings" }, { status: 500 });
  }
}

