"use client";

import { useEffect, useRef } from "react";
import { PRESENCE_HEARTBEAT_INTERVAL_MS } from "@/lib/presence";

export function PresenceTracker({ userId }: { userId: string }) {
  const stoppedRef = useRef(false);

  useEffect(() => {
    if (!userId) return;
    stoppedRef.current = false;

    const sendHeartbeat = (status: "online" | "offline", useBeacon = false) => {
      if (stoppedRef.current && status === "online") return;
      const body = JSON.stringify({ status });
      try {
        if (useBeacon && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
          const blob = new Blob([body], { type: "application/json" });
          navigator.sendBeacon("/api/presence/heartbeat", blob);
          return;
        }
      } catch {
        // Fallback to fetch below
      }
      void fetch("/api/presence/heartbeat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: status === "offline",
      }).catch(() => null);
    };

    // Defer initial heartbeat slightly so critical page data loads first without competing for auth RTT.
    let lastOnlineAt = 0;
    const sendHeartbeatThrottled = (status: "online" | "offline", useBeacon = false) => {
      if (status === "online") {
        const now = Date.now();
        if (now - lastOnlineAt < 30_000) return;
        lastOnlineAt = now;
      }
      sendHeartbeat(status, useBeacon);
    };

    const initialTimer = window.setTimeout(() => {
      if (document.visibilityState === "visible") {
        sendHeartbeatThrottled("online");
      }
    }, 1500);

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        sendHeartbeatThrottled("online");
      }
    }, PRESENCE_HEARTBEAT_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        sendHeartbeatThrottled("online");
      }
    };
    const onOnline = () => sendHeartbeatThrottled("online");
    const onPageHide = () => sendHeartbeat("offline", true);

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onPageHide);

    return () => {
      stoppedRef.current = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onPageHide);
    };
  }, [userId]);

  return null;
}
