import { SignJWT, jwtVerify, type JWTPayload } from "jose";

/**
 * The signed-in session, kept in an httpOnly cookie that the browser sends with every same-site request.
 * Signed with JWT_SECRET; there is no fallback secret, so without JWT_SECRET nobody can sign in.
 */
export const SESSION_COOKIE = "payroll_session";
export const SESSION_MINUTES = 15;
/** A session older than this is re-issued for another SESSION_MINUTES (sliding session). */
export const RENEW_AFTER_SECONDS = 5 * 60;

export function sessionSecret(): Uint8Array | null {
  const secret = process.env.JWT_SECRET?.trim();
  return secret ? new TextEncoder().encode(secret) : null;
}

export async function signSession(claims: Record<string, unknown>, secret: Uint8Array): Promise<string> {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MINUTES}m`)
    .sign(secret);
}

export async function verifySession(token: string, secret: Uint8Array): Promise<JWTPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
    return payload;
  } catch {
    return null;
  }
}

export function isHttpsRequest(req: { url: string; headers: { get: (name: string) => string | null } }): boolean {
  return new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
}

export function sessionCookieOptions(secure: boolean) {
  return { httpOnly: true, sameSite: "lax" as const, secure, path: "/", maxAge: SESSION_MINUTES * 60 };
}
