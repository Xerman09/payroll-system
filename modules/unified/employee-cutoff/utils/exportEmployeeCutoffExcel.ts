// modules/unified/employee-cutoff/utils/exportEmployeeCutoffExcel.ts
import * as XLSX from "xlsx";
import type { UnifiedEmployeeCutoffGroup } from "../types";

/**
 * Exports the exact stacked per-employee cutoff format to Excel (.xlsx):
 *
 *   Name | Department | Company
 *   Cutoff 1 | Basic Pay | Deduction (Late & Undertime) | Total
 *   Cutoff 2 | Basic Pay | Deduction (Late & Undertime) | Total
 *   Subtotal | Total Basic Pay | Total Deduction | Employee Total
 *   (blank row)
 *   Next Employee Name | Department | Company
 *   ...
 */
export function exportDetailedEmployeeCutoffExcel(
  employees: UnifiedEmployeeCutoffGroup[],
  filename: string
): void {
  const matrix: (string | number)[][] = [];

  for (const emp of employees) {
    // Employee Header Row: Name | Department | Company
    matrix.push([emp.employee_name, emp.department_name, emp.company_name, ""]);

    // Column Header Row for this employee's cutoffs
    matrix.push(["Cutoff", "Basic Pay", "Deduction (Late & Undertime)", "Total"]);

    // Cutoff Rows
    for (const c of emp.cutoffs) {
      matrix.push([
        c.cutoff_label,
        Math.round(c.basic_pay * 100) / 100,
        Math.round(c.deduction_late_ut * 100) / 100,
        Math.round(c.total * 100) / 100,
      ]);
    }

    // Employee Subtotal Row
    matrix.push([
      "Employee Total",
      Math.round(emp.total_basic_pay * 100) / 100,
      Math.round(emp.total_deduction * 100) / 100,
      Math.round(emp.grand_total * 100) / 100,
    ]);

    // Blank separator row before next employee
    matrix.push([]);
  }

  // Grand Total footer
  const grandBasic = Math.round(employees.reduce((s, e) => s + e.total_basic_pay, 0) * 100) / 100;
  const grandDed = Math.round(employees.reduce((s, e) => s + e.total_deduction, 0) * 100) / 100;
  const grandTotal = Math.round(employees.reduce((s, e) => s + e.grand_total, 0) * 100) / 100;
  matrix.push(["GRAND TOTAL", grandBasic, grandDed, grandTotal]);

  const ws = XLSX.utils.aoa_to_sheet(matrix);

  // Format numeric cells
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 1; c <= 3; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (cell && typeof cell.v === "number") {
        cell.z = "#,##0.00";
      }
    }
  }

  ws["!cols"] = [
    { wch: 34 },
    { wch: 24 },
    { wch: 28 },
    { wch: 18 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Detailed Per Cutoff");
  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

/**
 * Exports the condensed one-row-per-employee summary to Excel (.xlsx).
 */
export function exportSummaryEmployeeCutoffExcel(
  employees: UnifiedEmployeeCutoffGroup[],
  filename: string
): void {
  const headers = [
    "Name",
    "Department",
    "Company",
    "Cutoffs",
    "Total Basic Pay",
    "Total Deduction (Late & Undertime)",
    "Total",
  ];

  const matrix: (string | number)[][] = [headers];

  for (const emp of employees) {
    matrix.push([
      emp.employee_name,
      emp.department_name,
      emp.company_name,
      emp.cutoffs.length,
      Math.round(emp.total_basic_pay * 100) / 100,
      Math.round(emp.total_deduction * 100) / 100,
      Math.round(emp.grand_total * 100) / 100,
    ]);
  }

  const grandBasic = Math.round(employees.reduce((s, e) => s + e.total_basic_pay, 0) * 100) / 100;
  const grandDed = Math.round(employees.reduce((s, e) => s + e.total_deduction, 0) * 100) / 100;
  const grandTotal = Math.round(employees.reduce((s, e) => s + e.grand_total, 0) * 100) / 100;
  matrix.push(["TOTAL", "", "", "", grandBasic, grandDed, grandTotal]);

  const ws = XLSX.utils.aoa_to_sheet(matrix);
  for (let r = 1; r < matrix.length; r++) {
    for (let c = 4; c <= 6; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (cell && typeof cell.v === "number") {
        cell.z = "#,##0.00";
      }
    }
  }

  ws["!cols"] = [
    { wch: 30 },
    { wch: 24 },
    { wch: 26 },
    { wch: 10 },
    { wch: 18 },
    { wch: 30 },
    { wch: 18 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Employee Cutoff Summary");
  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}
