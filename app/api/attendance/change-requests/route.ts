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
    const directusFetch = async (path: string) => {
      const res = await fetch(buildUrl(config.apiBase, path), {
        method: "GET",
        headers,
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const err = new Error(
          json?.errors?.[0]?.message || `Directus API Error: ${res.status} ${res.statusText}`
        ) as Error & { status?: number };
        err.status = res.status;
        throw err;
      }
      return json;
    };

    const { searchParams } = new URL(req.url);
    const status = (searchParams.get("status") || "pending").toLowerCase();
    const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "100", 10) || 100, 1), 500);
    const page = Math.max(parseInt(searchParams.get("page") || "1", 10) || 1, 1);
    const offset = (page - 1) * limit;

    const statusFilter =
      status && status !== "all"
        ? `filter[status][_eq]=${encodeURIComponent(status)}&`
        : "";

    // 1. Fetch change requests across all departments (admin side — no department/role restriction)
    let response: { data?: Array<Record<string, unknown>> } | null = null;
    try {
      response = await directusFetch(
        `/items/attendance_change_request?${statusFilter}limit=${limit}&offset=${offset}&sort=-date_created&fields=*`
      );
    } catch (fetchErr: unknown) {
      const errObj = fetchErr as Error & { status?: number };
      const msg = errObj?.message || "";
      if (
        errObj?.status === 403 ||
        errObj?.status === 404 ||
        msg.toLowerCase().includes("permission to access collection") ||
        msg.toLowerCase().includes("does not exist")
      ) {
        return NextResponse.json({
          data: [],
          total: 0,
          pendingCount: 0,
          unavailable: true,
          unavailableReason: `Directus (${config.name}) does not have collection "attendance_change_request" created or accessible for the current token/Public role.`,
        });
      }
      throw fetchErr;
    }

    const changeRequests: Array<Record<string, unknown>> = Array.isArray(response?.data)
      ? response.data
      : [];

    // Fetch pending count in parallel or alongside
    let pendingCount = 0;
    try {
      const pendingCountRes = await directusFetch(
        `/items/attendance_change_request?filter[status][_eq]=pending&aggregate[count]=*`
      );
      pendingCount = Number(pendingCountRes?.data?.[0]?.count ?? 0);
    } catch {
      pendingCount = changeRequests.filter((r) => r.status === "pending").length;
    }

    if (changeRequests.length === 0) {
      return NextResponse.json({ data: [], total: 0, pendingCount });
    }

    // 2. Fetch Users
    const userIds = Array.from(
      new Set(
        changeRequests
          .map((r) => Number(r.user_id))
          .filter((id) => Number.isFinite(id) && id > 0)
      )
    );

    const usersMap = new Map<
      number,
      { user_id: number; user_fname?: string; user_lname?: string; user_department?: number | null }
    >();
    const deptIds = new Set<number>();

    if (userIds.length > 0) {
      const usersRes = await directusFetch(
        `/items/user?filter[user_id][_in]=${userIds.join(",")}&limit=-1&fields=user_id,user_fname,user_lname,user_department`
      );
      for (const user of usersRes?.data || []) {
        usersMap.set(Number(user.user_id), user);
        if (user.user_department) {
          deptIds.add(Number(user.user_department));
        }
      }
    }

    // 3. Fetch Departments
    const deptsMap = new Map<number, string>();
    if (deptIds.size > 0) {
      const deptsRes = await directusFetch(
        `/items/department?filter[department_id][_in]=${Array.from(deptIds).join(",")}&limit=-1&fields=department_id,department_name`
      );
      for (const dept of deptsRes?.data || []) {
        deptsMap.set(Number(dept.department_id), String(dept.department_name ?? ""));
      }
    }

    // 4. Fetch junction files
    const requestIds = changeRequests
      .map((r) => Number(r.id))
      .filter((id) => Number.isFinite(id) && id > 0);
    let junctionData: Array<{
      id: number;
      attendance_change_request_id: number;
      directus_files_id: { id: string; filename_download: string } | string;
    }> = [];

    if (requestIds.length > 0) {
      try {
        const junctionRes = await directusFetch(
          `/items/attendance_change_request_files?filter[attendance_change_request_id][_in]=${requestIds.join(",")}&limit=-1&fields=*,directus_files_id.id,directus_files_id.filename_download`
        );
        junctionData = Array.isArray(junctionRes?.data) ? junctionRes.data : [];
      } catch (err) {
        console.error("Error fetching attendance_change_request_files:", err);
      }
    }

    // 5. Combine
    const enrichedRequests = changeRequests.map((item) => {
      const uid = Number(item.user_id);
      const user = usersMap.get(uid);
      const deptId = user?.user_department ? Number(user.user_department) : null;
      const department_name = deptId ? deptsMap.get(deptId) ?? null : null;

      const files = junctionData.filter(
        (j) => String(j.attendance_change_request_id) === String(item.id)
      );

      return {
        ...item,
        user_fname: user?.user_fname || "Unknown",
        user_lname: user?.user_lname || "",
        department_id: deptId,
        department_name,
        attendance_change_request_files: files,
      };
    });

    // Total count for current filter
    let total = enrichedRequests.length;
    try {
      const countRes = await directusFetch(
        `/items/attendance_change_request?${statusFilter}aggregate[count]=*`
      );
      total = Number(countRes?.data?.[0]?.count ?? enrichedRequests.length);
    } catch {
      total = enrichedRequests.length;
    }

    return NextResponse.json({
      data: enrichedRequests,
      total,
      pendingCount,
    });
  } catch (error: unknown) {
    console.error("Error fetching attendance change requests:", error);
    const message = error instanceof Error ? error.message : "Failed to fetch change requests";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
