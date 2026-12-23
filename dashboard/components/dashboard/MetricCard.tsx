import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function MetricCard({
  label,
  value,
  hint,
  tone = "default"
}: {
  label: string;
  value: number | string;
  hint?: string;
  tone?: "default" | "blue" | "green" | "amber" | "red";
}) {
  const toneClassName = {
    default: "from-white to-slate-50/80",
    blue: "from-blue-50 to-white",
    green: "from-emerald-50 to-white",
    amber: "from-amber-50 to-white",
    red: "from-red-50 to-white"
  }[tone];

  return (
    <Card className={cn("bg-gradient-to-br", toneClassName)}>
      <CardContent className="p-5">
        <div className="text-xs font-black uppercase tracking-[0.12em] text-slate-500">{label}</div>
        <div className="mt-2 text-3xl font-black tracking-tight text-slate-950">{value}</div>
        {hint ? <div className="mt-1 text-xs leading-5 text-slate-500">{hint}</div> : null}
      </CardContent>
    </Card>
  );
}
