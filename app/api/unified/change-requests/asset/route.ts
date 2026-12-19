import { NextRequest, NextResponse } from "next/server";
import { getCompanyById } from "@/lib/companies";
import { buildForwardHeaders } from "@/lib/api-helper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const companyId = searchParams.get("companyId");
    const fileId = searchParams.get("fileId");

    if (!companyId || !fileId) {
      return new NextResponse("Missing companyId or fileId", { status: 400 });
    }

    const company = getCompanyById(companyId);
    if (!company || !company.apiBase) {
      return new NextResponse("Company not found", { status: 404 });
    }

    const directusUrl = company.apiBase.replace(/\/+$/, "");
    const assetUrl = `${directusUrl}/assets/${encodeURIComponent(fileId)}`;

    const res = await fetch(assetUrl, {
      method: "GET",
      headers: buildForwardHeaders(null, company),
      cache: "no-store",
    });

    if (!res.ok) {
      return new NextResponse("Asset not found", { status: res.status });
    }

    const contentType = res.headers.get("content-type") || "application/octet-stream";

    return new NextResponse(res.body, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    console.error("Unified asset proxy error:", error);
    return new NextResponse("Internal Server Error", { status: 500 });
  }
}
