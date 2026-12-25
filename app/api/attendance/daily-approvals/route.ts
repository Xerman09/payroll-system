import { NextRequest, NextResponse } from "next/server";
import { resolveApiConfig, buildForwardHeaders } from "@/lib/api-helper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildUrl(base: string, path: string) {
  const b = String(base || "").replace(/\/+$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${b}${p}`;
}

function isFlexibleFlag(v: unknown): boolean {
  if (v && typeof v === "object" && "data" in v && Array.isArray((v as { data?: unknown[] }).data)) {
    return Number((v as { data: unknown[] }).data[0] ?? 0) === 1;
  }
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v === 1;
  if (typeof v === "string") return v === "1" || v.toLowerCase() === "true";
  return false;
}

function isTruthyFlag(v: unknown): boolean {
  if (v && typeof v === "object" && "data" in v && Array.isArray((v as { data?: unknown[] }).data)) {
    return Number((v as { data: unknown[] }).data[0] ?? 0) === 1;
  }
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v === 1;
  if (typeof v === "string") return v === "1" || v.toLowerCase() === "true";
  return false;
}

function isDeletedFlag(v: unknown): boolean {
  return isTruthyFlag(v);
}

function clampNonNegInt(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.trunc(n));
}

export async function GET(req: NextRequest) {
  try {
    const config = await resolveApiConfig();
    if (!config) {
      return NextResponse.json(
        { error: "No enterprise entity selected." },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(req.url);
    const date = (searchParams.get("date") || "").trim();
    if (!date) {
      return NextResponse.json(
        { error: "Missing required 'date' query parameter (YYYY-MM-DD)." },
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

    const userFilter = JSON.stringify({
      _and: [
        { is_employee: { _eq: 1 } },
        { _or: [{ is_deleted: { _null: true } }, { is_deleted: { _eq: 0 } }] },
      ],
    });

    const [users, departments, approvals] = await Promise.all([
      directusGet(
        `/items/user?filter=${encodeURIComponent(userFilter)}&limit=-1&fields=user_id,user_fname,user_lname,user_department,is_deleted,is_employee,is_flexible_schedule`
      ),
      directusGet(`/items/department?limit=-1&fields=department_id,department_name`),
      directusGet(
        `/items/attendance_approval?filter[date_schedule][_eq]=${encodeURIComponent(date)}&limit=-1&fields=*`
      ),
    ]);

    const deptMap = new Map<number, string>();
    for (const d of departments as Array<{ department_id: number; department_name: string }>) {
      deptMap.set(Number(d.department_id), String(d.department_name || ""));
    }

    const approvalByEmp = new Map<number, Record<string, unknown>>();
    for (const a of approvals as Array<Record<string, unknown>>) {
      const empId = Number(a.employee_id);
      if (Number.isFinite(empId) && empId > 0) {
        approvalByEmp.set(empId, a);
      }
    }

    const rows = (users as Array<Record<string, unknown>>)
      .filter((u) => isTruthyFlag(u.is_employee) && !isDeletedFlag(u.is_deleted))
      .map((u) => {
        const empId = Number(u.user_id);
        const deptId = u.user_department != null ? Number(u.user_department) : null;
        const deptName = deptId != null ? deptMap.get(deptId) ?? null : null;
        const approval = approvalByEmp.get(empId) ?? null;
        const approvalId = approval ? Number(approval.approval_id ?? approval.id ?? 0) || null : null;

        return {
          employee_id: empId,
          employee_name: `${u.user_fname || ""} ${u.user_lname || ""}`.trim() || `Employee #${empId}`,
          department_id: deptId,
          department_name: deptName,
          is_deleted: isDeletedFlag(u.is_deleted),
          is_flexible_schedule: isFlexibleFlag(u.is_flexible_schedule),
          is_missing: !approval,
          approval_id: approvalId,
          date_schedule: date,
          work_minutes: clampNonNegInt(approval?.work_minutes ?? 0),
          late_minutes: clampNonNegInt(approval?.late_minutes ?? 0),
          undertime_minutes: clampNonNegInt(approval?.undertime_minutes ?? 0),
          overtime_minutes: clampNonNegInt(approval?.overtime_minutes ?? 0),
          remarks: approval?.remarks ? String(approval.remarks) : "",
          status: approval?.status === "rejected" ? "rejected" : "approved",
        };
      })
      .sort((a, b) => a.employee_name.localeCompare(b.employee_name));

    const departmentList = (departments as Array<{ department_id: number; department_name: string }>)
      .map((d) => ({
        department_id: Number(d.department_id),
        department_name: String(d.department_name || ""),
      }))
      .sort((a, b) => a.department_name.localeCompare(b.department_name));

    return NextResponse.json({
      data: rows,
      departments: departmentList,
    });
  } catch (error: unknown) {
    console.error("GET /api/attendance/daily-approvals error:", error);
    const message = error instanceof Error ? error.message : "Failed to load daily approvals";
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
    if (!body) {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }

    const items: Array<Record<string, unknown>> = Array.isArray(body.items)
      ? body.items
      : [body];

    if (items.length === 0) {
      return NextResponse.json({ error: "No approval records provided." }, { status: 400 });
    }

    const headers = buildForwardHeaders(req, config, { contentType: "application/json" });

    const results: Array<{ employee_id: number; action: "created" | "updated"; approval_id?: number }> = [];

    for (const item of items) {
      const employeeId = Number(item.employee_id);
      const dateSchedule = String(item.date_schedule || "").trim();
      const approvalId = item.approval_id != null ? Number(item.approval_id) : null;

      if (!Number.isFinite(employeeId) || employeeId <= 0 || !dateSchedule) {
        continue;
      }

      const payload = {
        employee_id: employeeId,
        date_schedule: dateSchedule,
        approved_by: Number(item.approved_by) || 1,
        work_minutes: clampNonNegInt(item.work_minutes),
        late_minutes: clampNonNegInt(item.late_minutes),
        undertime_minutes: clampNonNegInt(item.undertime_minutes),
        overtime_minutes: clampNonNegInt(item.overtime_minutes),
        remarks: typeof item.remarks === "string" && item.remarks.trim() !== "" ? item.remarks.trim() : null,
        status: item.status === "rejected" ? "rejected" : "approved",
      };

      if (approvalId && Number.isFinite(approvalId) && approvalId > 0) {
        const res = await fetch(buildUrl(config.apiBase, `/items/attendance_approval/${approvalId}`), {
          method: "PATCH",
          headers,
          body: JSON.stringify(payload),
          cache: "no-store",
        });
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            json?.errors?.[0]?.message || `Failed to update approval #${approvalId} (${res.status})`
          );
        }
        results.push({ employee_id: employeeId, action: "updated", approval_id: approvalId });
      } else {
        const res = await fetch(buildUrl(config.apiBase, `/items/attendance_approval`), {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
          cache: "no-store",
        });
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            json?.errors?.[0]?.message || `Failed to create approval for employee #${employeeId} (${res.status})`
          );
        }
        const createdId = Number(json?.data?.approval_id ?? json?.data?.id ?? 0) || undefined;
        results.push({ employee_id: employeeId, action: "created", approval_id: createdId });
      }
    }

    return NextResponse.json({ success: true, results });
  } catch (error: unknown) {
    console.error("POST /api/attendance/daily-approvals error:", error);
    const message = error instanceof Error ? error.message : "Failed to save daily approval";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
