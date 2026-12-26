import { NextResponse } from "next/server";
import { compare, hash } from "bcryptjs";
import { resolveApiConfig, buildForwardHeaders } from "@/lib/api-helper";
import { COMPANIES, type CompanyConfig } from "@/lib/companies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const USER_FIELDS = "user_id,user_email,user_password,hash_password";

type DirectusUserRecord = {
  user_id?: number;
  user_email?: string;
  user_password?: string;
  hash_password?: string;
};

async function findUserInEntity(
  req: Request,
  company: CompanyConfig,
  filterKey: "user_email" | "user_id",
  filterValue: string
): Promise<{ company: CompanyConfig; user: DirectusUserRecord } | null> {
  const qs = new URLSearchParams();
  qs.append("limit", "1");
  qs.append(`filter[${filterKey}][_eq]`, filterValue);
  qs.append("fields", USER_FIELDS);

  const base = String(company.apiBase || "").replace(/\/+$/, "");
  if (!base) return null;

  try {
    const res = await fetch(`${base}/items/user?${qs.toString()}`, {
      cache: "no-store",
      headers: buildForwardHeaders(req, company, { forceServiceToken: true }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    const user = json?.data?.[0];
    return user ? { company, user } : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  try {
    const config = await resolveApiConfig();
    if (!config) {
      return NextResponse.json(
        { error: "No enterprise entity selected." },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => null);
    const userId = body?.userId;
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const currentPassword = String(body?.currentPassword ?? "");
    const newPassword = String(body?.newPassword ?? "");

    if ((!userId && !email) || !currentPassword || !newPassword) {
      return NextResponse.json(
        { error: "Current password and new password are required." },
        { status: 400 }
      );
    }

    if (newPassword.length < 6) {
      return NextResponse.json(
        { error: "New password must be at least 6 characters long." },
        { status: 400 }
      );
    }

    if (currentPassword === newPassword) {
      return NextResponse.json(
        { error: "New password must be different from your current password." },
        { status: 400 }
      );
    }

    // 1. Locate user by email (preferred) or user_id in active entity
    let match = email
      ? await findUserInEntity(req, config, "user_email", email)
      : null;

    if (!match && userId) {
      match = await findUserInEntity(req, config, "user_id", String(userId));
    }

    // 2. Fallback across other configured companies if using Unified Workspace
    if (!match && email) {
      const others = COMPANIES.filter(
        (c) => Boolean(c.apiBase) && !c.hidden && c.id !== config.id
      );
      const results = await Promise.all(
        others.map((c) => findUserInEntity(req, c, "user_email", email))
      );
      match = results.find(Boolean) ?? null;
    }

    if (!match || !match.user.user_id) {
      return NextResponse.json(
        { error: "Account not found." },
        { status: 404 }
      );
    }

    const { company: targetCompany, user } = match;

    // 3. Verify current password
    let isMatch = false;
    if (user.hash_password) {
      isMatch = await compare(currentPassword, user.hash_password);
    } else if (user.user_password != null) {
      isMatch = String(user.user_password) === currentPassword;
    }

    if (!isMatch) {
      return NextResponse.json(
        { error: "Current password is incorrect." },
        { status: 401 }
      );
    }

    // 4. Hash and update password in Directus
    const hashedPassword = await hash(newPassword, 10);
    const base = String(targetCompany.apiBase).replace(/\/+$/, "");

    const patchRes = await fetch(`${base}/items/user/${user.user_id}`, {
      method: "PATCH",
      headers: buildForwardHeaders(req, targetCompany, {
        forceServiceToken: true,
        contentType: "application/json",
      }),
      body: JSON.stringify({
        hash_password: hashedPassword,
      }),
      cache: "no-store",
    });

    const patchJson = await patchRes.json().catch(() => null);
    if (!patchRes.ok) {
      const msg =
        patchJson?.errors?.[0]?.message ||
        `Failed to update password (${patchRes.status})`;
      return NextResponse.json({ error: msg }, { status: patchRes.status });
    }

    return NextResponse.json({
      success: true,
      message: "Password updated successfully.",
      companyName: targetCompany.name,
    });
  } catch (err: unknown) {
    console.error("[ChangePassword] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to change password" },
      { status: 500 }
    );
  }
}
