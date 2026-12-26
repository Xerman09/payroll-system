import { NextRequest, NextResponse } from "next/server";
import { resolveApiConfig, buildForwardHeaders } from "@/lib/api-helper";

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

function addOneDayYmd(ymd: string): string {
  const m = String(ymd || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return ymd;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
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
    const from = (searchParams.get("from") || "").trim();
    const to = (searchParams.get("to") || "").trim();

    if (!from || !to) {
      return NextResponse.json(
        { error: "Missing required 'from' and 'to' query parameters (YYYY-MM-DD)." },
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

    const logFilter = JSON.stringify({
      _and: [{ log_date: { _gte: from } }, { log_date: { _lte: to } }],
    });
    const approvalFilter = JSON.stringify({
      _and: [{ date_schedule: { _gte: from } }, { date_schedule: { _lte: to } }],
    });
    const toNextDay = addOneDayYmd(to);
    const otFilter = JSON.stringify({
      _and: [
        { request_date: { _gte: from } },
        { request_date: { _lt: toNextDay } },
      ],
    });
    const utFilter = JSON.stringify({
      _and: [
        { request_date: { _gte: from } },
        { request_date: { _lt: toNextDay } },
      ],
    });
    const leaveFilter = JSON.stringify({
      _and: [
        { leave_start: { _lt: toNextDay } },
        { leave_end: { _gte: from } },
      ],
    });

    const userFilter = JSON.stringify({ is_employee: { _eq: 1 } });

    const [
      usersRaw,
      deptsRaw,
      schedulesRaw,
      logsRaw,
      approvalsRaw,
      overtimeRaw,
      undertimeRaw,
      leaveRaw,
      penaltySettingRaw,
    ] = await Promise.all([
      directusGet(
        `/items/user?filter=${encodeURIComponent(userFilter)}&limit=-1&fields=user_id,user_fname,user_lname,user_department,is_deleted,is_employee,is_flexible_schedule`
      ),
      directusGet(`/items/department?limit=-1&fields=department_id,department_name`),
      directusGet(`/items/department_schedule?limit=-1&fields=*`).catch(() => []),
      directusGet(
        `/items/attendance_log?filter=${encodeURIComponent(logFilter)}&limit=-1&fields=log_id,user_id,department_id,log_date,time_in,lunch_start,lunch_end,break_start,break_end,time_out,status,approve_status`
      ),
      directusGet(
        `/items/attendance_approval?filter=${encodeURIComponent(approvalFilter)}&limit=-1&fields=*`
      ),
      directusGet(
        `/items/overtime_request?filter=${encodeURIComponent(otFilter)}&limit=-1&fields=overtime_id,user_id,request_date,sched_timeout,ot_from,ot_to,duration_minutes,purpose,remarks,status,filed_at,approved_at`
      ).catch(() => []),
      directusGet(
        `/items/undertime_request?filter=${encodeURIComponent(utFilter)}&limit=-1&fields=undertime_id,user_id,request_date,sched_timeout,actual_timeout,duration_minutes,reason,remarks,status,filed_at,approved_at`
      ).catch(() => []),
      directusGet(
        `/items/leave_request?filter=${encodeURIComponent(leaveFilter)}&limit=-1&fields=leave_id,user_id,leave_type,leave_start,leave_end,total_days,reason,remarks,status,is_paid,filed_at,approved_at`
      ).catch(() => []),
      directusGet(
        `/items/general_setting?filter[setting_key][_eq]=payroll_no_time_out_undertime_amount&limit=1&fields=setting_value`
      ).catch(() => []),
    ]);

    const rawPenaltyVal = (penaltySettingRaw as Array<{ setting_value?: unknown }>)?.[0]?.setting_value;
    const parsedPenalty =
      rawPenaltyVal !== undefined && rawPenaltyVal !== null && String(rawPenaltyVal).trim() !== ""
        ? Number(rawPenaltyVal)
        : NaN;
    const noTimeOutPenalty = Number.isFinite(parsedPenalty) && parsedPenalty >= 0 ? Math.trunc(parsedPenalty) : 240;

    const deptMap = new Map<number, string>();
    const departments = (deptsRaw as Array<{ department_id: number; department_name: string }>)
      .map((d) => {
        const id = Number(d.department_id);
        const name = String(d.department_name || "");
        deptMap.set(id, name);
        return { department_id: id, department_name: name };
      })
      .sort((a, b) => a.department_name.localeCompare(b.department_name));

    const users = (usersRaw as Array<Record<string, unknown>>)
      .filter((u) => isBitTrue(u.is_employee))
      .map((u) => {
        const id = Number(u.user_id);
        const deptId = u.user_department != null ? Number(u.user_department) : null;
        return {
          user_id: id,
          user_fname: String(u.user_fname || ""),
          user_lname: String(u.user_lname || ""),
          employee_name: `${u.user_fname || ""} ${u.user_lname || ""}`.trim() || `Employee #${id}`,
          department_id: deptId,
          department_name: deptId != null ? deptMap.get(deptId) ?? null : null,
          is_deleted: isBitTrue(u.is_deleted),
          is_flexible_schedule: isBitTrue(u.is_flexible_schedule),
        };
      })
      .sort((a, b) => a.employee_name.localeCompare(b.employee_name));

    const employeeIdSet = new Set(users.map((u) => u.user_id));
    const filteredLogs = (logsRaw as Array<Record<string, unknown>>).filter((l) =>
      employeeIdSet.has(Number(l.user_id))
    );
    const filteredApprovals = (approvalsRaw as Array<Record<string, unknown>>).filter((a) =>
      employeeIdSet.has(Number(a.employee_id))
    );
    const filteredOvertime = (overtimeRaw as Array<Record<string, unknown>>).filter((o) =>
      employeeIdSet.has(Number(o.user_id))
    );
    const filteredUndertime = (undertimeRaw as Array<Record<string, unknown>>).filter((u) =>
      employeeIdSet.has(Number(u.user_id))
    );
    const filteredLeaves = (leaveRaw as Array<Record<string, unknown>>).filter((lv) =>
      employeeIdSet.has(Number(lv.user_id))
    );

    return NextResponse.json({
      users,
      departments,
      schedules: schedulesRaw,
      logs: filteredLogs,
      approvals: filteredApprovals,
      overtimeRequests: filteredOvertime,
      undertimeRequests: filteredUndertime,
      leaveRequests: filteredLeaves,
      noTimeOutPenalty,
    });
  } catch (error: unknown) {
    console.error("GET /api/attendance/cutoff-approvals error:", error);
    const message = error instanceof Error ? error.message : "Failed to load cutoff approvals";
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
      return NextResponse.json({ error: "No cutoff approval items provided." }, { status: 400 });
    }

    const headers = buildForwardHeaders(req, config, { contentType: "application/json" });
    const nowIso = new Date().toISOString();
    const results: Array<{ employee_id: number; date_schedule: string; action: "created" | "updated" }> = [];

    for (const item of items) {
      const employeeId = Number(item.employee_id);
      const dateSchedule = String(item.date_schedule || "").split("T")[0].trim();
      const approvalId = item.approval_id != null ? Number(item.approval_id) : null;
      const logId = item.log_id != null ? Number(item.log_id) : null;
      const status = item.status === "rejected" ? "rejected" : "approved";

      if (!Number.isFinite(employeeId) || employeeId <= 0 || !dateSchedule) {
        continue;
      }

      const payload = {
        employee_id: employeeId,
        date_schedule: dateSchedule,
        approved_by: Number(item.approved_by) || 1,
        approved_at: nowIso,
        work_minutes: clampNonNegInt(item.work_minutes),
        late_minutes: clampNonNegInt(item.late_minutes),
        undertime_minutes: clampNonNegInt(item.undertime_minutes),
        overtime_minutes: clampNonNegInt(item.overtime_minutes),
        remarks:
          typeof item.remarks === "string" && item.remarks.trim() !== ""
            ? item.remarks.trim()
            : null,
        status,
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
        results.push({ employee_id: employeeId, date_schedule: dateSchedule, action: "updated" });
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
            json?.errors?.[0]?.message || `Failed to create approval for ${dateSchedule} (${res.status})`
          );
        }
        results.push({ employee_id: employeeId, date_schedule: dateSchedule, action: "created" });
      }

      // Sync attendance_log.approve_status if a log_id exists
      if (logId && Number.isFinite(logId) && logId > 0) {
        await fetch(buildUrl(config.apiBase, `/items/attendance_log/${logId}`), {
          method: "PATCH",
          headers,
          body: JSON.stringify({ approve_status: status }),
          cache: "no-store",
        }).catch((err) => {
          console.warn(`Failed to sync approve_status for log #${logId}:`, err);
        });
      }
    }

    return NextResponse.json({ success: true, results });
  } catch (error: unknown) {
    console.error("POST /api/attendance/cutoff-approvals error:", error);
    const message = error instanceof Error ? error.message : "Failed to save cutoff approvals";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
