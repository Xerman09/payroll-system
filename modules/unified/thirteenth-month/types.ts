// modules/unified/thirteenth-month/types.ts

export type Unified13thMode = "BASIC" | "DAYS";

export interface Unified13thMonthBreakdown {
  month_key: string;       // YYYY-MM
  month_short: string;     // Jan, Feb, ...
  month_name: string;      // January 2026
  actual_amount: number;   // Actual posted basic pay (or actual days worked in DAYS mode)
  credited_amount: number; // Effective basic pay (or days worked in DAYS mode)
  share_13th: number;      // Pro-rated 13th month share for this month
  is_forecasted: boolean;
  cutoffs_count: number;
}

export interface Unified13thCutoffBreakdown {
  cutoff_key: string;    // e.g. "2026-01-01_2026-01-15"
  cutoff_start: string;
  cutoff_end: string;
  amount: number;        // Net basic earned (BASIC mode) or share amount (DAYS mode)
}

export interface Unified13thEmployeeRow {
  row_key: string;         // `${company_id}-${user_id}`
  company_id: string;
  company_name: string;
  company_color: string;
  user_id: number;
  employee_name: string;
  department_name: string;
  position: string;
  hire_date: string | null;
  monthly_salary: number;
  total_basic_earned: number;
  total_days_worked: number;
  cutoffs_count: number;
  computed_13th_month: number;
  taxable_amount: number;
  tax_withheld: number;
  net_13th_month: number;
  payment_method: "BANK" | "CASH";
  is_inactive: boolean;
  transferred_from?: string[];
  cutoff_breakdown: Unified13thCutoffBreakdown[];
  monthly_breakdown: Unified13thMonthBreakdown[];
}

export interface Company13thSummary {
  company_id: string;
  company_name: string;
  company_color: string;
  online: boolean;
  error?: string;
  active_employees: number;
  inactive_employees: number;
  displayed_employees: number;
  total_basic_earned: number;
  total_gross_13th: number;
  total_tax_withheld: number;
  total_net_13th: number;
  average_payout: number;
  bank_payout: number;
  cash_payout: number;
}

export interface Overall13thSummary {
  year: number;
  start_date: string;
  end_date: string;
  mode: Unified13thMode;
  divisor: number;
  deduct_late_ut: boolean;
  include_leave: boolean;
  forecasted_months: string[];
  include_inactive: boolean;
  total_companies: number;
  online_companies: number;
  offline_companies: number;
  total_active_employees: number;
  total_inactive_employees: number;
  total_displayed_employees: number;
  total_basic_earned: number;
  total_gross_13th: number;
  total_tax_withheld: number;
  total_net_13th: number;
  average_payout: number;
  total_bank_payout: number;
  total_cash_payout: number;
}

export interface Unified13thApiResponse {
  success: boolean;
  error?: string;
  overall: Overall13thSummary;
  companies: Company13thSummary[];
  employees: Unified13thEmployeeRow[];
  generated_at: string;
}
