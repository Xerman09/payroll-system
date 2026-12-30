"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

export function useLogin() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function login(email: string, password: string) {
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const json = await res.json();

      if (!res.ok) {
        if (json.reason === "PASSWORD_MISMATCH" || json.status === "password") {
          toast.error(json.message || "Incorrect password. Please try again.");
        } else if (json.reason === "USER_NOT_FOUND") {
          toast.error(json.message || "Account not found. Please check your email address.");
        } else {
          toast.error(json.message || "Login failed. Please check your credentials.");
        }
        return;
      }

      if (json.status !== "success" || !json.user) {
        toast.error("Login failed. Please check your credentials.");
        return;
      }

      if (json.user_token) {
        sessionStorage.setItem("user_token", json.user_token);
      }
      toast.success("Login successful!");

      const userId = json.user?.user_id;
      const isUnifiedCookie =
        typeof document !== "undefined" &&
        document.cookie.split(";").some((c) => c.trim() === "unified_mode=1");
      const nextParam =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("next")
          : null;
      const resolvedNext =
        nextParam && nextParam.startsWith("/")
          ? nextParam === "/unified/dashboard" && userId
            ? `/unified/dashboard/${userId}`
            : nextParam
          : null;
      const targetPath =
        resolvedNext ??
        (isUnifiedCookie
          ? userId
            ? `/unified/dashboard/${userId}`
            : "/unified/dashboard"
          : "/dashboard");

      setTimeout(() => {
        router.replace(targetPath);
      }, 300);
    } catch {
      toast.error("An error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return { login, loading };
}
