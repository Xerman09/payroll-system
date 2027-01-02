import { format, isValid, parseISO } from "date-fns";
import type { Employee } from "../../types";
import { resolveEmployeeIdImageUrl } from "./employeeIdTemplate";

const EMPLOYEE_ID_DATE_KEYS = ["user_bday", "user_dateOfHire"];
const EMPLOYEE_ID_BOOLEAN_KEYS = ["is_employee", "is_department_head"];
const EMPLOYEE_ID_IMAGE_KEYS = ["user_image", "signature"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function firstText(row: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed !== "") return trimmed;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return "";
}

function employeeIdFileRef(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (isRecord(value)) {
    const id = value.id;
    if (typeof id === "string" && id.trim() !== "") return id.trim();
    if (typeof id === "number" && Number.isFinite(id)) return String(id);
  }
  return "";
}

export function formatEmployeeIdDate(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  if (typeof value === "string" && value.trim() === "") return "";
  try {
    const str = String(value);
    const parsed = parseISO(str);
    if (isValid(parsed)) return format(parsed, "MMMM d, yyyy");
    const fallback = new Date(str);
    if (isValid(fallback)) return format(fallback, "MMMM d, yyyy");
    return "";
  } catch {
    return "";
  }
}

function employeeIdYesNo(value: unknown): string {
  if (value === true || value === 1) return "Yes";
  if (value === false || value === 0) return "No";
  if (typeof value === "string") {
    const lowered = value.trim().toLowerCase();
    if (lowered === "1" || lowered === "true" || lowered === "yes") return "Yes";
    if (lowered === "0" || lowered === "false" || lowered === "no") return "No";
  }
  return "";
}

function joinEmployeeIdFullName(
  fname: string,
  mname: string,
  lname: string,
  suffix: string
): string {
  const initial = mname !== "" ? `${mname.charAt(0)}.` : "";
  return [fname, initial, lname, suffix].filter((part) => part !== "").join(" ").toUpperCase();
}

export function buildEmployeeIdValues(
  employee: Employee,
  row: Record<string, unknown>,
  company: Record<string, unknown> | null
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(row)) {
    if (EMPLOYEE_ID_IMAGE_KEYS.includes(key)) continue;
    if (EMPLOYEE_ID_DATE_KEYS.includes(key)) {
      const formatted = formatEmployeeIdDate(value);
      if (formatted !== "") values[key] = formatted;
      continue;
    }
    if (EMPLOYEE_ID_BOOLEAN_KEYS.includes(key)) {
      const shaped = employeeIdYesNo(value);
      if (shaped !== "") values[key] = shaped;
      continue;
    }
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed !== "") values[key] = trimmed;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      values[key] = String(value);
    } else if (typeof value === "boolean") {
      values[key] = value ? "Yes" : "No";
    }
  }

  if (!values.user_fname && employee.user_fname) values.user_fname = employee.user_fname;
  if (!values.user_mname && employee.user_mname) values.user_mname = employee.user_mname;
  if (!values.user_lname && employee.user_lname) values.user_lname = employee.user_lname;
  if (!values.suffix_name && employee.suffix_name) values.suffix_name = employee.suffix_name;
  if (!values.user_position && employee.user_position) values.user_position = employee.user_position;
  if (!values.user_contact && employee.user_contact) values.user_contact = employee.user_contact;
  if (!values.user_email && employee.user_email) values.user_email = employee.user_email;
  if (!values.user_city && employee.user_city) values.user_city = employee.user_city;
  if (!values.user_province && employee.user_province) values.user_province = employee.user_province;
  if (!values.user_brgy && employee.user_brgy) values.user_brgy = employee.user_brgy;
  if (!values.external_id && employee.external_id) values.external_id = employee.external_id;
  if (!values.user_sss && employee.user_sss) values.user_sss = employee.user_sss;
  if (!values.user_philhealth && employee.user_philhealth) {
    values.user_philhealth = employee.user_philhealth;
  }
  if (!values.user_pagibig && employee.user_pagibig) values.user_pagibig = employee.user_pagibig;
  if (!values.user_tin && employee.user_tin) values.user_tin = employee.user_tin;
  if (!values.emergency_contact_name && employee.emergency_contact_name) {
    values.emergency_contact_name = employee.emergency_contact_name;
  }
  if (!values.emergency_contact_number && employee.emergency_contact_number) {
    values.emergency_contact_number = employee.emergency_contact_number;
  }
  if (!values.user_bday && employee.user_bday) {
    const formatted = formatEmployeeIdDate(employee.user_bday);
    if (formatted !== "") values.user_bday = formatted;
  }
  if (!values.user_dateOfHire && employee.user_dateOfHire) {
    const formatted = formatEmployeeIdDate(employee.user_dateOfHire);
    if (formatted !== "") values.user_dateOfHire = formatted;
  }

  if (!values.full_name) {
    const derived = joinEmployeeIdFullName(
      values.user_fname ?? "",
      values.user_mname ?? "",
      values.user_lname ?? "",
      values.suffix_name ?? ""
    );
    if (derived !== "") values.full_name = derived;
  }

  if (!values.user_id) {
    const direct = firstText(row, ["user_id"]);
    if (direct !== "") {
      values.user_id = direct;
    } else if (employee.user_id != null) {
      values.user_id = String(employee.user_id);
    }
  }

  if (!values.full_address) {
    const derived = [values.user_brgy ?? "", values.user_city ?? "", values.user_province ?? ""]
      .map((part) => part.trim())
      .filter((part) => part !== "")
      .join(", ");
    if (derived !== "") values.full_address = derived;
  }

  const photo = employeeIdFileRef(row.user_image) || employeeIdFileRef(employee.user_image) || "";
  const resolvedPhoto = resolveEmployeeIdImageUrl(photo === "" ? null : photo);
  if (resolvedPhoto !== "") values.user_image = resolvedPhoto;

  const signature = employeeIdFileRef(row.signature) || employeeIdFileRef(employee.signature) || "";
  const resolvedSignature = resolveEmployeeIdImageUrl(signature === "" ? null : signature);
  if (resolvedSignature !== "") values.signature = resolvedSignature;

  if (company && isRecord(company)) {
    const companyName = firstText(company, ["company_name"]);
    if (companyName !== "") values.company_name = companyName;
    const companyLogo = firstText(company, ["company_logo"]);
    const resolvedLogo = resolveEmployeeIdImageUrl(companyLogo === "" ? null : companyLogo);
    if (resolvedLogo !== "") values.company_logo = resolvedLogo;
  }

  return values;
}
