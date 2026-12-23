"use client";

import { Button } from "@/components/ui/button";

export function ConfirmActionForm({
  action,
  confirmMessage,
  label,
  variant = "outline",
  className
}: {
  action: () => Promise<void>;
  confirmMessage: string;
  label: string;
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
