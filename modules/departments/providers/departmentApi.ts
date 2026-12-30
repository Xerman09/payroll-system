import type { Department, DepartmentSchedule, UserLookup } from "../types";
import {
  PAYROLL_EXCLUDED_DEPARTMENTS_KEY,
  parseExcludedDepartmentIds,
  serializeExcludedDepartmentIds,
} from "@/lib/payroll-departments";

const BASE_API = "/api/departments";
const USERS_API = "/api/employees"; // we can reuse employees endpoint for users
const BATCH_SIZE = 100;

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

async function fetchAllInBatches<T>(baseUrl: string, endpoint: string): Promise<T[]> {
  let allItems: T[] = [];
  let page = 1;
  let hasMore = true;

  while (hasMore) {
    const delimiter = endpoint.includes("?") ? "&" : "?";
    const url = `${endpoint}${delimiter}limit=${BATCH_SIZE}&page=${page}`;

    const json = await apiFetch(baseUrl, url);
    const rows = json.data || [];

    allItems = [...allItems, ...rows];

    if (rows.length < BATCH_SIZE) hasMore = false;
    else page++;
  }

  return allItems;
}

export type DepartmentListParams = {
  page: number;
  pageSize: number;
  search?: string;
  sortField?: keyof Department;
  sortOrder?: "asc" | "desc";
};

export async function fetchDepartmentsPaged({
  page,
  pageSize,
  search,
  sortField = "department_id",
  sortOrder = "asc",
}: DepartmentListParams): Promise<{ rows: Department[]; total: number }> {
  type DirectusFilter = {
    _and?: Array<Record<string, unknown>>;
  };
  const filterParams: DirectusFilter = {};
  const _and: Array<Record<string, unknown>> = [
    { _or: [{ is_delete: { _null: true } }, { is_delete: { _eq: 0 } }] },
  ];

  const q = (search ?? "").trim();
  const isNumericId = q.length > 0 && /^[0-9]+$/.test(q);
  const numericId = isNumericId ? Number(q) : null;

  if (q) {
    const orFilters: Record<string, unknown>[] = [
      { department_name: { _icontains: q } },
      { department_head: { _icontains: q } },
    ];
    if (numericId !== null && Number.isFinite(numericId)) {
      orFilters.push({ department_id: { _eq: numericId } });
    }
    _and.push({ _or: orFilters });
  }

  if (_and.length > 0) {
    filterParams._and = _and;
  }

  const params: Record<string, string> = {
    limit: String(pageSize),
    offset: String((page - 1) * pageSize),
    sort: sortOrder === "desc" ? `-${String(sortField)}` : String(sortField),
    meta: "filter_count",
  };
  
  if (Object.keys(filterParams).length > 0) {
    params.filter = JSON.stringify(filterParams);
  }

  const query = new URLSearchParams(params).toString();
  const url = `/items/department?${query}`;

  const json = await apiFetch(BASE_API, url);
  const rawRows = (json.data || []) as Department[];
  const rows = rawRows.filter((d: any) => {
    const del = d.is_delete ?? d.is_deleted;
    return !(del === 1 || del === true || del === "1" || del?.data?.[0] === 1);
  });
  const total = Number(json.meta?.filter_count) || rows.length;
  return { rows, total };
}

export async function fetchAllDepartments(): Promise<Department[]> {
  const filter = JSON.stringify({ _or: [{ is_delete: { _null: true } }, { is_delete: { _eq: 0 } }] });
  const raw = await fetchAllInBatches<Department>(BASE_API, `/items/department?filter=${encodeURIComponent(filter)}&sort=department_name`)
    .catch(() => fetchAllInBatches<Department>(BASE_API, "/items/department?sort=department_name"));
  return raw.filter((d: any) => {
    const del = d.is_delete ?? d.is_deleted;
    return !(del === 1 || del === true || del === "1" || del?.data?.[0] === 1);
  });
}

