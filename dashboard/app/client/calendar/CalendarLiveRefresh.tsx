"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

const DEFAULT_INTERVAL_MS = 20000;

export function CalendarLiveRefresh({ intervalMs = DEFAULT_INTERVAL_MS }: { intervalMs?: number }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);

  useEffect(() => {
    const refreshCalendar = () => {
      if (document.visibilityState !== "visible") return;
      if (isUserEditingForm()) return;

      startTransition(() => {
        router.refresh();
        setLastUpdatedAt(new Date());
      });
    };

    const timer = window.setInterval(refreshCalendar, intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs, router]);

  return (
    <div className="flex items-center gap-2 text-xs text-slate-500" aria-live="polite">
      <span className={`h-2 w-2 rounded-full ${isPending ? "bg-blue-500" : "bg-emerald-500"}`} />
      <span>
        Kalendar se osvježava automatski
        {lastUpdatedAt ? `, zadnje ${formatTime(lastUpdatedAt)}` : ""}
      </span>
    </div>
  );
}

function isUserEditingForm() {
  const activeElement = document.activeElement;
  if (!activeElement) return false;

  if (
    activeElement instanceof HTMLInputElement ||
    activeElement instanceof HTMLTextAreaElement ||
    activeElement instanceof HTMLSelectElement
  ) {
    return true;
  }

  if (activeElement instanceof HTMLElement && activeElement.isContentEditable) {
    return true;
  }

  return false;
}

function formatTime(date: Date) {
  return new Intl.DateTimeFormat("hr-HR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(date);
}
