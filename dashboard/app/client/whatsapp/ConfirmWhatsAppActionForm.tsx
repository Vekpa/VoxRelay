"use client";

import { Button } from "@/components/ui/button";
import type { ReactNode } from "react";

export function ConfirmWhatsAppActionForm({
  action,
  label,
  confirmMessage,
  variant = "outline",
  className
}: {
  action: () => Promise<void>;
  label: ReactNode;
  confirmMessage: string;
  variant?: "default" | "outline" | "ghost" | "destructive";
  className?: string;
}) {
  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (!window.confirm(confirmMessage)) event.preventDefault();
      }}
      className={className}
    >
      <Button type="submit" variant={variant}>
        {label}
      </Button>
    </form>
  );
}
