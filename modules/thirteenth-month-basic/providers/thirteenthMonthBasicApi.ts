// modules/thirteenth-month-basic/providers/thirteenthMonthBasicApi.ts

const BASE_API = "/api/dashboard";

async function apiFetch(path: string, params: Record<string, string> = {}) {
  const qs = new URLSearchParams(params).toString();
  const url = `${BASE_API}?path=${encodeURIComponent(path)}${qs ? "&" : ""}${qs}`;

  const res = await fetch(url, {
    cache: "no-store",
  });

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const errMsg = json?.errors?.[0]?.message || json?.error || `HTTP ${res.status} fetching ${path}`;
    throw new Error(errMsg);
  }

  return json?.data || [];
}

export async function fetchUsers(): Promise<Record<string, unknown>[]> {
  return apiFetch("/items/user", {
    limit: "1000",
    "filter[is_employee][_eq]": "1",
    fields: "user_id,user_fname,user_mname,user_lname,user_department,user_position,user_dateOfHire,is_deleted",
  });
}

export async function fetchDepartments(): Promise<Record<string, unknown>[]> {
  return apiFetch("/items/department", {
    limit: "500",
    fields: "department_id,department_name,is_delete",
  });
}

export async function fetchWages(): Promise<Record<string, unknown>[]> {
  return apiFetch("/items/user_wage_management", {
    limit: "1000",
    fields: "id,user_id,monthly_rate,daily_wage,isCard",
  });
}

export async function fetchPostedPayrollRuns(): Promise<Record<string, unknown>[]> {
  return apiFetch("/items/payroll_run", {
    limit: "300",
    "filter[status][_eq]": "POSTED",
    sort: "-cutoff_start",
    fields: "payroll_run_id,payroll_ref_no,status,department_id,cutoff_id,cutoff_start,cutoff_end,posted_at",
  });
}

export async function fetchPayrollRunEmployees(runIds?: (number | string)[]): Promise<Record<string, unknown>[]> {
  const params: Record<string, string> = {
    limit: "5000",
    "filter[payroll_run_id][status][_eq]": "POSTED",
    fields:
      "id,payroll_run_id,user_id,employee_name,department_name,cutoff_start,cutoff_end,cutoff_label,total_days_worked,daily_rate,monthly_rate,basic_pay,late_deduction,undertime_deduction,leave_amount,gross_pay,net_pay,on_hold",
  };

  if (runIds && runIds.length > 0) {
    params["filter[payroll_run_id][_in]"] = runIds.join(",");
  }

  return apiFetch("/items/payroll_run_employee", params);
}

const CONFIG_KEY = "thirteenth_month_basic_config";
const MAX_SETTING_LEN = 220;

async function upsertGeneralSettingRow(key: string, value: string): Promise<void> {
  const rows = await apiFetch("/items/general_setting", {
    "filter[setting_key][_eq]": key,
    limit: "1",
  });

  let res: Response;
  if (Array.isArray(rows) && rows.length > 0 && rows[0].id) {
    const existingId = rows[0].id;
    const url = `${BASE_API}?path=${encodeURIComponent(`/items/general_setting/${existingId}`)}`;
    res = await fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ setting_value: value }),
    });
  } else {
    const url = `${BASE_API}?path=${encodeURIComponent("/items/general_setting")}`;
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        setting_key: key,
        setting_value: value,
      }),
    });
  }

  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    throw new Error(errJson?.errors?.[0]?.message || `HTTP ${res.status}`);
  }
}

/**
 * Saves an arbitrary JSON payload into `general_setting` while respecting
 * VARCHAR(255) limits on `setting_value` via automatic chunking.
 */
