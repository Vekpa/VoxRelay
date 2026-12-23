"use client";

import { Button } from "@/components/ui/button";

export function ConfirmSubmitButton({
  message,
  children,
  variant = "destructive",
  className
}: {
  message: string;
  children: React.ReactNode;
  variant?: "default" | "outline" | "ghost" | "destructive";
  className?: string;
}) {
  return (
    <Button
      type="submit"
      variant={variant}
      className={className}
      onClick={(event) => {
        if (!window.confirm(message)) {
          event.preventDefault();
        }
      }}
    >
      {children}
    </Button>
  );
}
