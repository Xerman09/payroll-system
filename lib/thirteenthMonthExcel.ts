// lib/thirteenthMonthExcel.ts
import ExcelJS from "exceljs";
import { format } from "date-fns";

export interface ExcelCutoffCell {
  key: string;         // Canonical sort key, e.g. "2026-01-01_2026-01-15"
  label: string;       // Display column header, e.g. "Jan 01 - Jan 15, 2026"
  value: number;       // Numeric amount (basic pay or days)
}

export interface Excel13thRow {
  name: string;
  company?: string;    // Included for unified multi-company export
  hireDate?: string | null;
  cutoffs: ExcelCutoffCell[];
  forecastedMonths?: { key: string; label: string; value: number }[];
  totalBasis?: number; // Total Basic Earned or Total Days Worked
  total13th: number;   // Final 13th Month Pay (Net / Computed)
}

export interface Export13thExcelOptions {
  rows: Excel13thRow[];
  filename: string;
  sheetName?: string;
  includeCompanyColumn?: boolean;
  basisColumnLabel?: string; // e.g. "Total Basic Earned" or "Total Days"
  totalColumnLabel?: string; // e.g. "Total (13th Month Pay)"
  isCurrencyCutoff?: boolean;
}

const CURRENCY_FMT = '"₱"#,##0.00';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFE2E8F0" } },
  left: { style: "thin", color: { argb: "FFE2E8F0" } },
  bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
  right: { style: "thin", color: { argb: "FFE2E8F0" } },
};

