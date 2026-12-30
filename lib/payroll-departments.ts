export const PAYROLL_EXCLUDED_DEPARTMENTS_KEY = "payroll_excluded_department_ids";

export function parseExcludedDepartmentIds(raw: unknown): Set<number> {
  if (!raw) return new Set<number>();

  if (Array.isArray(raw)) {
    return new Set(
      raw.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0)
    );
  }

  const str = String(raw).trim();
  if (!str) return new Set<number>();

  try {
    const parsed = JSON.parse(str);
    if (Array.isArray(parsed)) {
      return new Set(
        parsed.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0)
      );
    }
  } catch {
    // Fallback for comma-separated values
    return new Set(
      str
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n > 0)
    );
  }

  return new Set<number>();
}

export function serializeExcludedDepartmentIds(ids: Iterable<number>): string {
  const sorted = Array.from(
    new Set(
      Array.from(ids)
        .map((v) => Number(v))
        .filter((n) => Number.isFinite(n) && n > 0)
    )
  ).sort((a, b) => a - b);
  return JSON.stringify(sorted);
}
