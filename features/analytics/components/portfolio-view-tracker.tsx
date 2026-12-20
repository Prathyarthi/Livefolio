"use client";

import { useEffect, useRef } from "react";
import { getAppOrigin } from "@/lib/domain";

/**
 * Profiles live on `{slug}.{root}` but the session cookie is scoped to the app host,
 * so the beacon goes to the app origin to let signed-in company members be attributed.
 * A text/plain beacon carries same-site cookies without a CORS preflight.
 */
export function PortfolioViewTracker({ slug }: { slug: string }) {
  const tracked = useRef(false);

  useEffect(() => {
    if (tracked.current || !slug) return;
    tracked.current = true;

    const endpoint = `${getAppOrigin()}/api/analytics/view`;
    const body = JSON.stringify({ slug });

    if (new URL(endpoint, window.location.href).origin === window.location.origin) {
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => {});
      return;
    }

    const blob = new Blob([body], { type: "text/plain;charset=UTF-8" });
    if (typeof navigator.sendBeacon === "function" && navigator.sendBeacon(endpoint, blob)) {
      return;
    }
    fetch(endpoint, {
      method: "POST",
      mode: "no-cors",
      credentials: "include",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body,
      keepalive: true,
    }).catch(() => {});
  }, [slug]);

  return null;
}
