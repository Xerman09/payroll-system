import type {
  AttendanceLog,
  AttendanceApproval,
  DepartmentSchedule,
  AttendanceChangeRequestWithUser,
  DailyApprovalRow,
  DailyApprovalDepartment,
  SaveDailyApprovalPayload,
} from "../types";
import { parseJsonSafe } from "@/lib/api-helper";

const BASE_API = "/api/attendance";

function extractDirectusErrorMessage(json: unknown): string | null {
  if (!json || typeof json !== "object") return null;
  const j = json as Record<string, unknown>;

  if (Array.isArray(j.errors) && j.errors.length > 0) {
    const e0 = j.errors[0] as Record<string, unknown> | null;
    return (e0?.message as string) || ((e0?.extensions as Record<string, unknown>)?.code as string) || "Directus error";
  }

  if (typeof j.error === "string") return j.error;

  return null;
}

async function apiFetch(baseUrl: string, path: string, options?: RequestInit) {
  const method = options?.method || "GET";
  
  if (method === "GET") {
    const res = await fetch(`${baseUrl}?path=${encodeURIComponent(path)}`, {
      cache: "no-store",
      ...options,
    });
    const json = await res.json().catch(() => null);

    if (!res.ok) {
      const msg = extractDirectusErrorMessage(json) || `HTTP ${res.status} ${path}`;
      throw new Error(msg);
    }
    const directusMsg = extractDirectusErrorMessage(json);
    if (directusMsg) throw new Error(directusMsg);
    
    return json;
  } else {
    // POST, PATCH, DELETE
    const payload = options?.body ? JSON.parse(options.body as string) : undefined;
    const reqBody = JSON.stringify({ path, payload });
    
    const res = await fetch(baseUrl, {
      method,
      headers: { "Content-Type": "application/json", ...options?.headers },
      body: reqBody,
    });
    
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = extractDirectusErrorMessage(json) || `HTTP ${res.status} ${path}`;
      throw new Error(msg);
    }
    const directusMsg = extractDirectusErrorMessage(json);
    if (directusMsg) throw new Error(directusMsg);

    return json;
  }
}

export async function fetchPendingLogs(includeApproved = false): Promise<AttendanceLog[]> {
  const filter = JSON.stringify(
    includeApproved
      ? {
          _or: [
            { approve_status: { _eq: "pending" } },
            { approve_status: { _eq: "approved" } },
            { approve_status: { _null: true } },
          ],
        }
      : {
          _or: [
            { approve_status: { _eq: "pending" } },
            { approve_status: { _null: true } },
          ],
        }
  );
  // also fetch related user and department data
  const fields = "*,user_id.user_id,user_id.user_fname,user_id.user_lname,department_id.department_id,department_id.department_name";
  const url = `/items/attendance_log?filter=${filter}&fields=${fields}&sort=-log_date&limit=200`;
  
  const json = await apiFetch(BASE_API, url);
  
  // map relations
  return (json.data || []).map((row: any) => ({
    ...row,
    user: row.user_id,
    user_id: row.user_id?.user_id,
    department: row.department_id,
    department_id: row.department_id?.department_id,
  }));
}

export async function fetchExistingApproval(
  employeeId: number,
  dateSchedule: string
): Promise<AttendanceApproval | null> {
  try {
    const cleanDate = String(dateSchedule || "").split("T")[0];
    const filter = JSON.stringify({
      _and: [
        { employee_id: { _eq: employeeId } },
        { date_schedule: { _eq: cleanDate } },
      ],
    });
    const url = `/items/attendance_approval?filter=${filter}&limit=1`;
    const json = await apiFetch(BASE_API, url);
    return Array.isArray(json?.data) && json.data.length > 0 ? json.data[0] : null;
  } catch {
    return null;
  }
}

export async function fetchDepartmentSchedule(deptId: number): Promise<DepartmentSchedule | null> {
  const filter = JSON.stringify({ department_id: { _eq: deptId } });
  const url = `/items/department_schedule?filter=${filter}`;
  const json = await apiFetch(BASE_API, url);
  return json.data && json.data.length > 0 ? json.data[0] : null;
}

export async function fetchOvertimeRequest(userId: number, date: string): Promise<any | null> {
  const filter = JSON.stringify({
    _and: [
      { user_id: { _eq: userId } },
      { request_date: { _eq: date } }
    ]
  });
  const url = `/items/overtime_request?filter=${filter}&sort=-filed_at`;
  const json = await apiFetch(BASE_API, url);
  return json.data && json.data.length > 0 ? json.data[0] : null;
}

