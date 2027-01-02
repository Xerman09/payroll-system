import { NextRequest, NextResponse } from "next/server";
import { buildForwardHeaders, joinUrl, resolveApiConfig } from "@/lib/api-helper";
import { getCompanyById } from "@/lib/companies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_TEMPLATES_COLLECTION = "id_templates";
const ID_TEMPLATE_RESOLVE_FIELDS = "id,name,company_id,is_default,design_json,is_active";
const COMPANY_RESOLVE_FIELDS = "company_id,company_name,company_code,company_logo";

const ID_USER_VARIABLE_KEYS = [
  "user_fname",
  "user_mname",
  "user_lname",
  "suffix_name",
  "nickname",
  "user_maiden_name",
  "user_contact",
  "user_email",
  "personal_email",
  "user_province",
  "user_city",
  "user_brgy",
  "user_bday",
  "gender",
  "civil_status",
  "nationality",
  "citizenship",
  "place_of_birth",
  "blood_type",
  "religion",
  "spouse_name",
  "emergency_contact_name",
  "emergency_contact_number",
  "user_department",
  "user_position",
  "user_dateOfHire",
  "external_id",
  "rf_id",
  "biometric_id",
  "user_tin",
  "user_sss",
  "user_philhealth",
  "user_pagibig",
  "user_image",
  "signature",
  "is_employee",
  "is_department_head",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseDesignJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function readRows(body: unknown): Array<Record<string, unknown>> | null {
  if (!isRecord(body) || !Array.isArray(body.data)) return null;
  return body.data.filter(isRecord);
}

function toResolveTemplate(row: Record<string, unknown>): Record<string, unknown> {
  const companyId = row.company_id;
  return {
    id: row.id,
    name: row.name,
    company_id: typeof companyId === "number" && Number.isInteger(companyId) ? companyId : null,
    is_default:
      row.is_default === true ||
      row.is_default === 1 ||
      row.is_default === "1" ||
      row.is_default === "true",
    design_json: parseDesignJson(row.design_json),
  };
}

function toResolveUser(row: Record<string, unknown>): Record<string, unknown> {
  const user: Record<string, unknown> = {
    user_id: row.user_id ?? null,
    company_id: row.company_id ?? null,
  };
  for (const key of ID_USER_VARIABLE_KEYS) {
    user[key] = row[key] ?? null;
  }
  return user;
}

function toResolveCompany(row: Record<string, unknown>): Record<string, unknown> {
  return {
    company_id: row.company_id ?? null,
    company_name: row.company_name ?? null,
    company_code: row.company_code ?? null,
    company_logo: row.company_logo ?? null,
  };
}

function companyIdOf(row: Record<string, unknown>): number | null {
  const value = row.company_id;
  if (typeof value === "number" && Number.isInteger(value) && value > 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const rawUserId = req.nextUrl.searchParams.get("user_id");
    const userId = rawUserId === null ? NaN : Number(rawUserId);
    if (!Number.isInteger(userId) || userId < 1) {
      return NextResponse.json({ message: "Invalid user_id" }, { status: 400 });
    }

    const explicitCompanyId = req.nextUrl.searchParams.get("company_id")?.trim();
    const config = explicitCompanyId ? getCompanyById(explicitCompanyId) : await resolveApiConfig();
    if (!config || !config.apiBase) {
      return NextResponse.json(
        { message: "No enterprise entity selected." },
        { status: 400 }
      );
    }

    const headers = buildForwardHeaders(req, config, { forceServiceToken: true });
    const dFetch = async (path: string): Promise<unknown> => {
      const res = await fetch(joinUrl(config.apiBase, path), {
        method: "GET",
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        try {
          return JSON.parse(text);
        } catch {
          return null;
        }
      }
      return res.json().catch(() => null);
    };

    const userBody = await dFetch(
      `/items/user?filter[user_id][_eq]=${encodeURIComponent(String(userId))}&fields=*&limit=1`
    );
    const userRows = readRows(userBody);
    if (userRows === null) {
      return NextResponse.json(
        { message: "ID layout service is unavailable" },
        { status: 500 }
      );
    }
    if (userRows.length === 0) {
      return NextResponse.json({ message: "Employee record was not found" }, { status: 404 });
    }

    const userRow = userRows[0];
    const companyId = companyIdOf(userRow);

    let company: Record<string, unknown> | null = null;
    if (companyId !== null) {
      const companyBody = await dFetch(
        `/items/company_list?filter[company_id][_eq]=${companyId}&fields=${COMPANY_RESOLVE_FIELDS}&limit=1`
      );
      const companyRows = readRows(companyBody);
      if (companyRows && companyRows.length > 0) {
        company = toResolveCompany(companyRows[0]);
      }
    }
    if (!company) {
      company = {
        company_id: companyId,
        company_name: config.name,
        company_code: config.id,
        company_logo: null,
      };
    }

    // 1. Match active template by company_id
    let template: Record<string, unknown> | null = null;
    if (companyId !== null) {
      const matchBody = await dFetch(
        `/items/${ID_TEMPLATES_COLLECTION}?filter[company_id][_eq]=${companyId}&filter[is_active][_eq]=1&fields=${ID_TEMPLATE_RESOLVE_FIELDS}&limit=1`
      );
      const matchRows = readRows(matchBody);
      if (matchRows && matchRows.length > 0) {
        template = toResolveTemplate(matchRows[0]);
      }
    }

    // 2. Fallback to active default template
    if (template === null) {
      const defaultBody = await dFetch(
        `/items/${ID_TEMPLATES_COLLECTION}?filter[is_default][_eq]=1&filter[is_active][_eq]=1&sort=id&fields=${ID_TEMPLATE_RESOLVE_FIELDS}&limit=1`
      );
      const defaultRows = readRows(defaultBody);
      if (defaultRows && defaultRows.length > 0) {
        template = toResolveTemplate(defaultRows[0]);
      }
    }

    // 3. Fallback to first active template if no default flag is set
    if (template === null) {
      const anyBody = await dFetch(
        `/items/${ID_TEMPLATES_COLLECTION}?filter[is_active][_eq]=1&sort=id&fields=${ID_TEMPLATE_RESOLVE_FIELDS}&limit=1`
      );
      const anyRows = readRows(anyBody);
      if (anyRows && anyRows.length > 0) {
        template = toResolveTemplate(anyRows[0]);
      }
    }

    return NextResponse.json({
      template,
      user: toResolveUser(userRow),
      company,
    });
  } catch (error) {
    console.error("[employees/id-layout/resolve] GET error:", error);
    return NextResponse.json(
      { message: "ID layout service is unavailable" },
      { status: 500 }
    );
  }
}
