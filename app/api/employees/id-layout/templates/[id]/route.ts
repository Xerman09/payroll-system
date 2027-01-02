import { NextRequest, NextResponse } from "next/server";
import { buildForwardHeaders, joinUrl, resolveApiConfig } from "@/lib/api-helper";
import { getCompanyById } from "@/lib/companies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseDesignJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const explicitCompanyId = req.nextUrl.searchParams.get("company_id")?.trim();
    const config = explicitCompanyId ? getCompanyById(explicitCompanyId) : await resolveApiConfig();
    if (!config || !config.apiBase) {
      return NextResponse.json({ message: "No enterprise entity selected." }, { status: 400 });
    }

    const headers = buildForwardHeaders(req, config, { forceServiceToken: true });
    const res = await fetch(
      joinUrl(
        config.apiBase,
        `/items/id_templates/${encodeURIComponent(id)}?fields=id,name,company_id,is_default,is_active,design_json`
      ),
      {
        method: "GET",
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      }
    );

    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.data) {
      return NextResponse.json({ message: "ID template not found" }, { status: 404 });
    }

    const row = json.data as Record<string, unknown>;
    return NextResponse.json({
      ...row,
      design_json: parseDesignJson(row.design_json),
    });
  } catch (error) {
    console.error("[employees/id-layout/templates/[id]] GET error:", error);
    return NextResponse.json({ message: "Failed to read ID template" }, { status: 500 });
  }
}
