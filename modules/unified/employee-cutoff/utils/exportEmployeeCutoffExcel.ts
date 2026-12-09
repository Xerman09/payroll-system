// modules/unified/employee-cutoff/utils/exportEmployeeCutoffExcel.ts
import ExcelJS from "exceljs";
import { format } from "date-fns";
import type { UnifiedEmployeeCutoffGroup } from "../types";

const CURRENCY_FMT = '"₱"#,##0.00';

function formatHireDate(dStr?: string | null): string {
  if (!dStr) return "—";
  try {
    const parts = dStr.slice(0, 10).split("-").map(Number);
    if (parts.length === 3) {
      const dt = new Date(parts[0], parts[1] - 1, parts[2]);
      if (!isNaN(dt.getTime())) return format(dt, "MMM dd, yyyy");
    }
    return dStr;
  } catch {
    return dStr;
  }
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFE2E8F0" } },
  left: { style: "thin", color: { argb: "FFE2E8F0" } },
  bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
  right: { style: "thin", color: { argb: "FFE2E8F0" } },
};

async function downloadWorkbook(wb: ExcelJS.Workbook, filename: string): Promise<void> {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Exports a spacious, executive-styled Detailed Per-Cutoff Excel (.xlsx) report:
 *
 *   Report Title Banner
 *   (spacer)
 *   [Employee Banner: Name | Dept | Company | Hired | Cutoffs]
 *   [Sub-header: Cutoff Period | Basic Pay | Leave Pay | Deduction (Late & Undertime) | Total]
 *   Cutoff 1 | ...
 *   Cutoff 2 | ...
 *   [Employee Total Row]
 *   (2 blank breathing rows)
 *   ...
 *   [GRAND TOTAL Banner]
 */
export async function exportDetailedEmployeeCutoffExcel(
  employees: UnifiedEmployeeCutoffGroup[],
  filename: string
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Unified Payroll System";
  wb.created = new Date();

  const ws = wb.addWorksheet("Detailed Per Cutoff", {
    views: [{ showGridLines: true }],
  });

  ws.columns = [
    { key: "col1", width: 38 },
    { key: "col2", width: 22 },
    { key: "col3", width: 22 },
    { key: "col4", width: 30 },
    { key: "col5", width: 22 },
  ];

  // Report Title Banner
  ws.mergeCells("A1:E1");
  const titleCell = ws.getCell("A1");
  titleCell.value = "UNIFIED EMPLOYEE CUTOFF BREAKDOWN (DETAILED)";
  titleCell.font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 32;

  ws.mergeCells("A2:E2");
  const subCell = ws.getCell("A2");
  subCell.value = `Generated on ${format(new Date(), "MMM dd, yyyy • hh:mm a")}  |  Total Employees: ${employees.length}  |  Includes Paid Leave & Manual Leave Additions`;
  subCell.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF475569" } };
  subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  subCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(2).height = 22;

  ws.addRow([]).height = 12;

  for (const emp of employees) {
    // 1. Employee Header Banner
    const transferNote =
      emp.transferred_from && emp.transferred_from.length > 0
        ? ` (incl. ${emp.transferred_from.join(", ")})`
        : "";
    const empRow = ws.addRow([
      emp.employee_name,
      `Dept: ${emp.department_name}`,
      `Company: ${emp.company_name}${transferNote}`,
      `Hired: ${formatHireDate(emp.hire_date)}`,
      `${emp.cutoffs.length} Cutoff${emp.cutoffs.length === 1 ? "" : "s"}`,
    ]);
    empRow.height = 26;
    empRow.eachCell((cell, colNumber) => {
      cell.font = {
        name: "Calibri",
        size: colNumber === 1 ? 12 : 10,
        bold: true,
        color: { argb: "FF1E1B4B" },
      };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE0E7FF" } };
      cell.alignment = {
        vertical: "middle",
        horizontal: colNumber === 5 ? "right" : "left",
        indent: colNumber === 1 ? 1 : 0,
      };
      cell.border = {
        top: { style: "medium", color: { argb: "FF6366F1" } },
        bottom: { style: "thin", color: { argb: "FFA5B4FC" } },
        left: colNumber === 1 ? { style: "thin", color: { argb: "FFA5B4FC" } } : undefined,
        right: colNumber === 5 ? { style: "thin", color: { argb: "FFA5B4FC" } } : undefined,
      };
    });

    // 2. Column Headers
    const hdrRow = ws.addRow([
      "Cutoff Period",
      "Basic Pay",
      "Leave Pay",
      "Deduction (Late & Undertime)",
      "Total",
    ]);
    hdrRow.height = 22;
    hdrRow.eachCell((cell, colNumber) => {
      cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF334155" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      cell.alignment = {
        vertical: "middle",
        horizontal: colNumber === 1 ? "left" : "right",
        indent: colNumber === 1 ? 1 : 0,
      };
      cell.border = {
        top: { style: "thin", color: { argb: "FFCBD5E1" } },
        bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
    });

    // 3. Cutoff Data Rows
    emp.cutoffs.forEach((c, idx) => {
      const label = c.source_company_name
        ? `${c.cutoff_label} [from ${c.source_company_name}]`
        : c.cutoff_label;
      const r = ws.addRow([
        label,
        Math.round(c.basic_pay * 100) / 100,
        Math.round(c.leave_pay * 100) / 100,
        Math.round(c.deduction_late_ut * 100) / 100,
        Math.round(c.total * 100) / 100,
      ]);
      r.height = 21;
      const isAlt = idx % 2 === 1;
      r.eachCell((cell, colNumber) => {
        cell.font = {
          name: "Calibri",
          size: 10,
          bold: colNumber === 5,
          color: {
            argb:
              colNumber === 3 && c.leave_pay > 0
                ? "FF0284C7"
                : colNumber === 4 && c.deduction_late_ut > 0
                ? "FFDC2626"
                : colNumber === 5
                ? "FF047857"
                : "FF0F172A",
          },
        };
        if (isAlt) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFAFBFD" } };
        }
        cell.alignment = {
          vertical: "middle",
          horizontal: colNumber === 1 ? "left" : "right",
          indent: colNumber === 1 ? 1 : 0,
        };
        if (colNumber >= 2) {
          cell.numFmt = CURRENCY_FMT;
        }
        cell.border = THIN_BORDER;
      });
    });

    // 4. Employee Subtotal Row
    const subRow = ws.addRow([
      `Employee Total (${emp.employee_name})`,
      Math.round(emp.total_basic_pay * 100) / 100,
      Math.round(emp.total_leave_pay * 100) / 100,
      Math.round(emp.total_deduction * 100) / 100,
      Math.round(emp.grand_total * 100) / 100,
    ]);
    subRow.height = 24;
    subRow.eachCell((cell, colNumber) => {
      cell.font = {
        name: "Calibri",
        size: 10.5,
        bold: true,
        color: {
          argb:
            colNumber === 3 && emp.total_leave_pay > 0
              ? "FF0369A1"
              : colNumber === 4 && emp.total_deduction > 0
              ? "FFB91C1C"
              : colNumber === 5
              ? "FF065F46"
              : "FF0F172A",
        },
      };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFECFDF5" } };
      cell.alignment = {
        vertical: "middle",
        horizontal: colNumber === 1 ? "left" : "right",
        indent: colNumber === 1 ? 1 : 0,
      };
      if (colNumber >= 2) {
        cell.numFmt = CURRENCY_FMT;
      }
      cell.border = {
        top: { style: "thin", color: { argb: "FF6EE7B7" } },
        bottom: { style: "medium", color: { argb: "FF10B981" } },
        left: { style: "thin", color: { argb: "FFA7F3D0" } },
        right: { style: "thin", color: { argb: "FFA7F3D0" } },
      };
    });

    ws.addRow([]).height = 10;
    ws.addRow([]).height = 8;
  }

  // Grand Total Banner
  const grandBasic = Math.round(employees.reduce((s, e) => s + e.total_basic_pay, 0) * 100) / 100;
  const grandLeave = Math.round(employees.reduce((s, e) => s + e.total_leave_pay, 0) * 100) / 100;
  const grandDed = Math.round(employees.reduce((s, e) => s + e.total_deduction, 0) * 100) / 100;
  const grandTotal = Math.round(employees.reduce((s, e) => s + e.grand_total, 0) * 100) / 100;

  const grandRow = ws.addRow([
    `GRAND TOTAL (${employees.length} Employees)`,
    grandBasic,
    grandLeave,
    grandDed,
    grandTotal,
  ]);
  grandRow.height = 28;
  grandRow.eachCell((cell, colNumber) => {
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    cell.alignment = {
      vertical: "middle",
      horizontal: colNumber === 1 ? "left" : "right",
      indent: colNumber === 1 ? 1 : 0,
    };
    if (colNumber >= 2) {
      cell.numFmt = CURRENCY_FMT;
    }
  });

  await downloadWorkbook(wb, filename);
}

