import { NextRequest, NextResponse } from "next/server";
import { resolveApiConfig, buildForwardHeaders } from "@/lib/api-helper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildUrl(base: string, path: string) {
  const b = String(base || "").replace(/\/+$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${b}${p}`;
}

export async function GET(req: NextRequest) {
  try {
    const config = await resolveApiConfig();
    if (!config) {
      return NextResponse.json(
        { error: "No enterprise entity selected." },
        { status: 400 }
      );
    }

    const headers = buildForwardHeaders(req, config);
    const directusGet = async (path: string) => {
      const res = await fetch(buildUrl(config.apiBase, path), {
        method: "GET",
        headers,
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          json?.errors?.[0]?.message || `Directus API error (${res.status})`
        );
      }
      return json;
    };

    const { searchParams } = new URL(req.url);
    const status = (searchParams.get("status") || "pending").toLowerCase();

    const statusFilter =
      status && status !== "all"
        ? `filter[status][_eq]=${encodeURIComponent(status)}&`
        : "";

    // Fetch undertime requests across ALL departments (admin side — no department/role restriction)
    const [undertimeRes, pendingCountRes] = await Promise.all([
      directusGet(
        `/items/undertime_request?${statusFilter}sort=-filed_at&limit=-1&fields=*`
      ),
      directusGet(
        `/items/undertime_request?filter[status][_eq]=pending&aggregate[count]=*`
      ).catch(() => null),
    ]);

    const requests: Array<Record<string, unknown>> = Array.isArray(undertimeRes?.data)
      ? undertimeRes.data
      : [];

    const pendingCount = Number(
      pendingCountRes?.data?.[0]?.count ??
        requests.filter((r) => String(r.status || "").toLowerCase() === "pending").length
    );

    if (requests.length === 0) {
      return NextResponse.json({
        data: [],
        total: 0,
        pendingCount,
      });
    }

    // Batch fetch users
    const userIds = Array.from(
      new Set(
        requests
          .map((r) => Number(r.user_id))
          .filter((id) => Number.isFinite(id) && id > 0)
      )
    );

    const usersMap = new Map<
      number,
      {
        user_id: number;
        user_fname?: string;
        user_lname?: string;
        user_mname?: string | null;
        user_department?: number | null;
      }
    >();
    const deptIds = new Set<number>();

    if (userIds.length > 0) {
      const usersRes = await directusGet(
        `/items/user?filter[user_id][_in]=${userIds.join(",")}&limit=-1&fields=user_id,user_fname,user_lname,user_mname,user_department`
      );
      for (const u of usersRes?.data || []) {
        usersMap.set(Number(u.user_id), u);
        if (u.user_department) deptIds.add(Number(u.user_department));
      }
    }

    for (const r of requests) {
      if (r.department_id) deptIds.add(Number(r.department_id));
    }

    const deptsMap = new Map<number, string>();
    if (deptIds.size > 0) {
      const deptsRes = await directusGet(
        `/items/department?filter[department_id][_in]=${Array.from(deptIds).join(",")}&limit=-1&fields=department_id,department_name`
      );
      for (const d of deptsRes?.data || []) {
        deptsMap.set(Number(d.department_id), String(d.department_name || ""));
      }
    }

    const enriched = requests.map((r) => {
      const uid = Number(r.user_id);
      const user = usersMap.get(uid);
      const actualDeptId =
        r.department_id != null
          ? Number(r.department_id)
          : user?.user_department != null
            ? Number(user.user_department)
            : null;
      const departmentName = actualDeptId != null ? deptsMap.get(actualDeptId) ?? null : null;

      return {
        ...r,
        undertime_id: Number(r.undertime_id ?? r.id),
        user_id: uid,
        user_fname: user?.user_fname || "Unknown",
        user_lname: user?.user_lname || "",
        user_mname: user?.user_mname || null,
        department_id: actualDeptId,
        department_name: departmentName,
      };
    });

    return NextResponse.json({
      data: enriched,
      total: enriched.length,
      pendingCount,
    });
  } catch (error: unknown) {
    console.error("GET /api/undertime-approval error:", error);
    const message = error instanceof Error ? error.message : "Failed to load undertime requests";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const config = await resolveApiConfig();
    if (!config) {
      return NextResponse.json(
        { error: "No enterprise entity selected." },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => null);
    const undertimeIds: number[] = Array.isArray(body?.undertime_ids)
      ? body.undertime_ids.map((x: unknown) => Number(x)).filter((n: number) => Number.isFinite(n) && n > 0)
      : body?.undertime_id
        ? [Number(body.undertime_id)].filter((n) => Number.isFinite(n) && n > 0)
        : [];
    const status = body?.status;
    const remarks = typeof body?.remarks === "string" ? body.remarks.trim() : "";
    const approverId = Number(body?.approver_id) || null;

    if (undertimeIds.length === 0 || !["approved", "rejected"].includes(status)) {
      return NextResponse.json(
        { error: "Invalid request: undertime_ids (non-empty array) and status ('approved' | 'rejected') are required." },
        { status: 400 }
      );
    }

    const headers = buildForwardHeaders(req, config, { contentType: "application/json" });
    const nowIso = new Date().toISOString();

    const patchOne = async (id: number) => {
      const payload: Record<string, unknown> = {
        status,
        approved_at: nowIso,
      };
      if (approverId) payload.approver_id = approverId;
      if (remarks) payload.remarks = remarks;

      const res = await fetch(buildUrl(config.apiBase, `/items/undertime_request/${id}`), {
        method: "PATCH",
        headers,
        body: JSON.stringify(payload),
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);

      if (!res.ok) {
        const msg = String(json?.errors?.[0]?.message || `Directus error (${res.status})`);
        if (msg.toLowerCase().includes("remarks") && "remarks" in payload) {
          delete payload.remarks;
          const retry = await fetch(buildUrl(config.apiBase, `/items/undertime_request/${id}`), {
            method: "PATCH",
            headers,
            body: JSON.stringify(payload),
            cache: "no-store",
          });
          if (retry.ok) return;
        }
        throw new Error(msg);
      }
    };

    for (const id of undertimeIds) {
      await patchOne(id);
    }

    return NextResponse.json({
      success: true,
      message: `${undertimeIds.length} undertime request${undertimeIds.length === 1 ? "" : "s"} ${status} successfully.`,
    });
  } catch (error: unknown) {
    console.error("PATCH /api/undertime-approval error:", error);
    const message = error instanceof Error ? error.message : "Failed to update undertime request";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
