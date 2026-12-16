import { NextRequest, NextResponse } from "next/server";
import { resolveApiConfig, buildForwardHeaders } from "@/lib/api-helper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildUrl(base: string, path: string) {
  const b = String(base || "").replace(/\/+$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${b}${p}`;
}

function formatDateTime(timeString: string | null | undefined, dateStr: string): string | null {
  if (!timeString) return null;
  if (timeString.includes("T")) return timeString;
  const cleanDate = String(dateStr || "").split("T")[0];
  return `${cleanDate}T${timeString}`;
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const config = await resolveApiConfig();
    if (!config) {
      return NextResponse.json(
        { error: "No enterprise entity selected." },
        { status: 400 }
      );
    }

    const { id } = await params;
    const body = await req.json().catch(() => null);
    const status = body?.status;
    const remarks = body?.remarks ?? "";

    if (!status || !["approved", "rejected"].includes(status)) {
      return NextResponse.json(
        { error: "Invalid status provided. Expected 'approved' or 'rejected'." },
        { status: 400 }
      );
    }

    const directusFetch = async (path: string, method: "GET" | "POST" | "PATCH" = "GET", payload?: unknown) => {
      const res = await fetch(buildUrl(config.apiBase, path), {
        method,
        headers: buildForwardHeaders(req, config, {
          contentType: method !== "GET" ? "application/json" : undefined,
        }),
        body: payload === undefined ? undefined : JSON.stringify(payload),
        cache: "no-store",
      });
      const text = await res.text();
      let json: Record<string, unknown> | null = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      if (!res.ok) {
        const errArr = json?.errors as Array<{ message?: string }> | undefined;
        throw new Error(errArr?.[0]?.message || `Directus API error (${res.status}): ${text}`);
      }
      return json;
    };

    // 1. Fetch the change request details (Admin side — no department/role restriction)
    const requestRes = await directusFetch(`/items/attendance_change_request/${encodeURIComponent(id)}`);
    const changeRequest = requestRes?.data as Record<string, unknown> | undefined;

    if (!changeRequest) {
      return NextResponse.json(
        { error: "Change request not found." },
        { status: 404 }
      );
    }

    // 2. Update the change request status (only include remarks if the collection exposes the field)
    const patchPayload: Record<string, unknown> = { status };
    if ("remarks" in changeRequest && typeof remarks === "string" && remarks.trim() !== "") {
      patchPayload.remarks = remarks;
    }

    try {
      await directusFetch(
        `/items/attendance_change_request/${encodeURIComponent(id)}`,
        "PATCH",
        patchPayload
      );
    } catch (patchErr: unknown) {
      const msg = patchErr instanceof Error ? patchErr.message : "";
      if ("remarks" in patchPayload && msg.toLowerCase().includes("remarks")) {
        await directusFetch(
          `/items/attendance_change_request/${encodeURIComponent(id)}`,
          "PATCH",
          { status }
        );
      } else {
        throw patchErr;
      }
    }

    // 3. If approved, apply requested times to attendance_log and reset approve_status to 'pending'
    if (status === "approved") {
      const userId = changeRequest.user_id as number;
      const logDate = String(changeRequest.log_date || "");
      const cleanDate = logDate.split("T")[0];

      const timeIn = changeRequest.time_in as string | null | undefined;
      const lunchStart = changeRequest.lunch_start as string | null | undefined;
      const lunchEnd = changeRequest.lunch_end as string | null | undefined;
      const breakStart = changeRequest.break_start as string | null | undefined;
      const breakEnd = changeRequest.break_end as string | null | undefined;
      const timeOut = changeRequest.time_out as string | null | undefined;

      const logsRes = await directusFetch(
        `/items/attendance_log?filter[user_id][_eq]=${encodeURIComponent(String(userId))}&filter[log_date][_eq]=${encodeURIComponent(cleanDate)}&limit=1`
      );
      const logsData = logsRes?.data as Array<Record<string, unknown>> | undefined;
      const originalLog = logsData?.[0];

      if (originalLog) {
        const updatePayload: Record<string, string | null> = {};
        if (timeIn !== undefined) updatePayload.time_in = formatDateTime(timeIn, logDate);
        if (lunchStart !== undefined) updatePayload.lunch_start = formatDateTime(lunchStart, logDate);
        if (lunchEnd !== undefined) updatePayload.lunch_end = formatDateTime(lunchEnd, logDate);
        if (breakStart !== undefined) updatePayload.break_start = formatDateTime(breakStart, logDate);
        if (breakEnd !== undefined) updatePayload.break_end = formatDateTime(breakEnd, logDate);
        if (timeOut !== undefined) updatePayload.time_out = formatDateTime(timeOut, logDate);

        // Reset approval status to 'pending' so the updated log can be re-approved for payroll
        updatePayload.approve_status = "pending";

        await directusFetch(`/items/attendance_log/${originalLog.log_id}`, "PATCH", updatePayload);
      } else {
        const userRes = await directusFetch(`/items/user/${userId}?fields=user_department`);
        const userData = userRes?.data as { user_department?: number | null } | undefined;
        const userDepartment = userData?.user_department;

        if (!userDepartment) {
          throw new Error("Cannot create attendance log: employee department not found.");
        }

        const createPayload: Record<string, string | number | null> = {
          user_id: userId,
          department_id: userDepartment,
          log_date: cleanDate,
          approve_status: "pending",
          status: "On Time",
        };

        if (timeIn !== undefined) createPayload.time_in = formatDateTime(timeIn, logDate);
        if (lunchStart !== undefined) createPayload.lunch_start = formatDateTime(lunchStart, logDate);
        if (lunchEnd !== undefined) createPayload.lunch_end = formatDateTime(lunchEnd, logDate);
        if (breakStart !== undefined) createPayload.break_start = formatDateTime(breakStart, logDate);
        if (breakEnd !== undefined) createPayload.break_end = formatDateTime(breakEnd, logDate);
        if (timeOut !== undefined) createPayload.time_out = formatDateTime(timeOut, logDate);

        await directusFetch(`/items/attendance_log`, "POST", createPayload);
      }
    }

    return NextResponse.json({
      success: true,
      message: `Request ${status} successfully`,
    });
  } catch (error: unknown) {
    console.error("PATCH attendance change request error:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to update change request";
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}
