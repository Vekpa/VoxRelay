"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function DeleteAdminForm({
  action,
  username
}: {
  action: () => Promise<void>;
  username: string;
}) {
  const [confirming, setConfirming] = useState(false);

  if (confirming) {
    return (
      <form action={action} className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-red-700">Obrisati {username}?</span>
        <Button className="h-8 px-3" type="submit" variant="destructive">
          Potvrdi
        </Button>
        <Button className="h-8 px-3" type="button" variant="outline" onClick={() => setConfirming(false)}>
          Odustani
        </Button>
      </form>
    );
  }

  return (
    <Button className="h-8 px-3" type="button" variant="outline" onClick={() => setConfirming(true)}>
      Obriši
    </Button>
  );
}
