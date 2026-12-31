import { NextRequest, NextResponse } from "next/server";
import { getCompanyById } from "@/lib/companies";
import { buildForwardHeaders, joinUrl } from "@/lib/api-helper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface HoldPayload {
  company_id: string;
  user_id: number;
  cutoff_key: string;
  on_hold: boolean;
  reason?: string;
  held_by?: string;
}

interface HoldEntry {
  reason: string;
  held_at: string;
  held_by?: string | null;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as HoldPayload | null;
    if (!body) {
      return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
    }

    const companyId = String(body.company_id || "").trim();
    const userId = Number(body.user_id);
    const cutoffKey = String(body.cutoff_key || "").trim();
    const onHold = Boolean(body.on_hold);
    const reason = String(body.reason || "").trim();
    const heldBy = body.held_by ? String(body.held_by).trim() : null;

    if (!companyId || !Number.isFinite(userId) || userId <= 0 || !cutoffKey) {
      return NextResponse.json(
        { error: "company_id, user_id, and cutoff_key are required" },
        { status: 400 }
      );
    }

    if (onHold && !reason) {
      return NextResponse.json(
        { error: "Please provide a reason for putting this employee on hold." },
        { status: 400 }
      );
    }

    const company = getCompanyById(companyId);
    if (!company || !company.apiBase) {
      return NextResponse.json({ error: `Company "${companyId}" not found.` }, { status: 404 });
    }

    const settingKey = `payroll_v2_holds_${cutoffKey}`;
    const getHeaders = buildForwardHeaders(req, company, { forceServiceToken: true });
    const jsonHeaders = buildForwardHeaders(req, company, {
      forceServiceToken: true,
      contentType: "application/json",
    });

    // Fetch existing setting row for this cutoff
    const listUrl = joinUrl(
      company.apiBase,
      `/items/general_setting?filter[setting_key][_eq]=${encodeURIComponent(settingKey)}&limit=1`
    );
    const listRes = await fetch(listUrl, {
      method: "GET",
      headers: getHeaders,
      cache: "no-store",
    });
    const listJson = await listRes.json().catch(() => null);
    if (!listRes.ok) {
      return NextResponse.json(
        { error: listJson?.errors?.[0]?.message || `Failed to read holds (${listRes.status})` },
        { status: listRes.status }
      );
    }

    const existingRow = Array.isArray(listJson?.data) ? listJson.data[0] : null;
    let holdMap: Record<string, HoldEntry> = {};
    if (existingRow?.setting_value) {
      try {
        const parsed = JSON.parse(String(existingRow.setting_value));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          holdMap = parsed as Record<string, HoldEntry>;
        }
      } catch {
        holdMap = {};
      }
    }

    const nowIso = new Date().toISOString();
    const userKey = String(userId);
    let updatedEntry: HoldEntry | null = null;

    if (onHold) {
      updatedEntry = {
        reason,
        held_at: nowIso,
        held_by: heldBy,
      };
      holdMap[userKey] = updatedEntry;
    } else {
      delete holdMap[userKey];
    }

    const serialized = JSON.stringify(holdMap);

    if (existingRow?.id != null) {
      const patchRes = await fetch(
        joinUrl(company.apiBase, `/items/general_setting/${existingRow.id}`),
        {
          method: "PATCH",
          headers: jsonHeaders,
          body: JSON.stringify({
            setting_value: serialized,
            updated_at: nowIso,
          }),
        }
      );
      if (!patchRes.ok) {
        const errJson = await patchRes.json().catch(() => null);
        return NextResponse.json(
          { error: errJson?.errors?.[0]?.message || `Failed to update hold (${patchRes.status})` },
          { status: patchRes.status }
        );
      }
    } else {
      const postRes = await fetch(joinUrl(company.apiBase, "/items/general_setting"), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({
          setting_key: settingKey,
          setting_value: serialized,
          created_at: nowIso,
          updated_at: nowIso,
        }),
      });
      if (!postRes.ok) {
        const errJson = await postRes.json().catch(() => null);
        return NextResponse.json(
          { error: errJson?.errors?.[0]?.message || `Failed to save hold (${postRes.status})` },
          { status: postRes.status }
        );
      }
    }

    return NextResponse.json({
      success: true,
      company_id: companyId,
      user_id: userId,
      cutoff_key: cutoffKey,
      on_hold: onHold,
      hold: updatedEntry,
    });
  } catch (err) {
    console.error("Unified Payroll Run V2 Hold POST error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update hold status" },
      { status: 500 }
    );
  }
}
