import { NextResponse } from "next/server";
import { compare } from "bcryptjs";
import { resolveApiConfig, buildForwardHeaders } from "@/lib/api-helper";
import { SESSION_COOKIE, isHttpsRequest, sessionCookieOptions, sessionSecret, signSession } from "@/lib/session";


export async function POST(req: Request) {
  try {
    const secret = sessionSecret();
    if (!secret) {
      console.error("[Login] JWT_SECRET is not set; sign-in is refused until it is configured for this site.");
      return NextResponse.json(
        { status: "error", message: "Sign-in is not configured on this server." },
        { status: 503 }
      );
    }
    const config = await resolveApiConfig();
    if (!config) {
      return NextResponse.json(
        { status: "error", message: "No enterprise entity selected. Please visit the portal to choose one." },
        { status: 400 }
      );
    }
    const API_BASE = config.apiBase;
    const deptId = config.deptId;
    // ... REST OF THE BODY ...
    const { email, password } = await req.json();

    if (!email || !password) {
      return NextResponse.json(
        { status: "error", message: "Missing credentials" },
        { status: 400 }
      );
    }


    const qs = new URLSearchParams();
    qs.append("limit", "1");
    qs.append("filter[user_email][_eq]", email.trim());
    // Request only the specific fields needed — never use * with a service token
    // as it causes a 500 if any field is outside the token role's permission scope.
    qs.append("fields", [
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
    ].join(","));

    const url = `${API_BASE}/items/user?${qs.toString()}`;

    const res = await fetch(url, {
      cache: "no-store",
      // Use the company/service token — the user collection requires auth.
      headers: buildForwardHeaders(req, config, { forceServiceToken: true }),
    });

    if (!res.ok) {
      const errorText = await res.text().catch(() => "No error details available");
      console.error(`[Login] Backend fetch failed for ${url}. Status: ${res.status}. Error: ${errorText}`);
      return NextResponse.json(
        { status: "error", message: `Backend fetch failed (${res.status})`, details: errorText },
        { status: res.status }
      );
    }

    const json = await res.json();
    const user = json?.data?.[0];

    if (!user) {
      return NextResponse.json(
        { status: "error", reason: "USER_NOT_FOUND", message: "Account not found. Please check your email address." },
        { status: 401 }
      );
    }

    // --- CHECK AUTHORIZATION ---
    // Fetch settings to get checker and approver
    const settingsUrl = `${API_BASE}/items/payroll_settings?limit=1`;
    const settingsRes = await fetch(settingsUrl, {
      cache: "no-store",
      headers: buildForwardHeaders(req, config, { forceServiceToken: true }),
    });
    const settingsData = await settingsRes.json();
    const settings = settingsData?.data?.[0] || {};
    
    const checkerId = Number(settings.checker_id);
    const approverId = Number(settings.approver_id);
    const userId = Number(user.user_id);

    const isHR = String(user.user_department) === String(deptId);
    const isChecker = userId === checkerId;
    const isApprover = userId === approverId;

    if (!isHR && !isChecker && !isApprover) {
      return NextResponse.json(
        { status: "error", message: "Unauthorized. You are not in HR or assigned as a Checker/Approver." },
        { status: 403 }
      );
    }
    // ---------------------------

    let isMatch = false;
    if (user.hash_password) {
      isMatch = await compare(password, user.hash_password);
    } else {
      // Fallback for legacy users whose password is not yet hashed
      isMatch = String(user.user_password) === String(password);
    }

    if (!isMatch) {
      return NextResponse.json(
        { status: "password", reason: "PASSWORD_MISMATCH", message: "Incorrect password. Please try again." },
        { status: 401 }
      );
    }

    // Harden session by picking only safe fields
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

    // Sign into a JWT for tamper-proof transport; the same token is the httpOnly session cookie the server checks
    const token = await signSession({ ...safeUser, company_id: config.id }, secret);

    const response = NextResponse.json({
      status: "success",
      user: safeUser,
      user_token: token,
    });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(isHttpsRequest(req)));
    return response;
  } catch {
    return NextResponse.json(
      { status: "error", message: "Internal server error" },
      { status: 500 }
    );
  }
}