function formatHireDateDisplay(dStr?: string | null): string {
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

export function formatCutoffHeaderLabel(
  startStr?: string | null,
  endStr?: string | null,
  fallback = "Cutoff"
): string {
  try {
    if (startStr && endStr) {
      const sParts = startStr.slice(0, 10).split("-").map(Number);
      const eParts = endStr.slice(0, 10).split("-").map(Number);
      if (sParts.length === 3 && eParts.length === 3) {
        const sDate = new Date(sParts[0], sParts[1] - 1, sParts[2]);
        const eDate = new Date(eParts[0], eParts[1] - 1, eParts[2]);
        if (!isNaN(sDate.getTime()) && !isNaN(eDate.getTime())) {
          return `${format(sDate, "MMM dd")} – ${format(eDate, "MMM dd, yyyy")}`;
        }
      }
    }
  } catch {
    // fallback below
  }
  return fallback;
}

/**
 * Generates and downloads a richly styled Excel (.xlsx) workbook in the horizontal cutoff matrix format:
 *   [Company?,] Name | Cutoff 1 | Cutoff 2 | ... | [Forecasted Months] | [Total Basis] | Total
 */
export async function export13thMonthExcel(options: Export13thExcelOptions): Promise<void> {
  const {
    rows,
    filename,
    sheetName = "13th Month Pay",
    includeCompanyColumn = false,
    basisColumnLabel,
    totalColumnLabel = "Total",
    isCurrencyCutoff = true,
  } = options;

  // 1. Collect & chronologically sort all unique cutoffs and forecasted months
  const cutoffColMap = new Map<string, string>();
  const forecastColMap = new Map<string, string>();

  for (const r of rows) {
    for (const c of r.cutoffs) {
      if (!cutoffColMap.has(c.key)) cutoffColMap.set(c.key, c.label);
    }
    for (const fm of r.forecastedMonths || []) {
      if (!forecastColMap.has(fm.key)) forecastColMap.set(fm.key, fm.label);
    }
  }

  const sortedCutoffs = Array.from(cutoffColMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  const sortedForecasts = Array.from(forecastColMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));

  const headers: string[] = [];
  if (includeCompanyColumn) headers.push("Company");
  headers.push("Name");
  headers.push("Date of Hire");
  for (const [, label] of sortedCutoffs) headers.push(label);
  const forecastStartCol1Based = headers.length + 1;
  for (const [, label] of sortedForecasts) headers.push(label);
  const forecastEndCol1Based = headers.length;
  if (basisColumnLabel) headers.push(basisColumnLabel);
  headers.push(totalColumnLabel);

  const numericStartCol0Based = includeCompanyColumn ? 3 : 2;
  const hireCol1Based = includeCompanyColumn ? 3 : 2;
  const numColsCount = headers.length - numericStartCol0Based;
  const colTotals = new Array<number>(numColsCount).fill(0);

  const wb = new ExcelJS.Workbook();
  wb.creator = "Payroll System";
  wb.created = new Date();

  const ws = wb.addWorksheet(sheetName.slice(0, 31), {
    views: [
      {
        state: "frozen",
        xSplit: numericStartCol0Based,
        ySplit: 4,
        showGridLines: true,
      },
    ],
  });

  // Title Banner (Row 1) & Subtitle (Row 2)
  ws.mergeCells(1, 1, 1, headers.length);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = `${sheetName.toUpperCase()} — CUTOFF BREAKDOWN`;
  titleCell.font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 32;

  ws.mergeCells(2, 1, 2, headers.length);
  const subCell = ws.getCell(2, 1);
  subCell.value = `Generated on ${format(new Date(), "MMM dd, yyyy • hh:mm a")}  |  Employees: ${rows.length}  |  Cutoffs: ${sortedCutoffs.length}`;
  subCell.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF475569" } };
  subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  subCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(2).height = 22;

  // Breathing row (Row 3)
  ws.addRow([]).height = 10;

  // Header Row (Row 4 — frozen)
  const hdrRow = ws.addRow(headers);
  hdrRow.height = 30;
  hdrRow.eachCell((cell, colNumber) => {
    const isForecastCol =
      sortedForecasts.length > 0 &&
      colNumber >= forecastStartCol1Based &&
      colNumber <= forecastEndCol1Based;
    const isTotalCol = colNumber === headers.length;

    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: {
        argb: isTotalCol ? "FF065F46" : isForecastCol ? "FF5B21B6" : "FF334155",
      },
    };
    cell.alignment = {
      vertical: "middle",
      horizontal: colNumber <= numericStartCol0Based ? "left" : "right",
      wrapText: true,
      indent: colNumber === 1 ? 1 : 0,
    };
    cell.border = THIN_BORDER;
  });

  // Data Rows
  rows.forEach((r, rowIdx) => {
    const cutoffValMap = new Map<string, number>();
    for (const c of r.cutoffs) {
      cutoffValMap.set(c.key, (cutoffValMap.get(c.key) || 0) + (Number(c.value) || 0));
    }
    const forecastValMap = new Map<string, number>();
    for (const fm of r.forecastedMonths || []) {
      forecastValMap.set(fm.key, (forecastValMap.get(fm.key) || 0) + (Number(fm.value) || 0));
    }

    const rowValues: (string | number)[] = [];
    if (includeCompanyColumn) rowValues.push(r.company || "");
    rowValues.push(r.name);
    rowValues.push(formatHireDateDisplay(r.hireDate));

    let tIdx = 0;
    for (const [key] of sortedCutoffs) {
      const v = Math.round((cutoffValMap.get(key) || 0) * 100) / 100;
      rowValues.push(v);
      colTotals[tIdx++] += v;
    }
    for (const [key] of sortedForecasts) {
      const v = Math.round((forecastValMap.get(key) || 0) * 100) / 100;
      rowValues.push(v);
      colTotals[tIdx++] += v;
    }
    if (basisColumnLabel) {
      const v = Math.round((Number(r.totalBasis) || 0) * 100) / 100;
      rowValues.push(v);
      colTotals[tIdx++] += v;
    }
    const totalVal = Math.round((Number(r.total13th) || 0) * 100) / 100;
    rowValues.push(totalVal);
    colTotals[tIdx++] += totalVal;

    const excelRow = ws.addRow(rowValues);
    excelRow.height = 22;
    const isAlt = rowIdx % 2 === 1;

    excelRow.eachCell((cell, colNumber) => {
      const isForecastCol =
        sortedForecasts.length > 0 &&
        colNumber >= forecastStartCol1Based &&
        colNumber <= forecastEndCol1Based;
      const isTotalCol = colNumber === headers.length;
      const isBasisCol = Boolean(basisColumnLabel) && colNumber === headers.length - 1;

      cell.font = {
        name: "Calibri",
        size: 10,
        bold: colNumber < hireCol1Based || isTotalCol || isBasisCol,
        color: {
          argb: isTotalCol
            ? "FF047857"
            : isForecastCol
            ? "FF5B21B6"
            : colNumber === hireCol1Based
            ? "FF475569"
            : "FF0F172A",
        },
      };

      if (isTotalCol) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFECFDF5" } };
      } else if (isForecastCol) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F3FF" } };
      } else if (isAlt) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      }

      cell.alignment = {
        vertical: "middle",
        horizontal:
          colNumber === hireCol1Based
            ? "center"
            : colNumber <= numericStartCol0Based
            ? "left"
            : "right",
        indent: colNumber === 1 ? 1 : 0,
      };

      if (colNumber > numericStartCol0Based) {
        cell.numFmt = isCurrencyCutoff || isTotalCol ? CURRENCY_FMT : "0.00";
      }
      cell.border = THIN_BORDER;
    });
  });

  // Grand Total Row
  const totalValues: (string | number)[] = [];
  if (includeCompanyColumn) {
    totalValues.push("GRAND TOTAL");
    totalValues.push(`${rows.length} Employees`);
    totalValues.push("");
  } else {
    totalValues.push(`GRAND TOTAL (${rows.length} Employees)`);
    totalValues.push("");
  }
  for (const t of colTotals) {
    totalValues.push(Math.round(t * 100) / 100);
  }

  const grandRow = ws.addRow(totalValues);
  grandRow.height = 28;
  grandRow.eachCell((cell, colNumber) => {
    cell.font = { name: "Calibri", size: 10.5, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    cell.alignment = {
      vertical: "middle",
      horizontal: colNumber <= numericStartCol0Based ? "left" : "right",
      indent: colNumber === 1 ? 1 : 0,
    };
    if (colNumber > numericStartCol0Based) {
      cell.numFmt = isCurrencyCutoff || colNumber === headers.length ? CURRENCY_FMT : "0.00";
    }
  });

  // Generous column widths
  headers.forEach((h, idx) => {
    const col = ws.getColumn(idx + 1);
    if (includeCompanyColumn && idx === 0) col.width = 28;
    else if ((!includeCompanyColumn && idx === 0) || (includeCompanyColumn && idx === 1)) col.width = 32;
    else if (idx + 1 === hireCol1Based) col.width = 16;
    else if (idx === headers.length - 1) col.width = 24;
    else col.width = Math.max(h.length + 4, 20);
  });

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