export async function fetchUndertimeRequest(userId: number, date: string): Promise<any | null> {
  try {
    const filter = JSON.stringify({
      _and: [
        { user_id: { _eq: userId } },
        { request_date: { _eq: date } }
      ]
    });
    const url = `/items/undertime_request?filter=${filter}&sort=-filed_at`;
    const json = await apiFetch(BASE_API, url);
    return json.data && json.data.length > 0 ? json.data[0] : null;
  } catch {
    return null;
  }
}

export async function fetchLeaveRequest(userId: number, date: string): Promise<any | null> {
  try {
    const filter = JSON.stringify({
      _and: [
        { user_id: { _eq: userId } },
        { leave_start: { _lte: date } },
        { leave_end: { _gte: date } }
      ]
    });
    const url = `/items/leave_request?filter=${filter}&sort=-filed_at`;
    const json = await apiFetch(BASE_API, url);
    return json.data && json.data.length > 0 ? json.data[0] : null;
  } catch {
    return null;
  }
}

export async function fetchNightDiffSettings(): Promise<{ startTime: string; endTime: string; maxWorkingHours: number }> {
  try {
    const filter = JSON.stringify({
      setting_key: { _in: ["payroll_night_diff_start_time", "payroll_night_diff_end_time", "payroll_max_working_hours"] }
    });
    const json = await apiFetch(BASE_API, `/items/general_setting?filter=${filter}`);
    let startTime = "22:00";
    let endTime = "06:00";
    let maxWorkingHours = 0;
    if (Array.isArray(json?.data)) {
      for (const row of json.data) {
        if (row.setting_key === "payroll_night_diff_start_time" && row.setting_value) {
          startTime = row.setting_value;
        }
        if (row.setting_key === "payroll_night_diff_end_time" && row.setting_value) {
          endTime = row.setting_value;
        }
        if (row.setting_key === "payroll_max_working_hours" && row.setting_value) {
          maxWorkingHours = parseFloat(row.setting_value) || 0;
        }
      }
    }
    return { startTime, endTime, maxWorkingHours };
  } catch {
    return { startTime: "22:00", endTime: "06:00", maxWorkingHours: 0 };
  }
}

export async function submitApproval(
  logId: number, 
  payload: Partial<AttendanceApproval>,
  existingApprovalId?: number | null
): Promise<void> {
  // 1. Update existing or create new attendance_approval record
  if (existingApprovalId && Number.isFinite(existingApprovalId) && existingApprovalId > 0) {
    await apiFetch(BASE_API, `/items/attendance_approval/${existingApprovalId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  } else {
    await apiFetch(BASE_API, "/items/attendance_approval", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  // 2. Update the attendance_log status to approved (or rejected)
  await apiFetch(BASE_API, `/items/attendance_log/${logId}`, {
    method: "PATCH",
    body: JSON.stringify({ approve_status: payload.status }),
  });
}

export async function fetchChangeRequests(
  status: "pending" | "all" | "approved" | "rejected" = "pending",
  limit = 100
): Promise<{
  data: AttendanceChangeRequestWithUser[];
  total: number;
  pendingCount: number;
  unavailable?: boolean;
  unavailableReason?: string;
}> {
  const sp = new URLSearchParams({
    status,
    limit: String(limit),
  });
  const res = await fetch(`/api/attendance/change-requests?${sp.toString()}`, {
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.error || `Failed to fetch change requests (${res.status})`);
  }
  return {
    data: Array.isArray(json?.data) ? json.data : [],
    total: Number(json?.total ?? 0),
    pendingCount: Number(json?.pendingCount ?? 0),
    unavailable: Boolean(json?.unavailable),
    unavailableReason: typeof json?.unavailableReason === "string" ? json.unavailableReason : undefined,
  };
}

export async function reviewChangeRequest(
  id: number,
  status: "approved" | "rejected"
): Promise<void> {
  const res = await fetch(`/api/attendance/change-requests/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.error || `Failed to ${status} change request`);
  }
}

export async function fetchDailyApprovals(
  date: string
): Promise<{ data: DailyApprovalRow[]; departments: DailyApprovalDepartment[] }> {
  const sp = new URLSearchParams({ date });
  const res = await fetch(`/api/attendance/daily-approvals?${sp.toString()}`, {
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.error || `Failed to load daily approvals (${res.status})`);
  }
  return {
    data: Array.isArray(json?.data) ? json.data : [],
    departments: Array.isArray(json?.departments) ? json.departments : [],
  };
}

export async function saveDailyApprovals(
  items: SaveDailyApprovalPayload[]
): Promise<Array<{ employee_id: number; action: "created" | "updated"; approval_id?: number }>> {
  const res = await fetch("/api/attendance/daily-approvals", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.error || `Failed to save daily approvals (${res.status})`);
  }
  return Array.isArray(json?.results) ? json.results : [];
}
