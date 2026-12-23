"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function ClientWebSocketUrl({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  async function copyUrl() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="grid gap-2 rounded-md border border-slate-200 bg-slate-50 p-3">
      <div className="text-sm font-medium text-slate-700">Infobip WebSocket URL za ovog klijenta</div>
      <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
        <input
          readOnly
          value={url}
          className="h-10 min-w-0 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none"
          onFocus={(event) => event.currentTarget.select()}
        />
        <Button type="button" variant="outline" onClick={copyUrl}>
          {copied ? "Kopirano" : "Copy"}
        </Button>
      </div>
      <p className="text-xs text-slate-500">
        Ovaj URL zalijepi u Infobip WebSocket endpoint config. Nakon što Infobip napravi config, njegov config ID spremi u polje iznad.
      </p>
    </div>
  );
}
