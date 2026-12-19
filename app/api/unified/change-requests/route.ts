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

function formatDateTime(timeString: string | null | undefined, dateStr: string): string | null {
  if (!timeString) return null;
  if (timeString.includes("T")) return timeString;
  const cleanDate = String(dateStr || "").split("T")[0];
  return `${cleanDate}T${timeString}`;
}

async function directusFetchJson(
  company: CompanyConfig,
  path: string,
  method: "GET" | "POST" | "PATCH" = "GET",
  payload?: unknown,
  timeoutMs = 12000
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
    const status = (searchParams.get("status") || "pending").toLowerCase();
    const companiesParam = searchParams.get("companies");
    const selectedIds = companiesParam
      ? new Set(companiesParam.split(",").map((s) => s.trim()).filter(Boolean))
      : null;

    const targetCompanies = COMPANIES.filter(
      (c) => Boolean(c.apiBase) && (!selectedIds || selectedIds.has(c.id))
    );

    const statusFilter =
      status && status !== "all"
        ? `filter[status][_eq]=${encodeURIComponent(status)}&`
        : "";

    const companyResults = await Promise.all(
      targetCompanies.map(async (company) => {
        try {
          const [reqJson, pendingCountJson] = await Promise.all([
            directusFetchJson(
              company,
              `/items/attendance_change_request?${statusFilter}limit=200&sort=-date_created&fields=*`
            ),
            directusFetchJson(
              company,
              `/items/attendance_change_request?filter[status][_eq]=pending&aggregate[count]=*`
            ).catch(() => null),
          ]);

          const changeRequests: Array<Record<string, unknown>> = Array.isArray(reqJson?.data)
            ? (reqJson.data as Array<Record<string, unknown>>)
            : [];

          const pendingCountArr = pendingCountJson?.data as Array<{ count?: string | number }> | undefined;
          const pendingCount = Number(
            pendingCountArr?.[0]?.count ??
              changeRequests.filter((r) => String(r.status || "").toLowerCase() === "pending").length
          );

          if (changeRequests.length === 0) {
            return {
              company: {
                id: company.id,
                name: company.name,
                color: company.color,
                status: "ok" as const,
                pendingCount,
                count: 0,
              },
              rows: [],
            };
          }

          const userIds = Array.from(
            new Set(
              changeRequests
                .map((r) => Number(r.user_id))
                .filter((id) => Number.isFinite(id) && id > 0)
            )
          );

          const requestIds = changeRequests
            .map((r) => Number(r.id))
            .filter((id) => Number.isFinite(id) && id > 0);

          const [usersJson, filesJson] = await Promise.all([
            userIds.length > 0
              ? directusFetchJson(
                  company,
                  `/items/user?filter[user_id][_in]=${userIds.join(",")}&limit=-1&fields=user_id,user_fname,user_lname,user_department`
                ).catch(() => null)
              : Promise.resolve(null),
            requestIds.length > 0
              ? directusFetchJson(
                  company,
                  `/items/attendance_change_request_files?filter[attendance_change_request_id][_in]=${requestIds.join(",")}&limit=-1&fields=*,directus_files_id.id,directus_files_id.filename_download`
                ).catch(() => null)
              : Promise.resolve(null),
          ]);

          const usersMap = new Map<
            number,
            { user_id: number; user_fname?: string; user_lname?: string; user_department?: number | null }
          >();
          const deptIds = new Set<number>();

          for (const u of (usersJson?.data as Array<{
            user_id: number;
            user_fname?: string;
            user_lname?: string;
            user_department?: number | null;
          }>) || []) {
            usersMap.set(Number(u.user_id), u);
            if (u.user_department) deptIds.add(Number(u.user_department));
          }

          const deptsMap = new Map<number, string>();
          if (deptIds.size > 0) {
            const deptsJson = await directusFetchJson(
              company,
              `/items/department?filter[department_id][_in]=${Array.from(deptIds).join(",")}&limit=-1&fields=department_id,department_name`
            ).catch(() => null);
            for (const d of (deptsJson?.data as Array<{
              department_id: number;
              department_name?: string;
            }>) || []) {
              deptsMap.set(Number(d.department_id), String(d.department_name || ""));
            }
          }

          const junctionFiles =
            (filesJson?.data as Array<{
              id: number;
              attendance_change_request_id: number;
              directus_files_id: { id: string; filename_download: string } | string;
            }>) || [];

          const rows = changeRequests.map((item) => {
            const uid = Number(item.user_id);
            const user = usersMap.get(uid);
            const deptId = user?.user_department ? Number(user.user_department) : null;
            const departmentName = deptId ? deptsMap.get(deptId) ?? null : null;
            const files = junctionFiles.filter(
              (j) => String(j.attendance_change_request_id) === String(item.id)
            );

            return {
              ...item,
              row_key: `${company.id}:${String(item.id)}`,
              company_id: company.id,
              company_name: company.name,
              company_color: company.color,
              id: Number(item.id),
              user_id: uid,
              user_fname: user?.user_fname || "Unknown",
              user_lname: user?.user_lname || "",
              department_id: deptId,
              department_name: departmentName,
              attendance_change_request_files: files,
            };
          });

          return {
            company: {
              id: company.id,
              name: company.name,
              color: company.color,
              status: "ok" as const,
              pendingCount,
              count: rows.length,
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
              count: 0,
              error: e?.message || "Connection failed",
            },
            rows: [],
          };
        }
      })
    );

    const allRows = companyResults
      .flatMap((r) => r.rows)
      .sort((a, b) => {
        const da = Date.parse(String((a as Record<string, unknown>).date_created || "")) || 0;
        const db = Date.parse(String((b as Record<string, unknown>).date_created || "")) || 0;
        return db - da;
      });

    const companiesMeta = companyResults.map((r) => r.company);
    const totalPending = companiesMeta.reduce((sum, c) => sum + (c.pendingCount || 0), 0);

    return NextResponse.json({
      data: allRows,
      total: allRows.length,
      pendingCount: totalPending,
      companies: companiesMeta,
    });
  } catch (error: unknown) {
    console.error("GET /api/unified/change-requests error:", error);
    const message = error instanceof Error ? error.message : "Failed to load unified change requests";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const status = body?.status;
    const rawItems: Array<{ company_id?: string; id?: number | string }> = Array.isArray(body?.items)
      ? body.items
      : body?.company_id && body?.id != null
        ? [{ company_id: body.company_id, id: body.id }]
        : [];

    if (!["approved", "rejected"].includes(status) || rawItems.length === 0) {
      return NextResponse.json(
        { error: "Invalid payload: items ([{ company_id, id }]) and status ('approved' | 'rejected') are required." },
        { status: 400 }
      );
    }

    let succeeded = 0;
    let failed = 0;
    const errors: Array<{ company_id: string; id: number; error: string }> = [];

    for (const item of rawItems) {
      const companyId = String(item.company_id || "").trim();
      const id = Number(item.id);
      const company = getCompanyById(companyId);

      if (!company || !Number.isFinite(id) || id <= 0) {
        failed += 1;
        errors.push({ company_id: companyId, id: id || 0, error: "Invalid company or request ID" });
        continue;
      }

      try {
        // 1. Fetch change request details
        const reqJson = await directusFetchJson(
          company,
          `/items/attendance_change_request/${encodeURIComponent(String(id))}`
        );
        const changeRequest = reqJson?.data as Record<string, unknown> | undefined;
        if (!changeRequest) {
          throw new Error("Change request not found");
        }

        // 2. Update status only (attendance_change_request does not expose remarks)
        await directusFetchJson(
          company,
          `/items/attendance_change_request/${encodeURIComponent(String(id))}`,
          "PATCH",
          { status }
        );

        // 3. If approved, sync requested times to attendance_log and reset approve_status to pending
        if (status === "approved") {
          const userId = Number(changeRequest.user_id);
          const logDate = String(changeRequest.log_date || "");
          const cleanDate = logDate.split("T")[0];

          const timeIn = changeRequest.time_in as string | null | undefined;
          const lunchStart = changeRequest.lunch_start as string | null | undefined;
          const lunchEnd = changeRequest.lunch_end as string | null | undefined;
          const breakStart = changeRequest.break_start as string | null | undefined;
          const breakEnd = changeRequest.break_end as string | null | undefined;
          const timeOut = changeRequest.time_out as string | null | undefined;

          const logsJson = await directusFetchJson(
            company,
            `/items/attendance_log?filter[user_id][_eq]=${encodeURIComponent(String(userId))}&filter[log_date][_eq]=${encodeURIComponent(cleanDate)}&limit=1`
          );
          const logsData = logsJson?.data as Array<Record<string, unknown>> | undefined;
          const originalLog = logsData?.[0];

          if (originalLog) {
            const updatePayload: Record<string, string | null> = {
              approve_status: "pending",
            };
            if (timeIn !== undefined) updatePayload.time_in = formatDateTime(timeIn, logDate);
            if (lunchStart !== undefined) updatePayload.lunch_start = formatDateTime(lunchStart, logDate);
            if (lunchEnd !== undefined) updatePayload.lunch_end = formatDateTime(lunchEnd, logDate);
            if (breakStart !== undefined) updatePayload.break_start = formatDateTime(breakStart, logDate);
            if (breakEnd !== undefined) updatePayload.break_end = formatDateTime(breakEnd, logDate);
            if (timeOut !== undefined) updatePayload.time_out = formatDateTime(timeOut, logDate);

            await directusFetchJson(
              company,
              `/items/attendance_log/${originalLog.log_id}`,
              "PATCH",
              updatePayload
            );
          } else {
            const userJson = await directusFetchJson(
              company,
              `/items/user/${userId}?fields=user_department`
            );
            const userDept = (userJson?.data as { user_department?: number | null } | undefined)
              ?.user_department;

            if (!userDept) {
              throw new Error("Cannot create attendance log: employee department not found.");
            }

            const createPayload: Record<string, string | number | null> = {
              user_id: userId,
              department_id: userDept,
              log_date: cleanDate,
              approve_status: "pending",
              status: "On Time",
            };
            if (timeIn !== undefined) createPayload.time_in = formatDateTime(timeIn, logDate);
            if (lunchStart !== undefined) createPayload.lunch_start = formatDateTime(lunchStart, logDate);
            if (lunchEnd !== undefined) createPayload.lunch_end = formatDateTime(lunchEnd, logDate);
            if (breakStart !== undefined) createPayload.break_start = formatDateTime(breakStart, logDate);
            if (breakEnd !== undefined) createPayload.break_end = formatDateTime(breakEnd, logDate);
            if (timeOut !== undefined) createPayload.time_out = formatDateTime(timeOut, logDate);

            await directusFetchJson(company, `/items/attendance_log`, "POST", createPayload);
          }
        }

        succeeded += 1;
      } catch (err: unknown) {
        failed += 1;
        errors.push({
          company_id: companyId,
          id,
          error: err instanceof Error ? err.message : "Failed to update request",
        });
      }
    }

    if (succeeded === 0 && failed > 0) {
      return NextResponse.json(
        {
          success: false,
          succeeded,
          failed,
          error: errors[0]?.error || "Failed to process change requests",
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
    console.error("PATCH /api/unified/change-requests error:", error);
    const message = error instanceof Error ? error.message : "Failed to process change requests";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
