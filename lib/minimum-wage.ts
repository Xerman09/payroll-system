export interface MinimumWageEntry {
  id: string;
  daily_rate: number;
  effective_date: string; // YYYY-MM-DD
  region: string;
  remarks: string;
  created_at: string;
}

export const MINIMUM_WAGE_ENTRY_PREFIX = "payroll_minimum_wage_entry_";

export function sortMinimumWageEntriesDesc(list: MinimumWageEntry[]): MinimumWageEntry[] {
  return [...list].sort((a, b) => {
    const cmp = b.effective_date.localeCompare(a.effective_date);
    if (cmp !== 0) return cmp;
    return b.created_at.localeCompare(a.created_at);
  });
}

export function resolveActiveMinimumWage(
  list: MinimumWageEntry[],
  todayYmd: string
): MinimumWageEntry | null {
  const sorted = sortMinimumWageEntriesDesc(list);
  const effective = sorted.find((e) => e.effective_date && e.effective_date <= todayYmd);
  return effective ?? sorted[0] ?? null;
}

export function getEntrySettingKey(id: string): string {
  const safeId = String(id || "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 40);
  return `${MINIMUM_WAGE_ENTRY_PREFIX}${safeId || Date.now()}`;
}

/**
 * Serializes a single MinimumWageEntry to compact JSON guaranteed to fit
 * comfortably within a VARCHAR(255) `general_setting.setting_value` column.
 */
export function serializeMinimumWageEntry(entry: MinimumWageEntry): string {
  const compact = {
    id: String(entry.id || "").slice(0, 32),
    daily_rate: Math.round((Number(entry.daily_rate) + Number.EPSILON) * 100) / 100,
    effective_date: String(entry.effective_date || "").slice(0, 10),
    region: String(entry.region || "").trim().slice(0, 45),
    remarks: String(entry.remarks || "").trim().slice(0, 65),
  };
  let json = JSON.stringify(compact);
  if (json.length > 250) {
    compact.remarks = compact.remarks.slice(0, 30);
    compact.region = compact.region.slice(0, 30);
    json = JSON.stringify(compact);
  }
  return json;
}

function normalizeEntry(x: Record<string, unknown>, fallbackId: string): MinimumWageEntry | null {
  const rate = Number(x.daily_rate);
  if (!Number.isFinite(rate) || rate <= 0) return null;
  const effectiveDate = String(x.effective_date || "").trim();
  return {
    id: String(x.id || fallbackId),
    daily_rate: Math.round((rate + Number.EPSILON) * 100) / 100,
    effective_date: effectiveDate,
    region: String(x.region || ""),
    remarks: String(x.remarks || ""),
    created_at: String(x.created_at || effectiveDate || ""),
  };
}

/**
 * Parses `general_setting` rows into a sorted list of MinimumWageEntry records.
 * Reads per-entry rows (`payroll_minimum_wage_entry_*`) first so any number of
 * entries can be stored without hitting VARCHAR(255) limits. Falls back to legacy
 * `payroll_minimum_wage_history` or scalar `payroll_minimum_wage_daily` if no
 * per-entry rows exist yet.
 */
export function parseMinimumWageRows(
  rows: Array<{ setting_key?: string; setting_value?: string }>,
  todayYmd: string
): MinimumWageEntry[] {
  const map = new Map<string, string>();
  const perEntryRows: Array<{ key: string; value: string }> = [];

  for (const r of rows) {
    const key = String(r.setting_key ?? "").trim();
    const val = String(r.setting_value ?? "").trim();
    if (!key) continue;
    map.set(key, val);
    if (key.startsWith(MINIMUM_WAGE_ENTRY_PREFIX)) {
      perEntryRows.push({ key, value: val });
    }
  }

  const entries: MinimumWageEntry[] = [];

  // 1. Prefer per-entry rows when present (non-empty)
  for (const row of perEntryRows) {
    if (!row.value) continue;
    try {
      const parsed = JSON.parse(row.value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const entry = normalizeEntry(
          parsed as Record<string, unknown>,
          row.key.slice(MINIMUM_WAGE_ENTRY_PREFIX.length)
        );
        if (entry) entries.push(entry);
      }
    } catch {
      // Ignore malformed row
    }
  }

  // 2. Fallback to legacy JSON array if no per-entry rows exist
  if (entries.length === 0) {
    const rawHistory = map.get("payroll_minimum_wage_history");
    if (rawHistory) {
      try {
        const arr = JSON.parse(rawHistory);
        if (Array.isArray(arr)) {
          for (const item of arr) {
            if (item && typeof item === "object") {
              const entry = normalizeEntry(
                item as Record<string, unknown>,
                `mw-${entries.length + 1}`
              );
              if (entry) entries.push(entry);
            }
          }
        }
      } catch {
        // Legacy history may have been truncated by VARCHAR(255)
      }
    }
  }

  // 3. Final fallback: hydrate from scalar daily rate if still empty
  if (entries.length === 0) {
    const scalarRate = parseFloat(map.get("payroll_minimum_wage_daily") || "0");
    const scalarDate = map.get("payroll_minimum_wage_effective_date") || "";
    const scalarRegion = map.get("payroll_minimum_wage_region") || "";
    if (Number.isFinite(scalarRate) && scalarRate > 0) {
      entries.push({
        id: `legacy-${scalarDate || todayYmd}`,
        daily_rate: Math.round((scalarRate + Number.EPSILON) * 100) / 100,
        effective_date: scalarDate || todayYmd,
        region: scalarRegion,
        remarks: "",
        created_at: scalarDate || todayYmd,
      });
    }
  }

  return sortMinimumWageEntriesDesc(entries);
}