export async function fetchAllUsers(): Promise<UserLookup[]> {
  // Assuming all employees can be heads.
  const filter = JSON.stringify({ _and: [{ is_employee: { _eq: 1 } }, { _or: [{ is_deleted: { _null: true } }, { is_deleted: { _eq: 0 } }] }] });
  return fetchAllInBatches<UserLookup>(USERS_API, `/items/user?filter=${filter}&sort=user_lname`);
}

export async function fetchDepartmentById(id: number): Promise<Department | null> {
  const json = await apiFetch(BASE_API, `/items/department/${id}`);
  return json.data || null;
}

export async function fetchGeneralSetting(key: string): Promise<string | null> {
  try {
    const params = new URLSearchParams({
      "filter[setting_key][_eq]": key,
    });
    const json = await apiFetch(BASE_API, `/items/general_setting?${params.toString()}`);
    const data = json.data || [];
    if (data.length > 0 && data[0].setting_value != null) {
      return String(data[0].setting_value).trim();
    }
    return null;
  } catch (error) {
    console.error("Failed to fetch general setting:", error);
    return null;
  }
}

export async function createDepartment(payload: Partial<Department>): Promise<Department> {
  const readOnly = await fetchGeneralSetting("payroll_department_management_read_only");
  if (readOnly === "1" || readOnly === "true") {
    throw new Error("Department Management is read-only. Adding departments is disabled.");
  }
  const json = await apiFetch(BASE_API, "/items/department", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return json.data;
}

export async function updateDepartment(id: number, payload: Partial<Department>): Promise<Department> {
  const readOnly = await fetchGeneralSetting("payroll_department_management_read_only");
  if (readOnly === "1" || readOnly === "true") {
    throw new Error("Department Management is read-only. Editing departments is disabled.");
  }
  const json = await apiFetch(BASE_API, `/items/department/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return json.data;
}

export async function deleteDepartment(id: number): Promise<void> {
  const readOnly = await fetchGeneralSetting("payroll_department_management_read_only");
  if (readOnly === "1" || readOnly === "true") {
    throw new Error("Department Management is read-only. Deleting departments is disabled.");
  }
  await apiFetch(BASE_API, `/items/department/${id}`, {
    method: "DELETE",
  });
}

// ==================== DEPARTMENT SCHEDULES ====================

export async function fetchAllDepartmentSchedules(): Promise<DepartmentSchedule[]> {
  try {
    return await fetchAllInBatches<DepartmentSchedule>(
      BASE_API,
      "/items/department_schedule?sort=department_id"
    );
  } catch (err) {
    console.error("Failed to fetch department schedules:", err);
    return [];
  }
}

export async function saveDepartmentSchedule(
  payload: DepartmentSchedule
): Promise<DepartmentSchedule> {
  const { schedule_id, ...body } = payload;
  if (schedule_id && Number.isFinite(Number(schedule_id)) && Number(schedule_id) > 0) {
    const json = await apiFetch(BASE_API, `/items/department_schedule/${schedule_id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    return json.data;
  }
  const json = await apiFetch(BASE_API, "/items/department_schedule", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return json.data;
}

export async function deleteDepartmentSchedule(scheduleId: number): Promise<void> {
  await apiFetch(BASE_API, `/items/department_schedule/${scheduleId}`, {
    method: "DELETE",
  });
}

// ==================== PAYROLL DEPARTMENT INCLUSION ====================

export async function fetchExcludedPayrollDepartmentIds(): Promise<Set<number>> {
  try {
    const raw = await fetchGeneralSetting(PAYROLL_EXCLUDED_DEPARTMENTS_KEY);
    return parseExcludedDepartmentIds(raw);
  } catch (err) {
    console.error("Failed to fetch excluded payroll departments:", err);
    return new Set<number>();
  }
}

export async function saveExcludedPayrollDepartmentIds(ids: Iterable<number>): Promise<void> {
  const res = await fetch("/api/general-settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      setting_key: PAYROLL_EXCLUDED_DEPARTMENTS_KEY,
      setting_value: serializeExcludedDepartmentIds(ids),
    }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) {
    throw new Error(json?.error || "Failed to update payroll department setting");
  }
}