/**
 * Exports a clean, spacious one-row-per-employee Summary Excel (.xlsx).
 */
export async function exportSummaryEmployeeCutoffExcel(
  employees: UnifiedEmployeeCutoffGroup[],
  filename: string
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Unified Payroll System";
  wb.created = new Date();

  const ws = wb.addWorksheet("Employee Cutoff Summary", {
    views: [{ state: "frozen", ySplit: 4, showGridLines: true }],
  });

  ws.columns = [
    { key: "name", width: 32 },
    { key: "dept", width: 26 },
    { key: "company", width: 28 },
    { key: "hire_date", width: 16 },
    { key: "cutoffs", width: 12 },
    { key: "basic", width: 20 },
    { key: "leave", width: 20 },
    { key: "ded", width: 28 },
    { key: "total", width: 22 },
  ];

  // Title Banner
  ws.mergeCells("A1:I1");
  const titleCell = ws.getCell("A1");
  titleCell.value = "UNIFIED EMPLOYEE CUTOFF SUMMARY";
  titleCell.font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 32;

  ws.mergeCells("A2:I2");
  const subCell = ws.getCell("A2");
  subCell.value = `Generated on ${format(new Date(), "MMM dd, yyyy • hh:mm a")}  |  Total Employees: ${employees.length}  |  Includes Paid Leave & Manual Leave Additions`;
  subCell.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF475569" } };
  subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  subCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(2).height = 22;

  ws.addRow([]).height = 10;

  // Table Headers (Row 4 — frozen)
  const hdrRow = ws.addRow([
    "Name",
    "Department",
    "Company",
    "Date of Hire",
    "Cutoffs",
    "Total Basic Pay",
    "Leave Pay",
    "Deduction (Late & Undertime)",
    "Total",
  ]);
  hdrRow.height = 26;
  hdrRow.eachCell((cell, colNumber) => {
    cell.font = { name: "Calibri", size: 10.5, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF334155" } };
    cell.alignment = {
      vertical: "middle",
      horizontal: colNumber <= 3 ? "left" : colNumber <= 5 ? "center" : "right",
      indent: colNumber === 1 ? 1 : 0,
    };
    cell.border = THIN_BORDER;
  });

  // Data Rows
  employees.forEach((emp, idx) => {
    const r = ws.addRow([
      emp.employee_name,
      emp.department_name,
      emp.company_name,
      formatHireDate(emp.hire_date),
      emp.cutoffs.length,
      Math.round(emp.total_basic_pay * 100) / 100,
      Math.round(emp.total_leave_pay * 100) / 100,
      Math.round(emp.total_deduction * 100) / 100,
      Math.round(emp.grand_total * 100) / 100,
    ]);
    r.height = 22;
    const isAlt = idx % 2 === 1;
    r.eachCell((cell, colNumber) => {
      cell.font = {
        name: "Calibri",
        size: 10,
        bold: colNumber === 1 || colNumber === 9,
        color: {
          argb:
            colNumber === 7 && emp.total_leave_pay > 0
              ? "FF0284C7"
              : colNumber === 8 && emp.total_deduction > 0
              ? "FFDC2626"
              : colNumber === 9
              ? "FF047857"
              : "FF0F172A",
        },
      };
      if (isAlt) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      }
      cell.alignment = {
        vertical: "middle",
        horizontal: colNumber <= 3 ? "left" : colNumber <= 5 ? "center" : "right",
        indent: colNumber === 1 ? 1 : 0,
      };
      if (colNumber >= 6) {
        cell.numFmt = CURRENCY_FMT;
      }
      cell.border = THIN_BORDER;
    });
  });

  // Grand Total Row
  const grandBasic = Math.round(employees.reduce((s, e) => s + e.total_basic_pay, 0) * 100) / 100;
  const grandLeave = Math.round(employees.reduce((s, e) => s + e.total_leave_pay, 0) * 100) / 100;
  const grandDed = Math.round(employees.reduce((s, e) => s + e.total_deduction, 0) * 100) / 100;
  const grandTotal = Math.round(employees.reduce((s, e) => s + e.grand_total, 0) * 100) / 100;
  const totalCutoffs = employees.reduce((s, e) => s + e.cutoffs.length, 0);

  const totalRow = ws.addRow([
    `GRAND TOTAL (${employees.length} Employees)`,
    "",
    "",
    "",
    totalCutoffs,
    grandBasic,
    grandLeave,
    grandDed,
    grandTotal,
  ]);
  totalRow.height = 28;
  totalRow.eachCell((cell, colNumber) => {
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    cell.alignment = {
      vertical: "middle",
      horizontal: colNumber <= 3 ? "left" : colNumber <= 5 ? "center" : "right",
      indent: colNumber === 1 ? 1 : 0,
    };
    if (colNumber >= 6) {
      cell.numFmt = CURRENCY_FMT;
    }
  });

  await downloadWorkbook(wb, filename);
}
