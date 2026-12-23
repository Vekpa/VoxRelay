"use client";

import * as React from "react";
import { useFormStatus } from "react-dom";
import type { VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { buttonVariants } from "./button-variants";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, type, disabled, ...props }: ButtonProps) {
  const { pending } = useFormStatus();
  const wasPending = React.useRef(false);
  const [savedPulse, setSavedPulse] = React.useState(false);
  const isSubmit = type === "submit";

  React.useEffect(() => {
    if (pending) {
      wasPending.current = true;
      setSavedPulse(false);
      return;
    }

    if (!pending && wasPending.current) {
      wasPending.current = false;
      setSavedPulse(true);
      const timeout = window.setTimeout(() => setSavedPulse(false), 950);
      return () => window.clearTimeout(timeout);
    }
  }, [pending]);

  return (
    <button
      className={cn(buttonVariants({ variant }), isSubmit && savedPulse && "save-success-pulse", className)}
      type={type}
      disabled={disabled || (isSubmit && pending)}
      aria-busy={isSubmit && pending ? "true" : undefined}
      {...props}
    />
  );
}
