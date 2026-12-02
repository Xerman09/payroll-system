import { NextResponse } from "next/server";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";

/** Ends the server-side session by clearing the session cookie. */
export async function POST() {
  const response = NextResponse.json({ status: "success" });
  response.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(false), maxAge: 0 });
  return response;
}
