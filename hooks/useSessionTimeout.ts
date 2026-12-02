"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function useSessionTimeout(minutes: number) {
  const router = useRouter();

  useEffect(() => {
    let timeout: NodeJS.Timeout;

    const resetTimer = () => {
      if (timeout) clearTimeout(timeout);
      timeout = setTimeout(() => {
        sessionStorage.removeItem("user"); // <-- sessionStorage now
        void fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined); // clears the server session cookie
        router.replace("/auth/login");
      }, minutes * 60 * 1000);
    };

    window.addEventListener("mousemove", resetTimer);
    window.addEventListener("keydown", resetTimer);
    window.addEventListener("click", resetTimer);
    resetTimer(); // initial

    return () => {
      if (timeout) clearTimeout(timeout);
      window.removeEventListener("mousemove", resetTimer);
      window.removeEventListener("keydown", resetTimer);
      window.removeEventListener("click", resetTimer);
    };
  }, [minutes, router]);
}
