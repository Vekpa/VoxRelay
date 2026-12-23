"use client";

import { useEffect } from "react";

export function CalendarSmoothScroll({ targetId, scrollKey }: { targetId: string | null; scrollKey: string }) {
  useEffect(() => {
    if (!targetId) return;

    const timeout = window.setTimeout(() => {
      document.getElementById(targetId)?.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    }, 80);

    return () => window.clearTimeout(timeout);
  }, [targetId, scrollKey]);

  return null;
}
