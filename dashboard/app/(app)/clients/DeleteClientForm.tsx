"use client";

import { Button } from "@/components/ui/button";

export function DeleteClientForm({
  action,
  businessName
}: {
  action: () => Promise<void>;
  businessName: string;
}) {
  return (
    <form
      action={action}
      onSubmit={(event) => {
        const confirmed = window.confirm(
          `Jeste li sigurni da želite obrisati klijenta "${businessName}"? Ova radnja se ne može poništiti.`
        );
        if (!confirmed) event.preventDefault();
      }}
      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 p-4"
    >
      <div>
        <p className="text-sm font-semibold text-red-950">Obriši klijenta</p>
        <p className="text-sm text-red-700">
          Briše konfiguraciju, usluge, radno vrijeme i termine. Call logovi ostaju sačuvani.
        </p>
      </div>
      <Button type="submit" variant="destructive">
        Obriši klijenta
      </Button>
    </form>
  );
}
