/**
 * Directus paths the `?path=` proxy routes may forward to. Only the Payroll tables and file uploads; everything else
 * (Directus users, roles, permissions, settings, flows, server, other tables) is refused.
 */
export const PAYROLL_TABLES = new Set([
  "attendance_approval", "attendance_log", "bank_names", "benefit_cutoff_settings", "benefit_loans", "benefit_logs",
  "coop_savings_membership", "cutoff_settings", "cutoff_settings_history", "department", "department_schedule",
  "dr_payment", "employee_allowance", "employee_loan", "employee_loan_payment", "employment_status", "general_setting",
  "holiday_calendar", "leave_request", "overtime_request", "payroll_logistics_area", "payroll_logistics_location",
  "payroll_logistics_salary_matrix", "payroll_logistics_staff", "payroll_other_additions", "payroll_other_deductions",
  "payroll_run", "payroll_run_employee", "payroll_settings", "retro_pay", "salary_grade", "salary_schedules",
  "undertime_request", "user", "user_bank", "user_wage_access_log", "user_wage_management", "user_wage_proration_log",
  "vehicle_type",
]);

export class ProxyPathError extends Error {
  constructor(path: string) {
    super(`Directus path not allowed through Payroll: "${path}"`);
    this.name = "ProxyPathError";
  }
}

/** True for /items/<payroll table>[/<id>] and /files[/<id>]; the query string is ignored. */
export function isAllowedProxyPath(path: string): boolean {
  let pure: string;
  try {
    pure = decodeURIComponent(path.split("?")[0]);
  } catch {
    return false;
  }
  if (!pure.trim() || pure.includes("\\") || pure.split("/").some((part) => part === "." || part === "..")) return false;
  const parts = pure.replace(/^\/+/, "").replace(/\/+$/, "").split("/").filter(Boolean);
  if (parts[0] === "files") return parts.length <= 2;
  return parts[0] === "items" && PAYROLL_TABLES.has(parts[1] ?? "") && parts.length <= 3;
}
