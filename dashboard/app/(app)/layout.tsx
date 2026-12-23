import Image from "next/image";
import { redirect } from "next/navigation";
import { getSession, isOwner, isPlatformAdmin } from "@/lib/auth";
import { filterAdminItems, firstAllowedAdminPath, type AdminPermission } from "@/lib/permissions";
import { buttonClassName } from "@/components/ui/button-variants";
import { SidebarNav } from "@/components/SidebarNav";
import { logoutAction } from "./actions";

const navItems: ReadonlyArray<{ href: string; label: string; icon: any; permission: AdminPermission }> = [
  { href: "/overview", label: "Pregled", icon: "gauge", permission: "OVERVIEW" },
  { href: "/clients", label: "Klijenti", icon: "users", permission: "CLIENTS" },
  { href: "/messages", label: "Poruke", icon: "inbox", permission: "LEADS" },
  { href: "/calls", label: "Pozivi", icon: "history", permission: "CALLS" },
  { href: "/appointments", label: "Termini", icon: "calendarDays", permission: "APPOINTMENTS" },
  { href: "/calculator", label: "Kalkulator", icon: "calculator", permission: "CALCULATOR" },
  { href: "/plans", label: "Paketi", icon: "settings", permission: "PLANS" }
] as const;

const ownerNavItems = [
  ...navItems,
  { href: "/admins", label: "Admini", icon: "shield" }
] as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!isPlatformAdmin(session.role)) redirect("/client");
  if (session.role === "ADMIN" && !filterAdminItems(session, navItems).length) redirect(firstAllowedAdminPath(session));
  const visibleNavItems = isOwner(session.role) ? ownerNavItems : filterAdminItems(session, navItems);

  return (
    <div className="min-h-screen bg-[#f5f7ff] text-slate-950">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_18%_0%,rgba(49,93,246,0.10),transparent_28%),radial-gradient(circle_at_92%_8%,rgba(95,227,255,0.16),transparent_22%)]" />

      <header className="sticky top-0 z-20 border-b border-white/80 bg-[#f8faff]/88 backdrop-blur-xl">
        <div className="relative mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-2xl border border-white bg-white shadow-[0_14px_34px_rgba(15,23,42,0.08)]">
              <Image src="/voxrelay-mark-brand.svg" alt="" width={28} height={28} />
            </div>
            <div className="min-w-0">
              <div className="text-lg font-black tracking-tight text-slate-950">VoxRelay</div>
              <div className="text-xs font-semibold text-slate-500">Admin dashboard</div>
            </div>
          </div>
          <form action={logoutAction}>
            <button className={buttonClassName("outline")} type="submit">
              Odjava
            </button>
          </form>
        </div>
      </header>

      <div className="relative mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 md:grid-cols-[248px_minmax(0,1fr)]">
        <aside className="h-fit rounded-[28px] border border-white bg-white/88 p-3 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur-xl">
          <div className="mb-3 rounded-2xl bg-gradient-to-br from-slate-950 to-[#24305c] p-4 text-white">
            <div className="text-sm font-black">Radni prostor</div>
            <div className="mt-1 text-xs leading-5 text-white/64">Klijenti, poruke i operativa na jednom mjestu.</div>
          </div>
          <SidebarNav items={visibleNavItems} />
        </aside>
        <main className="min-w-0 pb-10">{children}</main>
      </div>
    </div>
  );
}
