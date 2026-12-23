"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

export function WhatsAppLiveRefresh({ snapshot }: { snapshot: number }) {
  const router = useRouter();
  const dirty = useRef(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    dirty.current = false;
    setEditing(false);
  }, [snapshot]);

  useEffect(() => {
    const onInput = (event: Event) => {
      if (event.target instanceof HTMLElement && event.target.closest("form")) {
        dirty.current = true;
        setEditing(true);
      }
    };
    const timer = window.setInterval(() => {
      const active = document.activeElement;
      if (document.visibilityState !== "visible" || dirty.current ||
          active?.matches("input, textarea, select, [contenteditable=true]")) return;
      router.refresh();
    }, 10000);
    document.addEventListener("input", onInput);
    document.addEventListener("change", onInput);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("input", onInput);
      document.removeEventListener("change", onInput);
    };
  }, [router]);

  return <p className="text-xs text-slate-500" role="status">
    {editing ? "Automatsko osvježavanje pauzirano dok uređujete obrazac." : "Nove poruke provjeravaju se svakih 10 sekundi."}
  </p>;
}
