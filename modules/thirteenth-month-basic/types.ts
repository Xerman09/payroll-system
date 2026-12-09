// modules/thirteenth-month-basic/types.ts

export type BasicThirteenthMonthStatus = "DRAFT" | "CALCULATED" | "POSTED";

export interface BasicCutoffItem {
  cutoff_id: number | string;
  cutoff_label: string;
  cutoff_start: string;
  cutoff_end: string;
  run_ref: string;
  raw_basic_pay: number;
  late_deduction: number;
  undertime_deduction: number;
  leave_amount: number;
  net_basic_earned: number;
}

export interface BasicMonthItem {
  month_key: string;           // e.g. "2026-01"
  month_name: string;          // e.g. "January 2026"
  month_short: string;         // e.g. "Jan"
  actual_basic_earned: number; // Raw historical basic salary earned from posted cutoffs
  baseline_basic: number;      // Forecasted monthly_salary if forecasted, else actual_basic_earned
  basic_earned: number;        // Effective basic salary earned (editable)
  cutoffs_count: number;       // Number of posted cutoffs in that month
  month_13th_share: number;    // basic_earned / divisor
  is_forecasted?: boolean;     // True if month is fixed/forecasted using monthly basic rate
  is_modified?: boolean;       // True if manually overridden
}

export interface BasicManualAdjustment {
  adjustment_amount?: number;                 // Manual +/- adjustment to total basic salary earned
  advance_deduction?: number;                 // Earlier 13th month advances to deduct
  on_hold?: boolean;
  remarks?: string;
  monthly_basic?: Record<string, number>;     // key: "YYYY-MM", value: custom basic earned
}

export interface BasicThirteenthMonthHeader {
  id: string;
  batch_number: string;
  title: string;
  year: number;
  start_date: string; // YYYY-MM-DD
  end_date: string;   // YYYY-MM-DD
  divisor: number;    // Statutory DOLE PD 851 divisor = 12
  deduct_late_undertime: boolean;
  include_paid_leave: boolean;
  forecasted_months?: string[]; // Month keys ("YYYY-MM") fixed to monthly basic salary, e.g. ["2026-12"]
  status: BasicThirteenthMonthStatus;
  department_filter: string | "ALL";
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface BasicThirteenthMonthLine {
  id: string;
  user_id: number;
  employee_name: string;
  department_id: number | null;
  department_name: string;
  position: string;
  hire_date: string | null;
  monthly_salary: number;
  actual_basic_earned: number;      // Sum of monthly basic earned (including monthly overrides)
  db_actual_basic_earned: number;   // Pure sum from DB posted runs before any overrides
  adjustment_amount: number;        // +/- adjustment to basic salary earned
  total_basic_earned: number;       // actual_basic_earned + adjustment_amount
  divisor: number;                  // Usually 12
  computed_13th_month: number;      // total_basic_earned / divisor
  advance_deduction: number;
  taxable_amount: number;           // Excess over ₱90,000 TRAIN Law ceiling
  tax_withheld: number;
  net_13th_month: number;
  payment_method: "BANK" | "CASH";
  is_inactive: boolean;
  on_hold: boolean;
  remarks?: string;
  cutoffs_count: number;
  cutoff_breakdown: BasicCutoffItem[];
  monthly_breakdown: BasicMonthItem[];
}

export interface BasicThirteenthMonthSummary {
  total_employees: number;
  active_employees: number;
  on_hold_employees: number;
  total_basic_earned: number;
  total_gross_13th_month: number;
  total_advances: number;
  total_tax_withheld: number;
  total_net_payout: number;
  average_payout: number;
}
