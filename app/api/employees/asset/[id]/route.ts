import { NextRequest, NextResponse } from "next/server";
import { resolveApiConfig, buildForwardHeaders, joinUrl } from "@/lib/api-helper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/employees/asset/[id]
 * Proxies Directus /assets/[id] using the active entity's credentials so
 * employee profile photos and signatures render cleanly in the browser.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const cleanId = String(id || "").trim();
    if (!cleanId) {
      return NextResponse.json({ error: "Missing asset ID" }, { status: 400 });
    }

    const config = await resolveApiConfig();
    if (!config?.apiBase) {
      return NextResponse.json({ error: "No enterprise entity selected." }, { status: 400 });
    }

    const headers = buildForwardHeaders(req, config);
    const assetRes = await fetch(
      joinUrl(config.apiBase, `/assets/${encodeURIComponent(cleanId)}`),
      {
        method: "GET",
        headers,
        cache: "no-store",
      }
    );

    if (!assetRes.ok) {
      return NextResponse.json(
        { error: `Failed to fetch asset (${assetRes.status})` },
        { status: assetRes.status }
      );
    }

    const contentType = assetRes.headers.get("content-type") || "application/octet-stream";
    const buffer = await assetRes.arrayBuffer();

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err: unknown) {
    console.error("GET /api/employees/asset/[id] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load asset" },
      { status: 500 }
    );
  }
}
