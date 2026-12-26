export interface AttendanceLog {
  log_id: number;
  user_id: number;
  department_id: number;
  log_date: string;
  time_in: string | null;
  lunch_start: string | null;
  lunch_end: string | null;
  break_start: string | null;
  break_end: string | null;
  time_out: string | null;
  image_time_in: string | null;
  image_time_out: string | null;
  status: 'On Time' | 'Late' | 'Absent' | 'Half Day' | 'Incomplete' | 'Leave' | 'Holiday' | null;
  created_at: string;
  approve_status: 'pending' | 'approved' | 'rejected' | null;
  
  // Relations (populated by Directus)
  user?: {
    user_id: number;
    user_fname: string;
    user_lname: string;
  };
  department?: {
    department_id: number;
    department_name: string;
  };
}

export interface AttendanceApproval {
  approval_id?: number;
  employee_id: number;
  date_schedule: string;
  approved_by: number;
  approved_at?: string;
  work_minutes: number;
  late_minutes: number;
  undertime_minutes: number;
  overtime_minutes: number;
  night_diff_minutes?: number;
  remarks: string | null;
  status: 'approved' | 'rejected';
}

export interface DepartmentSchedule {
  schedule_id: number;
  department_id: number;
  working_days: number;
  work_start: string;
  work_end: string;
  lunch_start: string;
  lunch_end: string;
  break_start: string;
  break_end: string;
  workdays_note: string | null;
}

export interface OvertimeRequest {
  overtime_id: number;
  user_id: number;
  department_id: number | null;
  request_date: string;
  sched_timeout: string | null;
  ot_from: string;
  ot_to: string;
  duration_minutes: number;
  purpose: string | null;
  remarks: string | null;
  status: string;
  filed_at: string;
}

export interface UndertimeRequest {
  undertime_id: number;
  user_id: number;
  department_id: number | null;
  request_date: string;
  sched_timeout: string | null;
  actual_timeout: string | null;
  duration_minutes: number;
  reason: string | null;
  remarks: string | null;
  status: string;
  filed_at: string;
}

export interface LeaveRequest {
  leave_id: number;
  user_id: number;
  department_id: number | null;
  leave_type: string;
  leave_start: string;
  leave_end: string;
  total_days: string | number;
  reason: string | null;
  remarks: string | null;
  status: string;
  is_paid?: number | boolean | null;
  filed_at: string;
}

export interface AttendanceChangeRequestFile {
  id: number;
  attendance_change_request_id: number;
  directus_files_id:
    | {
        id: string;
        filename_download: string;
      }
    | string;
}

export interface AttendanceChangeRequest {
  id: number;
  user_id: number;
  log_date: string;
  reason: string;
  remarks?: string | null;
  status: "pending" | "approved" | "rejected";
  old_time_in?: string | null;
  old_lunch_start?: string | null;
  old_lunch_end?: string | null;
  old_break_start?: string | null;
  old_break_end?: string | null;
  old_time_out?: string | null;
  time_in: string | null;
  lunch_start: string | null;
  lunch_end: string | null;
  break_start: string | null;
  break_end: string | null;
  time_out: string | null;
  date_created: string;
  attendance_change_request_files?: AttendanceChangeRequestFile[];
}

export interface AttendanceChangeRequestWithUser extends AttendanceChangeRequest {
  user_fname: string;
  user_lname: string;
  department_id?: number | null;
  department_name: string | null;
}

export interface DailyApprovalDepartment {
  department_id: number;
  department_name: string;
}

export interface DailyApprovalRow {
  employee_id: number;
  employee_name: string;
  department_id: number | null;
  department_name: string | null;
  is_deleted: boolean;
  is_flexible_schedule: boolean;
  is_missing: boolean;
  approval_id: number | null;
  date_schedule: string;
  work_minutes: number;
  late_minutes: number;
  undertime_minutes: number;
  overtime_minutes: number;
  remarks: string;
  status: "approved" | "rejected";
}

export interface SaveDailyApprovalPayload {
  approval_id: number | null;
  employee_id: number;
  date_schedule: string;
  approved_by: number;
  work_minutes: number;
  late_minutes: number;
  undertime_minutes: number;
  overtime_minutes: number;
  remarks: string | null;
  status: "approved" | "rejected";
}
