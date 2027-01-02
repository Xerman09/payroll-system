import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { signJWT } from "@/lib/auth";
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

async function tryAuthenticateAgainstCompany(
  req: Request,
  config: CompanyConfig,
  email: string,
  password: string
) {
  const qs = new URLSearchParams();
  qs.append("limit", "1");
  qs.append("filter[user_email][_eq]", email.trim());
  qs.append("fields", USER_FIELDS);

  const url = `${config.apiBase}/items/user?${qs.toString()}`;
  const headers = buildForwardHeaders(req, config, { forceServiceToken: true });

  const res = await fetch(url, {
    cache: "no-store",
    headers,
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const errorText = await res.text().catch(() => "No error details available");
    console.error(`[Login] Backend fetch failed for ${url}. Status: ${res.status}. Error: ${errorText}`);
    return {
      outcome: "BACKEND_ERROR" as const,
      status: res.status,
      message: `Backend fetch failed (${res.status})`,
      details: errorText,
    };
  }

  const json = await res.json();
  const user = json?.data?.[0];

  if (!user) {
    return { outcome: "USER_NOT_FOUND" as const };
  }

  // Check authorization (HR, Checker, or Approver)
  const settingsUrl = `${config.apiBase}/items/payroll_settings?limit=1`;
  const settingsRes = await fetch(settingsUrl, {
    cache: "no-store",
    headers,
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  const settingsData = settingsRes?.ok ? await settingsRes.json().catch(() => null) : null;
  const settings = settingsData?.data?.[0] || {};

  const checkerId = Number(settings.checker_id);
  const approverId = Number(settings.approver_id);
  const userId = Number(user.user_id);

  const isHR = String(user.user_department) === String(config.deptId);
  const isChecker = userId === checkerId;
  const isApprover = userId === approverId;

  if (!isHR && !isChecker && !isApprover) {
    return {
      outcome: "UNAUTHORIZED" as const,
      message: "Unauthorized. You are not in HR or assigned as a Checker/Approver.",
    };
  }

  let isMatch = false;
  if (user.hash_password) {
    isMatch = await compare(password, user.hash_password);
  } else {
    isMatch = String(user.user_password) === String(password);
  }

  if (!isMatch) {
    return {
      outcome: "PASSWORD_MISMATCH" as const,
      message: "Incorrect password. Please try again.",
    };
  }

  const safeUser = {
    user_id: user.user_id,
    user_fname: user.user_fname,
    user_lname: user.user_lname,
    user_mname: user.user_mname,
    user_email: user.user_email,
    role: user.role,
    user_department: user.user_department,
    user_position: user.user_position,
    user_image: user.user_image,
    isHR,
    isChecker,
    isApprover,
  };

  return {
    outcome: "SUCCESS" as const,
    company: config,
    safeUser,
  };
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const isUnifiedMode = cookieStore.get("unified_mode")?.value === "1";
    const selectedConfig = await resolveApiConfig();

    if (!isUnifiedMode && !selectedConfig) {
      return NextResponse.json(
        { status: "error", message: "No enterprise entity selected. Please visit the portal to choose one." },
        { status: 400 }
      );
    }

    const { email, password } = await req.json();

    if (!email || !password) {
      return NextResponse.json(
        { status: "error", message: "Missing credentials" },
        { status: 400 }
      );
    }

    // Single-company mode: authenticate strictly against selected company
    if (!isUnifiedMode && selectedConfig) {
      const attempt = await tryAuthenticateAgainstCompany(req, selectedConfig, email, password);

      if (attempt.outcome === "SUCCESS") {
        const token = await signJWT(attempt.safeUser);
        return NextResponse.json({
          status: "success",
          user: attempt.safeUser,
          user_token: token,
        });
      }
      if (attempt.outcome === "USER_NOT_FOUND") {
        return NextResponse.json(
          { status: "error", reason: "USER_NOT_FOUND", message: "Account not found. Please check your email address." },
          { status: 401 }
        );
      }
      if (attempt.outcome === "UNAUTHORIZED") {
        return NextResponse.json(
          { status: "error", message: attempt.message },
          { status: 403 }
        );
      }
      if (attempt.outcome === "PASSWORD_MISMATCH") {
        return NextResponse.json(
          { status: "password", reason: "PASSWORD_MISMATCH", message: attempt.message },
          { status: 401 }
        );
      }
      return NextResponse.json(
        { status: "error", message: attempt.message, details: attempt.details },
        { status: attempt.status }
      );
    }

    // Unified Workspace mode: authenticate across configured companies (selected company first, then all others)
    const candidateCompanies: CompanyConfig[] = [];
    if (selectedConfig?.apiBase) {
      candidateCompanies.push(selectedConfig);
    }
    for (const c of COMPANIES) {
      if (c.apiBase && !candidateCompanies.some((existing) => existing.id === c.id)) {
        candidateCompanies.push(c);
      }
    }

    if (candidateCompanies.length === 0) {
      return NextResponse.json(
        { status: "error", message: "No enterprise entities configured." },
        { status: 400 }
      );
    }

    const attempts = await Promise.all(
      candidateCompanies.map((company) =>
        tryAuthenticateAgainstCompany(req, company, email, password).catch(() => ({
          outcome: "BACKEND_ERROR" as const,
          status: 503,
          message: "Database unreachable",
          details: undefined,
        }))
      )
    );

    const successAttempt = attempts.find((a) => a.outcome === "SUCCESS");
    if (successAttempt && successAttempt.outcome === "SUCCESS") {
      const token = await signJWT(successAttempt.safeUser);
      const response = NextResponse.json({
        status: "success",
        user: successAttempt.safeUser,
        user_token: token,
      });
      response.cookies.set("selected_company_id", successAttempt.company.id, {
        path: "/",
        maxAge: 24 * 60 * 60,
      });
      return response;
    }

    const passwordMismatch = attempts.find((a) => a.outcome === "PASSWORD_MISMATCH");
    if (passwordMismatch && passwordMismatch.outcome === "PASSWORD_MISMATCH") {
      return NextResponse.json(
        { status: "password", reason: "PASSWORD_MISMATCH", message: passwordMismatch.message },
        { status: 401 }
      );
    }

    const unauthorized = attempts.find((a) => a.outcome === "UNAUTHORIZED");
    if (unauthorized && unauthorized.outcome === "UNAUTHORIZED") {
      return NextResponse.json(
        { status: "error", message: unauthorized.message },
        { status: 403 }
      );
    }

    const anyFoundOrChecked = attempts.some((a) => a.outcome === "USER_NOT_FOUND");
    if (anyFoundOrChecked) {
      return NextResponse.json(
        { status: "error", reason: "USER_NOT_FOUND", message: "Account not found. Please check your email address." },
        { status: 401 }
      );
    }

    return NextResponse.json(
      { status: "error", message: "Unable to reach any authentication server. Please try again." },
      { status: 503 }
    );
  } catch {
    return NextResponse.json(
      { status: "error", message: "Internal server error" },
      { status: 500 }
    );
  }
}
