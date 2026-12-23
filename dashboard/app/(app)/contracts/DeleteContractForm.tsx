"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DeleteContractForm({
  action,
  contractNumber,
  clientName
}: {
  action: () => Promise<void>;
  contractNumber: string;
  clientName: string;
}) {
  return (
    <form
      action={action}
      onSubmit={(event) => {
        const confirmed = window.confirm(
          `Jeste li sigurni da želite trajno obrisati ugovor ${contractNumber} za klijenta "${clientName}"?\n\nOva radnja ne može se poništiti.`
        );
        if (!confirmed) event.preventDefault();
      }}
      className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 p-4"
    >
      <div>
        <p className="font-semibold text-red-950">Obriši ugovor</p>
        <p className="mt-1 text-sm text-red-700">
          Briše se samo ovaj zapis ugovora. Klijent, pozivi, termini i paket ostaju sačuvani.
        </p>
      </div>
      <Button type="submit" variant="destructive" className="gap-2">
        <Trash2 className="h-4 w-4" />
        Obriši ugovor
      </Button>
    </form>
  );
}
