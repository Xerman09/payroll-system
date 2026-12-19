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

async function directusFetchJson(
  company: CompanyConfig,
  path: string,
  method: "GET" | "PATCH" = "GET",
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
          const [otJson, pendingCountJson] = await Promise.all([
            directusFetchJson(
              company,
              `/items/overtime_request?${statusFilter}sort=-filed_at&limit=300&fields=*`
            ),
            directusFetchJson(
              company,
              `/items/overtime_request?filter[status][_eq]=pending&aggregate[count]=*`
            ).catch(() => null),
          ]);

          const requests: Array<Record<string, unknown>> = Array.isArray(otJson?.data)
            ? (otJson.data as Array<Record<string, unknown>>)
            : [];

          const pendingCountArr = pendingCountJson?.data as Array<{ count?: string | number }> | undefined;
          const pendingCount = Number(
            pendingCountArr?.[0]?.count ??
              requests.filter((r) => String(r.status || "").toLowerCase() === "pending").length
          );

          if (requests.length === 0) {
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
              requests
                .map((r) => Number(r.user_id))
                .filter((id) => Number.isFinite(id) && id > 0)
            )
          );

          const usersMap = new Map<
            number,
            {
              user_id: number;
              user_fname?: string;
              user_lname?: string;
              user_mname?: string | null;
              user_department?: number | null;
            }
          >();
          const deptIds = new Set<number>();

          if (userIds.length > 0) {
            const usersJson = await directusFetchJson(
              company,
              `/items/user?filter[user_id][_in]=${userIds.join(",")}&limit=-1&fields=user_id,user_fname,user_lname,user_mname,user_department`
            ).catch(() => null);

            for (const u of (usersJson?.data as Array<{
              user_id: number;
              user_fname?: string;
              user_lname?: string;
              user_mname?: string | null;
              user_department?: number | null;
            }>) || []) {
              usersMap.set(Number(u.user_id), u);
              if (u.user_department) deptIds.add(Number(u.user_department));
            }
          }

          for (const r of requests) {
            if (r.department_id) deptIds.add(Number(r.department_id));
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

          const rows = requests.map((item) => {
            const overtimeId = Number(item.overtime_id ?? item.id);
            const uid = Number(item.user_id);
            const user = usersMap.get(uid);
            const actualDeptId =
              item.department_id != null
                ? Number(item.department_id)
                : user?.user_department != null
                  ? Number(user.user_department)
                  : null;
            const departmentName = actualDeptId != null ? deptsMap.get(actualDeptId) ?? null : null;

            return {
              ...item,
              row_key: `${company.id}:${overtimeId}`,
              company_id: company.id,
              company_name: company.name,
              company_color: company.color,
              overtime_id: overtimeId,
              user_id: uid,
              user_fname: user?.user_fname || "Unknown",
              user_lname: user?.user_lname || "",
              user_mname: user?.user_mname || null,
              department_id: actualDeptId,
              department_name: departmentName,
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
        const da = Date.parse(String((a as Record<string, unknown>).filed_at || "")) || 0;
        const db = Date.parse(String((b as Record<string, unknown>).filed_at || "")) || 0;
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
    console.error("GET /api/unified/overtime-approval error:", error);
    const message = error instanceof Error ? error.message : "Failed to load unified overtime requests";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const status = body?.status;
    const remarks = typeof body?.remarks === "string" ? body.remarks.trim() : "";
    const approverId = Number(body?.approver_id) || null;
    const rawItems: Array<{ company_id?: string; overtime_id?: number | string }> = Array.isArray(body?.items)
      ? body.items
      : body?.company_id && body?.overtime_id != null
        ? [{ company_id: body.company_id, overtime_id: body.overtime_id }]
        : [];

    if (!["approved", "rejected"].includes(status) || rawItems.length === 0) {
      return NextResponse.json(
        { error: "Invalid payload: items ([{ company_id, overtime_id }]) and status ('approved' | 'rejected') are required." },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    let succeeded = 0;
    let failed = 0;
    const errors: Array<{ company_id: string; overtime_id: number; error: string }> = [];

    for (const item of rawItems) {
      const companyId = String(item.company_id || "").trim();
      const overtimeId = Number(item.overtime_id);
      const company = getCompanyById(companyId);

      if (!company || !Number.isFinite(overtimeId) || overtimeId <= 0) {
        failed += 1;
        errors.push({ company_id: companyId, overtime_id: overtimeId || 0, error: "Invalid company or overtime ID" });
        continue;
      }

      const payload: Record<string, unknown> = {
        status,
        approved_at: nowIso,
      };
      if (approverId) payload.approver_id = approverId;
      if (remarks) payload.remarks = remarks;

      try {
        await directusFetchJson(
          company,
          `/items/overtime_request/${encodeURIComponent(String(overtimeId))}`,
          "PATCH",
          payload
        );
        succeeded += 1;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to update request";
        if ("remarks" in payload && msg.toLowerCase().includes("remarks")) {
          try {
            delete payload.remarks;
            await directusFetchJson(
              company,
              `/items/overtime_request/${encodeURIComponent(String(overtimeId))}`,
              "PATCH",
              payload
            );
            succeeded += 1;
            continue;
          } catch (retryErr: unknown) {
            failed += 1;
            errors.push({
              company_id: companyId,
              overtime_id: overtimeId,
              error: retryErr instanceof Error ? retryErr.message : "Retry failed",
            });
            continue;
          }
        }
        failed += 1;
        errors.push({ company_id: companyId, overtime_id: overtimeId, error: msg });
      }
    }

    if (succeeded === 0 && failed > 0) {
      return NextResponse.json(
        {
          success: false,
          succeeded,
          failed,
          error: errors[0]?.error || "Failed to process overtime requests",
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
    console.error("PATCH /api/unified/overtime-approval error:", error);
    const message = error instanceof Error ? error.message : "Failed to process overtime requests";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
