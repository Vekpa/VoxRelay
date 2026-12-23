"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, BookOpen, Calculator, Calendar, CalendarDays, Clock, FileText, Gauge, History, Inbox, Map, Scissors, Settings, Shield, Users } from "lucide-react";

const icons = {
  activity: Activity,
  bookOpen: BookOpen,
  calculator: Calculator,
  calendar: Calendar,
  calendarDays: CalendarDays,
  clock: Clock,
  fileText: FileText,
  gauge: Gauge,
  history: History,
  inbox: Inbox,
  map: Map,
  scissors: Scissors,
  settings: Settings,
  shield: Shield,
  users: Users
};

export function SidebarNav({
  items
}: {
  items: ReadonlyArray<{ href: string; label: string; icon: keyof typeof icons }>;
}) {
  const pathname = usePathname();

  return (
    <nav className="grid gap-1.5">
      {items.map((item) => {
        const Icon = icons[item.icon];
        const active = pathname === item.href || (item.href.split("/").length > 2 && pathname.startsWith(`${item.href}/`));
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`group flex min-h-11 items-center gap-3 rounded-2xl border border-transparent px-3 py-2 text-sm font-bold outline-none transition focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white ${
              active
                ? "border-blue-100 bg-gradient-to-r from-[#315df6] to-[#6847ff] text-white shadow-[0_14px_28px_rgba(49,93,246,0.24)]"
                : "text-slate-600 hover:border-slate-100 hover:bg-slate-50 hover:text-slate-950"
            }`}
          >
            <span className={`grid h-8 w-8 place-items-center rounded-xl transition ${active ? "bg-white/16 text-white" : "bg-slate-100 text-slate-500 group-hover:bg-white group-hover:text-blue-700"}`}>
              <Icon className="h-4 w-4" />
            </span>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
