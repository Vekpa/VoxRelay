import { cva, type VariantProps } from "class-variance-authority";

export const buttonVariants = cva(
  "inline-flex h-10 items-center justify-center rounded-full px-4 text-sm font-black transition focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-gradient-to-r from-[#315df6] to-[#6847ff] text-white shadow-[0_14px_28px_rgba(49,93,246,0.22)] hover:brightness-110",
        outline: "border border-slate-200 bg-white/86 text-slate-950 shadow-sm hover:border-blue-200 hover:bg-white",
        ghost: "text-slate-700 hover:bg-white hover:text-slate-950",
        destructive: "bg-red-600 text-white shadow-[0_14px_28px_rgba(220,38,38,0.18)] hover:bg-red-700"
      }
    },
    defaultVariants: {
      variant: "default"
    }
  }
);

export type ButtonVariant = VariantProps<typeof buttonVariants>["variant"];

export function buttonClassName(variant?: ButtonVariant) {
  return buttonVariants({ variant });
}
