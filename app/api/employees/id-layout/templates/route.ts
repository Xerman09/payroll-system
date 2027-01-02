import { NextRequest, NextResponse } from "next/server";
import { buildForwardHeaders, joinUrl, resolveApiConfig } from "@/lib/api-helper";
import { getCompanyById } from "@/lib/companies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const explicitCompanyId = req.nextUrl.searchParams.get("company_id")?.trim();
    const config = explicitCompanyId ? getCompanyById(explicitCompanyId) : await resolveApiConfig();
    if (!config || !config.apiBase) {
      return NextResponse.json({ message: "No enterprise entity selected." }, { status: 400 });
    }

    const headers = buildForwardHeaders(req, config, { forceServiceToken: true });
    const res = await fetch(
      joinUrl(
        config.apiBase,
        "/items/id_templates?fields=id,name,company_id,is_default,is_active,updated_at&sort=-updated_at&limit=100"
      ),
      {
        method: "GET",
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      }
    );

    const json = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(json?.data)) {
      return NextResponse.json({ data: [], total: 0 });
    }

    return NextResponse.json({
      data: json.data,
      total: json.data.length,
    });
  } catch (error) {
    console.error("[employees/id-layout/templates] GET error:", error);
    return NextResponse.json({ data: [], total: 0 });
  }
}