async function saveJsonSettingChunked(baseKey: string, data: unknown): Promise<boolean> {
  try {
    const serialized = JSON.stringify(data);

    if (serialized.length <= MAX_SETTING_LEN) {
      await upsertGeneralSettingRow(baseKey, serialized);
      return true;
    }

    // Split into safe chunks <= MAX_SETTING_LEN
    const chunks: string[] = [];
    for (let i = 0; i < serialized.length; i += MAX_SETTING_LEN) {
      chunks.push(serialized.slice(i, i + MAX_SETTING_LEN));
    }

    await upsertGeneralSettingRow(baseKey, JSON.stringify({ __chunks: chunks.length }));
    for (let i = 0; i < chunks.length; i++) {
      await upsertGeneralSettingRow(`${baseKey}_c${i}`, chunks[i]);
    }
    return true;
  } catch (err) {
    console.error(`Failed to save ${baseKey} to database:`, err);
    return false;
  }
}

async function fetchJsonSettingChunked(baseKey: string): Promise<Record<string, unknown> | null> {
  try {
    const rows = await apiFetch("/items/general_setting", {
      "filter[setting_key][_eq]": baseKey,
      limit: "1",
    });
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const rawVal = rows[0].setting_value;
    const parsed =
      typeof rawVal === "string"
        ? JSON.parse(rawVal)
        : rawVal && typeof rawVal === "object"
        ? rawVal
        : null;

    if (!parsed || typeof parsed !== "object") return null;

    const chunkCount = Number((parsed as Record<string, unknown>).__chunks || 0);
    if (chunkCount > 0) {
      const chunkKeys = Array.from({ length: chunkCount }, (_, i) => `${baseKey}_c${i}`);
      const chunkRows = await apiFetch("/items/general_setting", {
        "filter[setting_key][_in]": chunkKeys.join(","),
        limit: String(chunkCount + 5),
      });
      const chunkMap = new Map<string, string>();
      if (Array.isArray(chunkRows)) {
        for (const r of chunkRows) {
          chunkMap.set(String(r.setting_key), String(r.setting_value ?? ""));
        }
      }
      const joined = chunkKeys.map((k) => chunkMap.get(k) || "").join("");
      return joined ? (JSON.parse(joined) as Record<string, unknown>) : null;
    }

    return parsed as Record<string, unknown>;
  } catch (err) {
    console.warn(`Failed to fetch ${baseKey} from server:`, err);
    return null;
  }
}

export async function fetchBasic13thConfig(): Promise<Record<string, unknown> | null> {
  const data = await fetchJsonSettingChunked(CONFIG_KEY);
  if (!data) return null;

  // Support both compact format and legacy full format
  if ("s" in data && "e" in data) {
    return {
      title: data.t,
      year: data.y,
      start_date: data.s,
      end_date: data.e,
      divisor: data.d,
      deduct_late_undertime: Boolean(data.lu),
      include_paid_leave: Boolean(data.pl),
      forecasted_months: Array.isArray(data.fm) ? data.fm : [],
      department_filter: data.df || "ALL",
      notes: data.n || "",
    };
  }
  return data;
}

export async function saveBasic13thConfig(header: Record<string, unknown>): Promise<boolean> {
  // Compact payload keeps standard configs well under VARCHAR(255), with chunking fallback if notes/months are long
  const compact = {
    t: String(header.title || "").slice(0, 80),
    y: Number(header.year) || new Date().getFullYear(),
    s: String(header.start_date || ""),
    e: String(header.end_date || ""),
    d: Number(header.divisor) || 12,
    lu: header.deduct_late_undertime !== false ? 1 : 0,
    pl: header.include_paid_leave ? 1 : 0,
    fm: Array.isArray(header.forecasted_months) ? header.forecasted_months : [],
    df: String(header.department_filter || "ALL"),
    ...(header.notes ? { n: String(header.notes).slice(0, 120) } : {}),
  };
  return saveJsonSettingChunked(CONFIG_KEY, compact);
}

export async function fetchBasic13thAdjustments(year: number): Promise<Record<string, unknown> | null> {
  return fetchJsonSettingChunked(`thirteenth_month_basic_adjustments_${year}`);
}

export async function saveBasic13thAdjustments(
  year: number,
  adjustments: Record<string, unknown>
): Promise<boolean> {
  return saveJsonSettingChunked(`thirteenth_month_basic_adjustments_${year}`, adjustments);
}
