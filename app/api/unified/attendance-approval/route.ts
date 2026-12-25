import { NextRequest, NextResponse } from "next/server";
import { COMPANIES, CompanyConfig, getCompanyById } from "@/lib/companies";
import { buildForwardHeaders } from "@/lib/api-helper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildUrl(base: string, path: string) {
  const b = String(base || "").replace(/\/+$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${b}${p}`;
}

function isBitTrue(v: unknown): boolean {
  if (v && typeof v === "object" && "data" in v && Array.isArray((v as { data?: unknown[] }).data)) {
    return Number((v as { data: unknown[] }).data[0] ?? 0) === 1;
  }
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v === 1;
  if (typeof v === "string") return v === "1" || v.toLowerCase() === "true";
  return false;
}

function clampNonNegInt(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.trunc(n));
}

function parseMinutesOfDay(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  let s = String(timeStr).trim();
  if (s.includes("T")) s = s.split("T")[1] || "";
  if (s.includes(" ")) s = s.split(" ").pop() || "";
  s = s.replace(/Z$/i, "").replace(/[+-]\d{2}:\d{2}$/, "");
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (isNaN(hh) || isNaN(mm)) return null;
  return hh * 60 + mm;
}

function computeSuggestedMinutes(args: {
  time_in?: string | null;
  lunch_start?: string | null;
  lunch_end?: string | null;
  time_out?: string | null;
  schedule?: {
    work_start?: string | null;
    work_end?: string | null;
    lunch_start?: string | null;
    lunch_end?: string | null;
  } | null;
  isFlexible: boolean;
  approvedOtMinutes: number;
}) {
  const { time_in, lunch_start, lunch_end, time_out, schedule, isFlexible, approvedOtMinutes } = args;
  const tIn = parseMinutesOfDay(time_in);
  const tOut = parseMinutesOfDay(time_out);

  if (tIn === null) {
    return {
      work_minutes: 0,
      late_minutes: 0,
      undertime_minutes: 0,
      overtime_minutes: clampNonNegInt(approvedOtMinutes),
    };
  }

  const schedStart = parseMinutesOfDay(schedule?.work_start) ?? 8 * 60;
  const schedEnd = parseMinutesOfDay(schedule?.work_end) ?? 17 * 60;
  const schedLunchStart = parseMinutesOfDay(schedule?.lunch_start) ?? 12 * 60;
  const schedLunchEnd = parseMinutesOfDay(schedule?.lunch_end) ?? 13 * 60;
  const lunchDuration = Math.max(0, schedLunchEnd - schedLunchStart);

  const lateMinutes = !isFlexible && tIn > schedStart ? tIn - schedStart : 0;

  if (tOut === null) {
    return {
      work_minutes: 0,
      late_minutes: clampNonNegInt(lateMinutes),
      undertime_minutes: 60,
      overtime_minutes: clampNonNegInt(approvedOtMinutes),
    };
  }

  let effectiveOut = tOut;
  if (effectiveOut < tIn) effectiveOut += 24 * 60;

  const effectiveIn = Math.max(tIn, isFlexible ? tIn : schedStart);
  const cappedOut = Math.min(effectiveOut, schedEnd);
  let rawSpan = Math.max(0, cappedOut - effectiveIn);

  if (effectiveIn < schedLunchStart && cappedOut > schedLunchEnd) {
    rawSpan = Math.max(0, rawSpan - lunchDuration);
  } else if (lunch_start && lunch_end) {
    const ls = parseMinutesOfDay(lunch_start);
    const le = parseMinutesOfDay(lunch_end);
    if (ls !== null && le !== null && le > ls) {
      rawSpan = Math.max(0, rawSpan - (le - ls));
    }
  }

  const undertimeMinutes = effectiveOut < schedEnd ? schedEnd - effectiveOut : 0;
  const rawOtAfter = Math.max(0, effectiveOut - schedEnd);
  const overtimeMinutes =
    approvedOtMinutes > 0 ? Math.min(rawOtAfter || approvedOtMinutes, approvedOtMinutes) : 0;

  return {
    work_minutes: clampNonNegInt(rawSpan),
    late_minutes: clampNonNegInt(lateMinutes),
    undertime_minutes: clampNonNegInt(undertimeMinutes),
    overtime_minutes: clampNonNegInt(overtimeMinutes),
  };
}

async function directusFetchJson(
  company: CompanyConfig,
  path: string,
  method: "GET" | "POST" | "PATCH" = "GET",
  payload?: unknown,
  timeoutMs = 5000
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(buildUrl(company.apiBase, path), {
      method,
      headers: buildForwardHeaders(null, company, {
        contentType: method !== "GET" ? "application/json" : undefined,
      }),
      body: payload === undefined ? undefined : JSON.stringify(payload),
      cache: "no-store",
      signal: controller.signal,
    });
    const text = await res.text();
    let json: Record<string, unknown> | null = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const errArr = json?.errors as Array<{ message?: string }> | undefined;
      const err = new Error(
        errArr?.[0]?.message || `Directus API error (${res.status})`
      ) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const companiesParam = searchParams.get("companies");
    const selectedIds = companiesParam
      ? new Set(companiesParam.split(",").map((s) => s.trim()).filter(Boolean))
      : null;

    const targetCompanies = COMPANIES.filter(
      (c) => Boolean(c.apiBase) && !c.hidden && (!selectedIds || selectedIds.has(c.id))
    );

    const pendingFilter = JSON.stringify({
      _or: [
        { approve_status: { _eq: "pending" } },
        { approve_status: { _null: true } },
      ],
    });

    const companyResults = await Promise.all(
      targetCompanies.map(async (company) => {
        try {
          // Round 1: Fetch pending logs, schedules, and departments in parallel
          const [logsJson, schedulesJson, deptsJson] = await Promise.all([
            directusFetchJson(
              company,
              `/items/attendance_log?filter=${encodeURIComponent(pendingFilter)}&limit=250&sort=-log_date&fields=log_id,user_id,department_id,log_date,time_in,lunch_start,lunch_end,break_start,break_end,time_out,status,approve_status`
            ),
            directusFetchJson(
              company,
              `/items/department_schedule?limit=-1&fields=department_id,work_start,work_end,lunch_start,lunch_end`
            ).catch(() => null),
            directusFetchJson(
              company,
              `/items/department?limit=-1&fields=department_id,department_name`
            ).catch(() => null),
          ]);

          const logs: Array<Record<string, unknown>> = Array.isArray(logsJson?.data)
            ? (logsJson.data as Array<Record<string, unknown>>)
            : [];

          if (logs.length === 0) {
            return {
              company: {
                id: company.id,
                name: company.name,
                color: company.color,
                status: "ok" as const,
                pendingCount: 0,
              },
              rows: [],
            };
          }

          const userIds = Array.from(
            new Set(
              logs.map((l) => Number(l.user_id)).filter((id) => Number.isFinite(id) && id > 0)
            )
          );
          const logDates = Array.from(
            new Set(
              logs
                .map((l) => String(l.log_date || "").split("T")[0])
                .filter(Boolean)
            )
          );

          // Round 2: Fetch only needed users + approved OT scoped to exact log dates
          const [usersJson, otJson] = await Promise.all([
            userIds.length > 0
              ? directusFetchJson(
                  company,
                  `/items/user?filter[user_id][_in]=${userIds.join(",")}&limit=-1&fields=user_id,user_fname,user_lname,user_department,is_flexible_schedule`
                ).catch(() => null)
              : Promise.resolve(null),
            userIds.length > 0 && logDates.length > 0
              ? directusFetchJson(
                  company,
                  `/items/overtime_request?filter[user_id][_in]=${userIds.join(",")}&filter[request_date][_in]=${logDates.join(",")}&filter[status][_eq]=approved&limit=-1&fields=user_id,request_date,duration_minutes`
                ).catch(() => null)
              : Promise.resolve(null),
          ]);

          const usersMap = new Map<
            number,
            {
              user_id: number;
              user_fname?: string;
              user_lname?: string;
              user_department?: number | null;
              is_flexible_schedule?: unknown;
            }
          >();
          for (const u of (usersJson?.data as Array<{
            user_id: number;
            user_fname?: string;
            user_lname?: string;
            user_department?: number | null;
            is_flexible_schedule?: unknown;
          }>) || []) {
            usersMap.set(Number(u.user_id), u);
          }

          const deptsMap = new Map<number, string>();
          for (const d of (deptsJson?.data as Array<{
            department_id: number;
            department_name?: string;
          }>) || []) {
            deptsMap.set(Number(d.department_id), String(d.department_name || ""));
          }

          const schedMap = new Map<
            number,
            {
              work_start?: string | null;
              work_end?: string | null;
              lunch_start?: string | null;
              lunch_end?: string | null;
            }
          >();
          for (const s of (schedulesJson?.data as Array<{
            department_id: number;
            work_start?: string | null;
            work_end?: string | null;
            lunch_start?: string | null;
            lunch_end?: string | null;
          }>) || []) {
            schedMap.set(Number(s.department_id), s);
          }

          const otMap = new Map<string, number>();
          for (const ot of (otJson?.data as Array<{
            user_id: number;
            request_date?: string;
            duration_minutes?: number;
          }>) || []) {
            const d = String(ot.request_date || "").split("T")[0];
            const k = `${Number(ot.user_id)}:${d}`;
            otMap.set(k, (otMap.get(k) || 0) + (Number(ot.duration_minutes) || 0));
          }

          const rows = logs.map((l) => {
            const logId = Number(l.log_id ?? l.id);
            const uid = Number(l.user_id);
            const user = usersMap.get(uid);
            const actualDeptId =
              l.department_id != null
                ? Number(l.department_id)
                : user?.user_department != null
                  ? Number(user.user_department)
                  : null;
            const deptName = actualDeptId != null ? deptsMap.get(actualDeptId) ?? null : null;
            const logDate = String(l.log_date || "").split("T")[0];
            const schedule = actualDeptId != null ? schedMap.get(actualDeptId) ?? null : null;
            const isFlexible = isBitTrue(user?.is_flexible_schedule);
            const approvedOt = otMap.get(`${uid}:${logDate}`) || 0;

            const suggested = computeSuggestedMinutes({
              time_in: l.time_in as string | null,
              lunch_start: l.lunch_start as string | null,
              lunch_end: l.lunch_end as string | null,
              time_out: l.time_out as string | null,
              schedule,
              isFlexible,
              approvedOtMinutes: approvedOt,
            });

            return {
              row_key: `${company.id}:${logId}`,
              company_id: company.id,
              company_name: company.name,
              company_color: company.color,
              log_id: logId,
              user_id: uid,
              user_fname: user?.user_fname || "Unknown",
              user_lname: user?.user_lname || "",
              department_id: actualDeptId,
              department_name: deptName,
              log_date: logDate,
              time_in: (l.time_in as string | null) ?? null,
              lunch_start: (l.lunch_start as string | null) ?? null,
              lunch_end: (l.lunch_end as string | null) ?? null,
              break_start: (l.break_start as string | null) ?? null,
              break_end: (l.break_end as string | null) ?? null,
              time_out: (l.time_out as string | null) ?? null,
              status: (l.status as string | null) ?? null,
              approve_status: (l.approve_status as string | null) ?? "pending",
              is_flexible_schedule: isFlexible,
              ...suggested,
            };
          });

          return {
            company: {
              id: company.id,
              name: company.name,
              color: company.color,
              status: "ok" as const,
              pendingCount: rows.length,
            },
            rows,
          };
        } catch (err: unknown) {
          const e = err as Error & { status?: number };
          const isUnavailable =
            e?.status === 403 ||
            e?.status === 404 ||
            (e?.message || "").toLowerCase().includes("permission to access collection");
          return {
            company: {
              id: company.id,
              name: company.name,
              color: company.color,
              status: isUnavailable ? ("unavailable" as const) : ("offline" as const),
              pendingCount: 0,
              error: e?.message || "Connection failed",
            },
            rows: [],
          };
        }
      })
    );

    const allRows = companyResults
      .flatMap((r) => r.rows)
      .sort((a, b) => String(b.log_date || "").localeCompare(String(a.log_date || "")));

    const companiesMeta = companyResults.map((r) => r.company);
    const totalPending = companiesMeta.reduce((sum, c) => sum + (c.pendingCount || 0), 0);

    return NextResponse.json({
      data: allRows,
      total: allRows.length,
      pendingCount: totalPending,
      companies: companiesMeta,
    });
  } catch (error: unknown) {
    console.error("GET /api/unified/attendance-approval error:", error);
    const message = error instanceof Error ? error.message : "Failed to load unified attendance logs";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const rawItems: Array<Record<string, unknown>> = Array.isArray(body?.items)
      ? body.items
      : body && typeof body === "object"
        ? [body]
        : [];

    if (rawItems.length === 0) {
      return NextResponse.json({ error: "No attendance approval items provided." }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    let succeeded = 0;
    let failed = 0;
    const errors: Array<{ company_id: string; log_id: number; error: string }> = [];

    for (const item of rawItems) {
      const companyId = String(item.company_id || "").trim();
      const logId = Number(item.log_id);
      const employeeId = Number(item.employee_id);
      const dateSchedule = String(item.date_schedule || "").split("T")[0].trim();
      const status = item.status === "rejected" ? "rejected" : "approved";
      const company = getCompanyById(companyId);

      if (!company || !Number.isFinite(logId) || logId <= 0 || !Number.isFinite(employeeId) || !dateSchedule) {
        failed += 1;
        errors.push({ company_id: companyId, log_id: logId || 0, error: "Invalid approval payload" });
        continue;
      }

      try {
        const approvalPayload = {
          employee_id: employeeId,
          date_schedule: dateSchedule,
          approved_by: Number(item.approved_by) || 1,
          approved_at: nowIso,
          work_minutes: status === "rejected" ? 0 : clampNonNegInt(item.work_minutes),
          late_minutes: status === "rejected" ? 0 : clampNonNegInt(item.late_minutes),
          undertime_minutes: status === "rejected" ? 0 : clampNonNegInt(item.undertime_minutes),
          overtime_minutes: status === "rejected" ? 0 : clampNonNegInt(item.overtime_minutes),
          remarks:
            typeof item.remarks === "string" && item.remarks.trim() !== ""
              ? item.remarks.trim()
              : null,
          status,
        };

        // 1. Create attendance_approval
        await directusFetchJson(company, `/items/attendance_approval`, "POST", approvalPayload);

        // 2. Update attendance_log.approve_status
        await directusFetchJson(company, `/items/attendance_log/${logId}`, "PATCH", {
          approve_status: status,
        });

        succeeded += 1;
      } catch (err: unknown) {
        failed += 1;
        errors.push({
          company_id: companyId,
          log_id: logId,
          error: err instanceof Error ? err.message : "Failed to save approval",
        });
      }
    }

    if (succeeded === 0 && failed > 0) {
      return NextResponse.json(
        {
          success: false,
          succeeded,
          failed,
          error: errors[0]?.error || "Failed to process attendance approvals",
          errors,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      succeeded,
      failed,
      errors,
    });
  } catch (error: unknown) {
    console.error("POST /api/unified/attendance-approval error:", error);
    const message = error instanceof Error ? error.message : "Failed to process attendance approvals";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
