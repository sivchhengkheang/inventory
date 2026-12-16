"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

const CHECK_INTERVAL_MS = 4 * 60 * 1000;
const MIN_CHECK_GAP_MS = 30 * 1000;

/**
 * Quietly refreshes expiring OAuth access tokens while the dashboard is open,
 * preventing mid-session redirects or failed actions when tokens roll over.
 */
export function SessionKeepAlive({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const lastCheckAtRef = useRef(0);
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;

    async function checkAndRefresh(force = false) {
      if (inFlightRef.current) return;
      if (document.visibilityState === "hidden") return;

      const now = Date.now();
      if (!force && now - lastCheckAtRef.current < MIN_CHECK_GAP_MS) {
        return;
      }

      inFlightRef.current = true;
      lastCheckAtRef.current = now;
      try {
        const res = await fetch("/api/auth/refresh", {
          method: "POST",
          credentials: "same-origin",
        });
        if (res.status === 401) {
          const data = (await res.json().catch(() => null)) as {
            sessionEnded?: boolean;
          } | null;
          if (data?.sessionEnded) {
            router.replace("/login");
          }
        }
      } catch {
        // Ignore transient offline/network errors; proxy will retry on next request.
      } finally {
        inFlightRef.current = false;
      }
    }

    const timer = window.setInterval(() => {
      void checkAndRefresh(true);
    }, CHECK_INTERVAL_MS);

    const onResume = () => {
      if (document.visibilityState === "visible") {
        void checkAndRefresh(false);
      }
    };

    window.addEventListener("focus", onResume);
    document.addEventListener("visibilitychange", onResume);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onResume);
      document.removeEventListener("visibilitychange", onResume);
    };
  }, [enabled, router]);

  return null;
}
