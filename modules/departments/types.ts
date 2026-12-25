export interface Department {
  department_id?: number;
  department_name: string;
  parent_division?: number | null;
  department_description?: string | null;
  department_head?: string | null;
  department_head_id?: number | null;
  tax_id?: number | null;
  date_added?: string | null;
  is_delete?: number | boolean | null;
}

export interface UserLookup {
  user_id: number;
  user_fname: string;
  user_lname: string;
  user_mname?: string | null;
}

export interface DepartmentSchedule {
  schedule_id?: number;
  department_id: number;
  working_days: number;
  work_start: string;
  work_end: string;
  lunch_start?: string | null;
  lunch_end?: string | null;
  break_start?: string | null;
  break_end?: string | null;
  workdays_note?: string | null;
}
