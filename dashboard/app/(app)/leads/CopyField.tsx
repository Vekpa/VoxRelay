"use client";

import { useState } from "react";

type CopyFieldProps = {
  title: string;
  value: string;
  rows?: number;
  compact?: boolean;
};

export function CopyField({ title, value, rows = 8, compact = false }: CopyFieldProps) {
  const [copied, setCopied] = useState(false);

  async function copyValue() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  }

  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      <span className="flex items-center justify-between gap-3">
        {title}
        <button
          type="button"
          onClick={copyValue}
          className={`rounded-md border px-3 py-1 text-xs font-semibold transition ${
            copied
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          {copied ? "Kopirano" : "Kopiraj"}
        </button>
      </span>
      {compact ? (
        <input
          readOnly
          value={value}
          className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800"
        />
      ) : (
        <textarea
          readOnly
          value={value}
          rows={rows}
          className="min-h-36 resize-y rounded-md border border-slate-200 bg-white p-3 text-sm leading-6 text-slate-800"
        />
      )}
    </label>
  );
}
