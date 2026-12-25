import { NextResponse } from "next/server";
import { compare } from "bcryptjs";
import { resolveApiConfig, buildForwardHeaders } from "@/lib/api-helper";
import { COMPANIES, type CompanyConfig } from "@/lib/companies";

const USER_FIELDS = [
  "user_id",
  "user_fname",
  "user_mname",
  "user_lname",
  "user_email",
  "user_password",
  "hash_password",
  "role",
  "user_department",
  "user_position",
  "user_image",
].join(",");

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
): Promise<DirectusUserRecord | null> {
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
    return json?.data?.[0] ?? null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  try {
    const config = await resolveApiConfig();
    if (!config) {
      return NextResponse.json(
        { status: "error", message: "No enterprise entity selected." },
        { status: 400 }
      );
    }

    const { userId, email, password } = await req.json();

    if ((!userId && !email) || !password) {
      return NextResponse.json(
        { status: "error", message: "Missing credentials" },
        { status: 400 }
      );
    }

    const cleanEmail = typeof email === "string" ? email.trim() : "";

    // 1. Prefer email lookup in the active entity (safe across Unified company switches)
    let user: DirectusUserRecord | null = null;
    if (cleanEmail) {
      user = await findUserInEntity(req, config, "user_email", cleanEmail);
    }

    // 2. Fallback to user_id in the active entity
    if (!user && userId) {
      user = await findUserInEntity(req, config, "user_id", String(userId));
    }

    // 3. Cross-entity fallback for Unified Workspace: locate the user's account by email
    //    in any other configured company if they don't have a duplicate account in the target DB
    if (!user && cleanEmail) {
      const otherCompanies = COMPANIES.filter(
        (c) => Boolean(c.apiBase) && !c.hidden && c.id !== config.id
      );
      const matches = await Promise.all(
        otherCompanies.map((c) => findUserInEntity(req, c, "user_email", cleanEmail))
      );
      user = matches.find(Boolean) ?? null;
    }

    if (!user) {
      return NextResponse.json(
        { status: "error", message: "User record not found" },
        { status: 401 }
      );
    }

    let isMatch = false;
    if (user.hash_password) {
      isMatch = await compare(password, user.hash_password);
    } else {
      isMatch = String(user.user_password) === String(password);
    }

    if (!isMatch) {
      return NextResponse.json(
        { status: "error", message: "Incorrect password" },
        { status: 401 }
      );
    }

    return NextResponse.json({
      status: "success",
      message: "Password verified",
    });
  } catch (error) {
    console.error("[VerifyPassword] Error:", error);
    return NextResponse.json(
      { status: "error", message: "Internal server error" },
      { status: 500 }
    );
  }
}
