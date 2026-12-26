import { NextRequest, NextResponse } from "next/server";
import { resolveApiConfig, buildForwardHeaders } from "@/lib/api-helper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildUrl(base: string, path: string) {
  const b = String(base || "").replace(/\/+$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${b}${p}`;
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

function addOneDayYmd(ymd: string): string {
  const m = String(ymd || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return ymd;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1));
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const da = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${mo}-${da}`;
}

function toSaveDateTime(ymd: string, hhmm: string | null | undefined): string | null {
  if (!hhmm || !String(hhmm).trim()) return null;
  const s = String(hhmm).trim();
  if (s.includes("T")) return s;
  const m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const hh = m[1].padStart(2, "0");
  const mm = m[2].padStart(2, "0");
  const ss = (m[3] || "00").padStart(2, "0");
  return `${ymd}T${hh}:${mm}:${ss}`;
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

    const { searchParams } = new URL(req.url);
    const mode = searchParams.get("mode");

    // 1. Metadata mode: return active employees + departments
    if (mode === "meta") {
      const userFilter = JSON.stringify({
        _and: [
          { is_employee: { _eq: 1 } },
          { _or: [{ is_deleted: { _null: true } }, { is_deleted: { _eq: 0 } }] },
        ],
      });
      const [usersRaw, deptsRaw] = await Promise.all([
        directusGet(
          `/items/user?filter=${encodeURIComponent(userFilter)}&limit=-1&fields=user_id,user_fname,user_lname,user_department,is_deleted,is_employee`
        ),
        directusGet(`/items/department?limit=-1&fields=department_id,department_name`),
      ]);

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
        .filter((u) => isTruthyFlag(u.is_employee) && !isDeletedFlag(u.is_deleted))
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
            is_deleted: false,
          };
        })
        .sort((a, b) => a.employee_name.localeCompare(b.employee_name));

      return NextResponse.json({ users, departments });
    }

    // 2. Per-employee range mode
    const employeeId = searchParams.get("employeeId");
    const from = searchParams.get("from");
    const to = searchParams.get("to");

    if (employeeId && from && to) {
      const filter = JSON.stringify({
        _and: [
          { user_id: { _eq: Number(employeeId) } },
          { log_date: { _gte: from } },
          { log_date: { _lte: to } },
        ],
      });
      const logs = await directusGet(
        `/items/attendance_log?filter=${encodeURIComponent(filter)}&limit=-1&sort=-log_date&fields=log_id,user_id,department_id,log_date,time_in,lunch_start,lunch_end,break_start,break_end,time_out,status,approve_status`
      );
      return NextResponse.json({ data: logs });
    }

    // 3. Per-day mode across all employees
    const date = searchParams.get("date");
    if (date) {
      const logs = await directusGet(
        `/items/attendance_log?filter[log_date][_eq]=${encodeURIComponent(date)}&limit=-1&fields=log_id,user_id,department_id,log_date,time_in,lunch_start,lunch_end,break_start,break_end,time_out,status,approve_status`
      );
      return NextResponse.json({ data: logs });
    }

    return NextResponse.json(
      { error: "Provide mode=meta, (employeeId, from, to), or date." },
      { status: 400 }
    );
  } catch (error: unknown) {
    console.error("GET /api/attendance/edit-logs error:", error);
    const message = error instanceof Error ? error.message : "Failed to load attendance logs";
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
      return NextResponse.json({ error: "No attendance log records provided." }, { status: 400 });
    }

    const headers = buildForwardHeaders(req, config, { contentType: "application/json" });
    const results: Array<{
      user_id: number;
      log_date: string;
      action: "created" | "updated";
      log_id?: number;
      time_out?: string | null;
    }> = [];

    for (const item of items) {
      const userId = Number(item.user_id);
      const departmentId = item.department_id != null ? Number(item.department_id) : null;
      const logDate = String(item.log_date || "").split("T")[0].trim();
      const logId = item.log_id != null ? Number(item.log_id) : null;
      const timeOutNextDay = Boolean(item.time_out_next_day);

      if (!Number.isFinite(userId) || userId <= 0 || !logDate) {
        continue;
      }

      const timeOutDate = timeOutNextDay ? addOneDayYmd(logDate) : logDate;
      const timePayload = {
        time_in: toSaveDateTime(logDate, item.time_in as string | null | undefined),
        lunch_start: toSaveDateTime(logDate, item.lunch_start as string | null | undefined),
        lunch_end: toSaveDateTime(logDate, item.lunch_end as string | null | undefined),
        break_start: toSaveDateTime(logDate, item.break_start as string | null | undefined),
        break_end: toSaveDateTime(logDate, item.break_end as string | null | undefined),
        time_out: toSaveDateTime(timeOutDate, item.time_out as string | null | undefined),
      };

      if (logId && Number.isFinite(logId) && logId > 0) {
        const res = await fetch(buildUrl(config.apiBase, `/items/attendance_log/${logId}`), {
          method: "PATCH",
          headers,
          body: JSON.stringify(timePayload),
          cache: "no-store",
        });
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            json?.errors?.[0]?.message || `Failed to update attendance log #${logId} (${res.status})`
          );
        }
        results.push({
          user_id: userId,
          log_date: logDate,
          action: "updated",
          log_id: logId,
          time_out: timePayload.time_out,
        });
      } else {
        if (!departmentId) {
          throw new Error(`Cannot create attendance log for employee #${userId}: missing department.`);
        }
        const createPayload = {
          user_id: userId,
          department_id: departmentId,
          log_date: logDate,
          approve_status: "pending",
          status: "On Time",
          ...timePayload,
        };
        const res = await fetch(buildUrl(config.apiBase, `/items/attendance_log`), {
          method: "POST",
          headers,
          body: JSON.stringify(createPayload),
          cache: "no-store",
        });
        const json = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            json?.errors?.[0]?.message || `Failed to create attendance log for ${logDate} (${res.status})`
          );
        }
        const createdId = Number(json?.data?.log_id ?? json?.data?.id ?? 0) || undefined;
        results.push({
          user_id: userId,
          log_date: logDate,
          action: "created",
          log_id: createdId,
          time_out: timePayload.time_out,
        });
      }
    }

    return NextResponse.json({ success: true, results });
  } catch (error: unknown) {
    console.error("POST /api/attendance/edit-logs error:", error);
    const message = error instanceof Error ? error.message : "Failed to save attendance log";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
