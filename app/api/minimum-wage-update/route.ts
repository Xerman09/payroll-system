import { NextRequest, NextResponse } from "next/server";
import { resolveApiConfig, buildForwardHeaders } from "@/lib/api-helper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildUrl(base: string, path: string) {
  const b = String(base || "").replace(/\/+$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${b}${p}`;
}

function isDeletedFlag(v: unknown): boolean {
  if (v && typeof v === "object" && "data" in v && Array.isArray((v as { data?: unknown[] }).data)) {
    return Number((v as { data: unknown[] }).data[0] ?? 0) === 1;
  }
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v === 1;
  if (typeof v === "string") return v === "1" || v.toLowerCase() === "true";
  return false;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

type MinimumWageEntry = {
  id: string;
  daily_rate: number;
  effective_date: string;
  region: string;
  remarks: string;
  created_at: string;
};

export async function GET(req: NextRequest) {
  try {
    const config = await resolveApiConfig();
    if (!config) {
      return NextResponse.json(
        { error: "No enterprise entity selected." },
        { status: 400 }
      );
    }

    const headers = buildForwardHeaders(req, config);
    const directusGet = async (path: string) => {
      const res = await fetch(buildUrl(config.apiBase, path), {
        method: "GET",
        headers,
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          json?.errors?.[0]?.message || `Directus API error (${res.status})`
        );
      }
      return Array.isArray(json?.data) ? json.data : [];
    };

    const [settingsRaw, usersRaw, deptsRaw, wagesRaw] = await Promise.all([
      directusGet(
        `/items/general_setting?filter[setting_key][_starts_with]=payroll_minimum_wage&limit=50`
      ),
      directusGet(
        `/items/user?limit=-1&fields=user_id,user_fname,user_lname,user_department,user_position,is_deleted`
      ),
      directusGet(`/items/department?limit=-1&fields=department_id,department_name`),
      directusGet(
        `/items/user_wage_management?limit=-1&fields=id,user_id,daily_wage,monthly_rate,working_days_per_month,cutoff_wage_date_update`
      ),
    ]);

    // Parse minimum wage history & active entry
    const sMap = new Map<string, string>();
    for (const s of settingsRaw as Array<{ setting_key?: string; setting_value?: string }>) {
      if (s.setting_key) sMap.set(s.setting_key, String(s.setting_value ?? ""));
    }

    let history: MinimumWageEntry[] = [];
    const rawHistory = sMap.get("payroll_minimum_wage_history");
    if (rawHistory) {
      try {
        const parsed = JSON.parse(rawHistory);
        if (Array.isArray(parsed)) {
          history = parsed
            .filter((x) => x && typeof x === "object" && Number.isFinite(Number(x.daily_rate)))
            .map((x) => ({
              id: String(x.id || `${x.effective_date}-${x.daily_rate}`),
              daily_rate: round2(Number(x.daily_rate)),
              effective_date: String(x.effective_date || ""),
              region: String(x.region || ""),
              remarks: String(x.remarks || ""),
              created_at: String(x.created_at || ""),
            }));
        }
      } catch {
        history = [];
      }
    }

    const todayYmd = new Date().toISOString().split("T")[0];
    history.sort((a, b) => {
      const cmp = b.effective_date.localeCompare(a.effective_date);
      if (cmp !== 0) return cmp;
      return b.created_at.localeCompare(a.created_at);
    });

    if (history.length === 0) {
      const scalarRate = parseFloat(sMap.get("payroll_minimum_wage_daily") || "0");
      const scalarDate = sMap.get("payroll_minimum_wage_effective_date") || todayYmd;
      const scalarRegion = sMap.get("payroll_minimum_wage_region") || "";
      if (Number.isFinite(scalarRate) && scalarRate > 0) {
        history = [
          {
            id: `active-${scalarDate}`,
            daily_rate: round2(scalarRate),
            effective_date: scalarDate,
            region: scalarRegion,
            remarks: "",
            created_at: "",
          },
        ];
      }
    }

    const activeMinimum =
      history.find((e) => e.effective_date && e.effective_date <= todayYmd) ??
      history[0] ??
      null;

    const previousMinimums = activeMinimum
      ? history.filter((e) => e.id !== activeMinimum.id && e.daily_rate < activeMinimum.daily_rate)
      : [];

    const previousRatesSet = new Set(previousMinimums.map((p) => p.daily_rate));

    const deptMap = new Map<number, string>();
    const departments = (deptsRaw as Array<{ department_id: number; department_name: string }>)
      .map((d) => {
        const id = Number(d.department_id);
        const name = String(d.department_name || "");
        deptMap.set(id, name);
        return { department_id: id, department_name: name };
      })
      .sort((a, b) => a.department_name.localeCompare(b.department_name));

    const userMap = new Map<
      number,
      {
        user_id: number;
        employee_name: string;
        department_id: number | null;
        department_name: string | null;
        position: string | null;
        is_deleted: boolean;
      }
    >();

    for (const u of usersRaw as Array<Record<string, unknown>>) {
      const id = Number(u.user_id);
      const deptId = u.user_department != null ? Number(u.user_department) : null;
      userMap.set(id, {
        user_id: id,
        employee_name: `${u.user_fname || ""} ${u.user_lname || ""}`.trim() || `Employee #${id}`,
        department_id: deptId,
        department_name: deptId != null ? deptMap.get(deptId) ?? null : null,
        position: u.user_position ? String(u.user_position) : null,
        is_deleted: isDeletedFlag(u.is_deleted),
      });
    }

    const activeRate = activeMinimum?.daily_rate ?? 0;

    // Collect active employees whose current daily_wage is below the new active minimum rate
    const affectedEmployees: Array<{
      wage_id: number;
      user_id: number;
      employee_name: string;
      department_id: number | null;
      department_name: string | null;
      position: string | null;
      current_daily_wage: number;
      monthly_rate: number | null;
      working_days_per_month: number | null;
      match_type: "previous_minimum" | "below_minimum";
      matched_previous_rate: number | null;
    }> = [];

    if (activeRate > 0) {
      for (const w of wagesRaw as Array<Record<string, unknown>>) {
        const uid = Number(w.user_id);
        const user = userMap.get(uid);
        if (!user || user.is_deleted) continue;

        const currentDaily = round2(Number(w.daily_wage ?? 0));
        if (!Number.isFinite(currentDaily) || currentDaily <= 0) continue;
        if (currentDaily >= activeRate) continue;

        const isExactPrev = previousRatesSet.has(currentDaily);

        affectedEmployees.push({
          wage_id: Number(w.id),
          user_id: uid,
          employee_name: user.employee_name,
          department_id: user.department_id,
          department_name: user.department_name,
          position: user.position,
          current_daily_wage: currentDaily,
          monthly_rate: w.monthly_rate != null ? round2(Number(w.monthly_rate)) : null,
          working_days_per_month:
            w.working_days_per_month != null ? Number(w.working_days_per_month) : null,
          match_type: isExactPrev ? "previous_minimum" : "below_minimum",
          matched_previous_rate: isExactPrev ? currentDaily : null,
        });
      }
    }

    affectedEmployees.sort((a, b) => a.employee_name.localeCompare(b.employee_name));

    return NextResponse.json({
      activeMinimum,
      previousMinimums,
      history,
      employees: affectedEmployees,
      departments,
    });
  } catch (error: unknown) {
    console.error("GET /api/minimum-wage-update error:", error);
    const message = error instanceof Error ? error.message : "Failed to load minimum wage update data";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const config = await resolveApiConfig();
    if (!config) {
      return NextResponse.json(
        { error: "No enterprise entity selected." },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => null);
    const newDailyWage = round2(Number(body?.new_daily_wage ?? 0));
    const effectiveDate = String(body?.effective_date || "").trim();
    const updatedBy = Number(body?.updated_by) || 1;
    const items: Array<{
      wage_id: number;
      user_id: number;
      previous_daily_wage: number;
      working_days_per_month?: number | null;
    }> = Array.isArray(body?.items) ? body.items : [];

    if (!Number.isFinite(newDailyWage) || newDailyWage <= 0) {
      return NextResponse.json({ error: "Invalid new_daily_wage." }, { status: 400 });
    }
    if (!effectiveDate) {
      return NextResponse.json({ error: "Missing effective_date." }, { status: 400 });
    }
    if (items.length === 0) {
      return NextResponse.json({ error: "No employee wage records selected." }, { status: 400 });
    }

    const getHeaders = buildForwardHeaders(req, config);
    const jsonHeaders = buildForwardHeaders(req, config, { contentType: "application/json" });

    // Try to find the matching cutoff_settings for the effectivity date so proration log can link to it
    let cutoffId: number | null = null;
    try {
      const qs = new URLSearchParams({
        limit: "1",
        sort: "-start_date",
        "filter[start_date][_lte]": effectiveDate,
        "filter[end_date][_gte]": effectiveDate,
      }).toString();
      const cutoffRes = await fetch(buildUrl(config.apiBase, `/items/cutoff_settings?${qs}`), {
        method: "GET",
        headers: getHeaders,
        cache: "no-store",
      });
      const cutoffJson = await cutoffRes.json().catch(() => null);
      const firstCutoff = cutoffJson?.data?.[0];
      if (firstCutoff?.id != null) {
        cutoffId = Number(firstCutoff.id);
      }
    } catch {
      cutoffId = null;
    }

    const nowIso = new Date().toISOString();
    let updated = 0;
    let failed = 0;
    let prorationLogged = 0;
    const errors: Array<{ user_id: number; error: string }> = [];

    for (const item of items) {
      const wageId = Number(item.wage_id);
      const userId = Number(item.user_id);
      const prevDaily = round2(Number(item.previous_daily_wage ?? 0));
      const workingDays = Number(item.working_days_per_month) > 0 ? Number(item.working_days_per_month) : 26;

      if (!Number.isFinite(wageId) || wageId <= 0 || !Number.isFinite(userId) || userId <= 0) {
        failed += 1;
        continue;
      }

      try {
        const patchPayload: Record<string, unknown> = {
          daily_wage: newDailyWage,
          monthly_rate: round2(newDailyWage * workingDays),
          cutoff_wage_date_update: effectiveDate,
          updated_by: updatedBy,
          updated_date: nowIso,
        };

        const patchRes = await fetch(
          buildUrl(config.apiBase, `/items/user_wage_management/${wageId}`),
          {
            method: "PATCH",
            headers: jsonHeaders,
            body: JSON.stringify(patchPayload),
            cache: "no-store",
          }
        );

        const patchJson = await patchRes.json().catch(() => null);
        if (!patchRes.ok) {
          throw new Error(
            patchJson?.errors?.[0]?.message || `Failed to update wage #${wageId} (${patchRes.status})`
          );
        }

        updated += 1;

        // Log wage proration entry if a matching cutoff exists and rate changed
        if (cutoffId && prevDaily !== newDailyWage) {
          try {
            const logRes = await fetch(
              buildUrl(config.apiBase, `/items/user_wage_proration_log`),
              {
                method: "POST",
                headers: jsonHeaders,
                body: JSON.stringify({
                  user_id: userId,
                  previous_daily_wage: prevDaily,
                  new_daily_wage: newDailyWage,
                  effective_date: effectiveDate,
                  cutoff_id: cutoffId,
                  updated_by: updatedBy,
                }),
                cache: "no-store",
              }
            );
            if (logRes.ok) prorationLogged += 1;
          } catch {
            // Non-blocking: wage update itself succeeded
          }
        }
      } catch (err: unknown) {
        failed += 1;
        errors.push({
          user_id: userId,
          error: err instanceof Error ? err.message : "Update failed",
        });
      }
    }

    if (updated === 0 && failed > 0) {
      return NextResponse.json(
        {
          success: false,
          updated,
          failed,
          prorationLogged,
          error: errors[0]?.error || "Failed to update employee wages",
          errors,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      updated,
      failed,
      prorationLogged,
      errors,
    });
  } catch (error: unknown) {
    console.error("POST /api/minimum-wage-update error:", error);
    const message = error instanceof Error ? error.message : "Failed to apply minimum wage update";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
