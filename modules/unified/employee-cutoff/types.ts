// modules/unified/employee-cutoff/types.ts

export interface UnifiedCutoffLineItem {
  cutoff_key: string;        // e.g. "2026-01-01_2026-01-15"
  cutoff_label: string;      // e.g. "Jan 01 - Jan 15, 2026"
  cutoff_start: string;      // YYYY-MM-DD
  cutoff_end: string;        // YYYY-MM-DD
  run_ref: string;
  source_company_name?: string; // Set when cutoff was consolidated from a previous company
  basic_pay: number;
  leave_amount: number;      // System paid leave (payroll_run_employee.leave_amount)
  manual_leave_pay: number;  // Leave-related manual additions from breakdown_json
  leave_pay: number;         // leave_amount + manual_leave_pay
  late_deduction: number;
  undertime_deduction: number;
  deduction_late_ut: number; // late_deduction + undertime_deduction
  total: number;             // max(0, basic_pay + leave_pay - deduction_late_ut)
}

export interface UnifiedEmployeeCutoffGroup {
  row_key: string;           // `${company_id}-${user_id}`
  user_id: number;
  employee_name: string;
  department_name: string;
  company_id: string;
  company_name: string;
  company_color: string;
  hire_date: string | null;
  is_inactive: boolean;
  transferred_from?: string[]; // Previous company names whose inactive records were consolidated here
  cutoffs: UnifiedCutoffLineItem[];
  total_basic_pay: number;
  total_leave_pay: number;
  total_late_deduction: number;
  total_undertime_deduction: number;
  total_deduction: number;
  grand_total: number;
}

export interface AvailableCutoffPeriod {
  cutoff_key: string;
  cutoff_start: string;
  cutoff_end: string;
  cutoff_label: string;
}

export interface UnifiedCompanyStatus {
  company_id: string;
  company_name: string;
  company_color: string;
  online: boolean;
  error?: string;
  employee_count: number;
}

export interface UnifiedEmployeeCutoffOverall {
  total_employees: number;
  total_cutoff_rows: number;
  total_basic_pay: number;
  total_leave_pay: number;
  total_deduction: number;
  grand_total: number;
}

export interface UnifiedEmployeeCutoffResponse {
  success: boolean;
  error?: string;
  companies: UnifiedCompanyStatus[];
  available_cutoffs: AvailableCutoffPeriod[];
  employees: UnifiedEmployeeCutoffGroup[];
  overall: UnifiedEmployeeCutoffOverall;
  generated_at: string;
}
