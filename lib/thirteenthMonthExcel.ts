// lib/thirteenthMonthExcel.ts
import * as XLSX from "xlsx";
import { format } from "date-fns";

export interface ExcelCutoffCell {
  key: string;         // Canonical sort key, e.g. "2026-01-01_2026-01-15"
  label: string;       // Display column header, e.g. "Jan 01 - Jan 15, 2026"
  value: number;       // Numeric amount (basic pay or days)
}

export interface Excel13thRow {
  name: string;
  company?: string;    // Included for unified multi-company export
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

export function formatCutoffHeaderLabel(startStr?: string | null, endStr?: string | null, fallback = "Cutoff"): string {
  try {
    if (startStr && endStr) {
      const sParts = startStr.slice(0, 10).split("-").map(Number);
      const eParts = endStr.slice(0, 10).split("-").map(Number);
      if (sParts.length === 3 && eParts.length === 3) {
        const sDate = new Date(sParts[0], sParts[1] - 1, sParts[2]);
        const eDate = new Date(eParts[0], eParts[1] - 1, eParts[2]);
        if (!isNaN(sDate.getTime()) && !isNaN(eDate.getTime())) {
          return `${format(sDate, "MMM dd")} - ${format(eDate, "MMM dd, yyyy")}`;
        }
      }
    }
  } catch {
    // fallback below
  }
  return fallback;
}

/**
 * Generates and downloads an Excel (.xlsx) file in the horizontal cutoff matrix format:
 *   Name | Cutoff 1 | Cutoff 2 | ... | [Forecasted Months] | [Total Basis] | Total
 */
export function export13thMonthExcel(options: Export13thExcelOptions): void {
  const {
    rows,
    filename,
    sheetName = "13th Month Pay",
    includeCompanyColumn = false,
    basisColumnLabel,
    totalColumnLabel = "Total",
    isCurrencyCutoff = true,
  } = options;

  // 1. Collect all unique cutoffs across all rows and sort chronologically by key
  const cutoffColMap = new Map<string, string>();
  const forecastColMap = new Map<string, string>();

  for (const r of rows) {
    for (const c of r.cutoffs) {
      if (!cutoffColMap.has(c.key)) {
        cutoffColMap.set(c.key, c.label);
      }
    }
    for (const fm of r.forecastedMonths || []) {
      if (!forecastColMap.has(fm.key)) {
        forecastColMap.set(fm.key, fm.label);
      }
    }
  }

  const sortedCutoffs = Array.from(cutoffColMap.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  );
  const sortedForecasts = Array.from(forecastColMap.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  );

  // 2. Build header row: [Company?, Name, ...Cutoffs, ...Forecasted, BasisTotal?, Total]
  const headers: string[] = [];
  if (includeCompanyColumn) headers.push("Company");
  headers.push("Name");
  for (const [, label] of sortedCutoffs) headers.push(label);
  for (const [, label] of sortedForecasts) headers.push(label);
  if (basisColumnLabel) headers.push(basisColumnLabel);
  headers.push(totalColumnLabel);

  // 3. Build data rows & column accumulators for the bottom TOTAL row
  const numericStartCol = includeCompanyColumn ? 2 : 1;
  const numColsCount = headers.length - numericStartCol;
  const colTotals = new Array<number>(numColsCount).fill(0);

  const matrix: (string | number)[][] = [headers];

  for (const r of rows) {
    const cutoffValMap = new Map<string, number>();
    for (const c of r.cutoffs) {
      cutoffValMap.set(c.key, (cutoffValMap.get(c.key) || 0) + (Number(c.value) || 0));
    }
    const forecastValMap = new Map<string, number>();
    for (const fm of r.forecastedMonths || []) {
      forecastValMap.set(fm.key, (forecastValMap.get(fm.key) || 0) + (Number(fm.value) || 0));
    }

    const rowArr: (string | number)[] = [];
    if (includeCompanyColumn) rowArr.push(r.company || "");
    rowArr.push(r.name);

    let colIdx = 0;
    for (const [key] of sortedCutoffs) {
      const v = Math.round((cutoffValMap.get(key) || 0) * 100) / 100;
      rowArr.push(v);
      colTotals[colIdx++] += v;
    }
    for (const [key] of sortedForecasts) {
      const v = Math.round((forecastValMap.get(key) || 0) * 100) / 100;
      rowArr.push(v);
      colTotals[colIdx++] += v;
    }
    if (basisColumnLabel) {
      const v = Math.round((Number(r.totalBasis) || 0) * 100) / 100;
      rowArr.push(v);
      colTotals[colIdx++] += v;
    }
    const totalVal = Math.round((Number(r.total13th) || 0) * 100) / 100;
    rowArr.push(totalVal);
    colTotals[colIdx++] += totalVal;

    matrix.push(rowArr);
  }

  // 4. Append Grand Total row
  const totalRow: (string | number)[] = [];
  if (includeCompanyColumn) {
    totalRow.push("TOTAL");
    totalRow.push(`${rows.length} Employees`);
  } else {
    totalRow.push("TOTAL");
  }
  for (const t of colTotals) {
    totalRow.push(Math.round(t * 100) / 100);
  }
  matrix.push(totalRow);

  // 5. Create Worksheet with clean number formatting & column widths
  const ws = XLSX.utils.aoa_to_sheet(matrix);

  // Apply number formatting to numeric cells
  const totalRowIdx = matrix.length - 1;
  for (let r = 1; r <= totalRowIdx; r++) {
    for (let c = numericStartCol; c < headers.length; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (cell && typeof cell.v === "number") {
        const isLastCol = c === headers.length - 1;
        cell.z = isCurrencyCutoff || isLastCol ? "#,##0.00" : "0.00";
      }
    }
  }

  // Auto-calculate column widths
  ws["!cols"] = headers.map((h, idx) => {
    let maxLen = h.length;
    for (let r = 1; r < matrix.length; r++) {
      const val = matrix[r][idx];
      const str = typeof val === "number" ? val.toLocaleString("en-US", { minimumFractionDigits: 2 }) : String(val ?? "");
      if (str.length > maxLen) maxLen = str.length;
    }
    return { wch: Math.min(Math.max(maxLen + 3, 12), 40) };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));

  const safeFilename = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, safeFilename);
}
