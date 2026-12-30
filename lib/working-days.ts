export type WorkweekDays = 5 | 6;

export interface AnnualWorkingDaysBreakdown {
  year: number;
  workweekDays: WorkweekDays;
  isLeapYear: boolean;
  totalCalendarDays: number;
  totalWorkingDays: number;
  totalRestDays: number;
  saturdays: number;
  sundays: number;
  averageWorkingDaysPerMonth: number;
}

export function normalizeWorkweekDays(value: unknown, fallback: WorkweekDays = 6): WorkweekDays {
  const num = Number(value);
  if (num === 5) return 5;
  if (num === 6) return 6;
  return fallback;
}

export function normalizeWorkingDaysYear(value: unknown, fallback?: number): number {
  const defaultYear = fallback ?? new Date().getFullYear();
  const num = Math.trunc(Number(value));
  if (Number.isFinite(num) && num >= 2000 && num <= 2100) {
    return num;
  }
  return defaultYear;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Computes the exact number of working days in a calendar year based on a
 * 5-day (Monday–Friday) or 6-day (Monday–Saturday) workweek schedule.
 */
export function computeAnnualWorkingDays(
  yearInput: unknown,
  workweekInput: unknown
): AnnualWorkingDaysBreakdown {
  const year = normalizeWorkingDaysYear(yearInput);
  const workweekDays = normalizeWorkweekDays(workweekInput, 6);
  const leap = isLeapYear(year);
  const totalCalendarDays = leap ? 366 : 365;

  let saturdays = 0;
  let sundays = 0;
  let totalWorkingDays = 0;

  for (let dayOffset = 0; dayOffset < totalCalendarDays; dayOffset++) {
    const date = new Date(Date.UTC(year, 0, 1 + dayOffset));
    const dow = date.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 5 = Fri, 6 = Sat
    if (dow === 0) {
      sundays++;
    } else if (dow === 6) {
      saturdays++;
      if (workweekDays === 6) {
        totalWorkingDays++;
      }
    } else {
      totalWorkingDays++;
    }
  }

  const totalRestDays = totalCalendarDays - totalWorkingDays;
  const averageWorkingDaysPerMonth = Math.round((totalWorkingDays / 12) * 100) / 100;

  return {
    year,
    workweekDays,
    isLeapYear: leap,
    totalCalendarDays,
    totalWorkingDays,
    totalRestDays,
    saturdays,
    sundays,
    averageWorkingDaysPerMonth,
  };
}

export function getDefaultAnnualWorkingDaysSettings(
  year: number = new Date().getFullYear(),
  workweekDays: WorkweekDays = 6
): ReadonlyArray<{ setting_key: string; setting_value: string }> {
  const breakdown = computeAnnualWorkingDays(year, workweekDays);
  return [
    { setting_key: "payroll_workweek_days", setting_value: String(breakdown.workweekDays) },
    { setting_key: "payroll_working_days_year", setting_value: String(breakdown.year) },
    { setting_key: "payroll_annual_working_days", setting_value: String(breakdown.totalWorkingDays) },
  ];
}
