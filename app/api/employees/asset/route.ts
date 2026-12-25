import { NextRequest, NextResponse } from "next/server";
import { resolveApiConfig, buildForwardHeaders, joinUrl } from "@/lib/api-helper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isUUID(str: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
}

/**
 * GET /api/employees/asset?path=<uuid-or-relative-path>
 * Proxies both Directus file UUIDs (/assets/<uuid>) and legacy relative paths
 * (/assets/uploads/..., /uploads/...) against the active entity's Directus server.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawPath = (searchParams.get("path") || "").trim();
    if (!rawPath) {
      return NextResponse.json({ error: "Missing asset path" }, { status: 400 });
    }

    const config = await resolveApiConfig();
    if (!config?.apiBase) {
      return NextResponse.json({ error: "No enterprise entity selected." }, { status: 400 });
    }

    const headers = buildForwardHeaders(req, config);

    // Build candidate upstream URLs
    const candidates: string[] = [];
    if (isUUID(rawPath)) {
      candidates.push(joinUrl(config.apiBase, `/assets/${encodeURIComponent(rawPath)}`));
    } else if (rawPath.startsWith("http://") || rawPath.startsWith("https://")) {
      candidates.push(rawPath);
    } else {
      const normalized = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
      candidates.push(joinUrl(config.apiBase, normalized));
      if (!normalized.startsWith("/assets/")) {
        candidates.push(joinUrl(config.apiBase, `/assets${normalized}`));
      }
    }

    let lastStatus = 404;
    for (const url of candidates) {
      try {
        const res = await fetch(url, {
          method: "GET",
          headers,
          cache: "no-store",
        });
        if (res.ok) {
          const contentType = res.headers.get("content-type") || "application/octet-stream";
          const buffer = await res.arrayBuffer();
          return new NextResponse(buffer, {
            status: 200,
            headers: {
              "Content-Type": contentType,
              "Cache-Control": "private, max-age=300",
            },
          });
        }
        lastStatus = res.status;
      } catch {
        // try next candidate
      }
    }

    return NextResponse.json({ error: `Asset not found (${lastStatus})` }, { status: lastStatus });
  } catch (err: unknown) {
    console.error("GET /api/employees/asset error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load asset" },
      { status: 500 }
    );
  }
}
