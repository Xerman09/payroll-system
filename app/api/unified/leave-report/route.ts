import { NextRequest, NextResponse } from "next/server";
import { COMPANIES, CompanyConfig } from "@/lib/companies";
import { buildForwardHeaders } from "@/lib/api-helper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function pickArray(payload: unknown): Record<string, unknown>[] {
  if (payload && typeof payload === "object" && "data" in payload) {
    const d = (payload as Record<string, unknown>).data;
    if (Array.isArray(d)) return d as Record<string, unknown>[];
  }
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  return [];
}

function isTruthyFlag(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === "object") {
    const dataObj = (v as Record<string, unknown>)?.data;
    const d0 = Array.isArray(dataObj) ? dataObj[0] : undefined;
    return d0 === 1 || d0 === "1" || d0 === true;
  }
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v === 1;
  if (typeof v === "string") return v.trim() === "1" || v.trim().toLowerCase() === "true";
  return false;
}

async function fetchDirectus(company: CompanyConfig, path: string): Promise<Record<string, unknown>[] | null> {
  if (!company.apiBase) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${company.apiBase}${path}`, {
      cache: "no-store",
      headers: buildForwardHeaders(null, company),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const body = await res.json();
    return pickArray(body);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export type UnifiedLeaveRow = {
  row_key: string;
  company_id: string;
  company_name: string;
  leave_id: number;
  user_id: number;
  employee_name: string;
  department_name: string;
  leave_type: string;
  leave_start: string;
  leave_end: string;
  total_days: number;
  reason: string;
  remarks: string;
  status: string;
  filed_at: string;
  is_paid: boolean;
};

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const companiesParam = searchParams.get("companies");
    const selectedIds = companiesParam
      ? new Set(companiesParam.split(",").map((s) => s.trim()).filter(Boolean))
      : null;

    const targetCompanies = COMPANIES.filter(
      (c) => Boolean(c.apiBase) && (!selectedIds || selectedIds.has(c.id)),
    );

    const results = await Promise.all(
      targetCompanies.map(async (company) => {
        try {
          const [leaveRequests, users, depts] = await Promise.all([
            fetchDirectus(company, "/items/leave_request?limit=-1&sort=-filed_at"),
            fetchDirectus(
              company,
              "/items/user?limit=-1&fields=user_id,user_fname,user_mname,user_lname,user_department",
            ),
            fetchDirectus(company, "/items/department?limit=-1&fields=department_id,department_name"),
          ]);

          if (leaveRequests === null) {
            return {
              companyId: company.id,
              companyName: company.name,
              ok: false,
              error: "Unable to reach company Directus API",
              rows: [] as UnifiedLeaveRow[],
            };
          }

          const userMap = new Map<number, Record<string, unknown>>();
          (users || []).forEach((u) => {
            userMap.set(Number(u.user_id), u);
          });

          const deptMap = new Map<number, Record<string, unknown>>();
          (depts || []).forEach((d) => {
            deptMap.set(Number(d.department_id), d);
          });

          const rows: UnifiedLeaveRow[] = leaveRequests.map((lr, idx) => {
            const uid = Number(lr.user_id || 0);
            const u = userMap.get(uid);
            const deptId = Number(lr.department_id || u?.user_department || 0);
            const d = deptMap.get(deptId);

            const fullName = u
              ? [u.user_fname, u.user_mname, u.user_lname]
                  .map((p) => String(p ?? "").trim())
                  .filter(Boolean)
                  .join(" ")
              : "Unknown Employee";

            const leaveId = Number(lr.leave_id ?? lr.id ?? idx);

            return {
              row_key: `${company.id}-${leaveId}-${idx}`,
              company_id: company.id,
              company_name: company.name,
              leave_id: leaveId,
              user_id: uid,
              employee_name: fullName || "Unknown Employee",
              department_name: d ? String(d.department_name || "Unknown Dept") : "Unknown Dept",
              leave_type: String(lr.leave_type ?? "Unknown"),
              leave_start: String(lr.leave_start ?? ""),
              leave_end: String(lr.leave_end ?? ""),
              total_days: Number(lr.total_days || 0),
              reason: String(lr.reason ?? ""),
              remarks: String(lr.remarks ?? ""),
              status: String(lr.status ?? "pending").toLowerCase(),
              filed_at: String(lr.filed_at ?? ""),
              is_paid: isTruthyFlag(lr.is_paid),
            };
          });

          return {
            companyId: company.id,
            companyName: company.name,
            ok: true,
            error: null as string | null,
            rows,
          };
        } catch (err) {
          return {
            companyId: company.id,
            companyName: company.name,
            ok: false,
            error: err instanceof Error ? err.message : String(err),
            rows: [] as UnifiedLeaveRow[],
          };
        }
      }),
    );

    const allRows = results.flatMap((r) => r.rows);
    allRows.sort((a, b) => {
      const ta = new Date(a.filed_at || a.leave_start || 0).getTime() || 0;
      const tb = new Date(b.filed_at || b.leave_start || 0).getTime() || 0;
      return tb - ta;
    });

    return NextResponse.json({
      data: allRows,
      meta: {
        companies: COMPANIES.filter((c) => Boolean(c.apiBase)).map((c) => ({
          id: c.id,
          name: c.name,
        })),
        companyStatuses: results.map((r) => ({
          companyId: r.companyId,
          companyName: r.companyName,
          ok: r.ok,
          count: r.rows.length,
          error: r.error,
        })),
        totalRecords: allRows.length,
      },
    });
  } catch (error) {
    console.error("Unified Leave Report API error:", error);
    return NextResponse.json(
      {
        error: "Failed to fetch unified leave report",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}
