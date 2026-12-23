import support from "./whatsapp/support.module.css";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { buttonClassName } from "@/components/ui/button-variants";
import { SidebarNav } from "@/components/SidebarNav";
import { logoutAction } from "../(app)/actions";

const appointmentNavItems = [
  { href: "/client", label: "Pregled", icon: "gauge" },
  { href: "/client/calendar", label: "Kalendar", icon: "calendar" },
  { href: "/client/appointments", label: "Termini", icon: "calendarDays" },
  { href: "/client/services", label: "Usluge", icon: "scissors" },
  { href: "/client/availability", label: "Radno vrijeme", icon: "clock" },
  { href: "/client/calls", label: "Pozivi", icon: "history" },
  { href: "/client/settings", label: "Postavke", icon: "settings" }
] as const;

const restaurantNavItems = [
  { href: "/client", label: "Pregled restorana", icon: "gauge" },
  { href: "/client/floor-plan", label: "Editor tlocrta", icon: "map" },
  { href: "/client/availability", label: "Radno vrijeme", icon: "clock" },
  { href: "/client/calls", label: "Pozivi", icon: "history" },
  { href: "/client/settings", label: "Postavke", icon: "settings" }
] as const;

const intakeNavItems = [
  { href: "/client", label: "Pregled", icon: "gauge" },
  { href: "/client/intake", label: "Telefonski upiti", icon: "inbox" },
  { href: "/client/calls", label: "Svi pozivi", icon: "history" },
  { href: "/client/services", label: "Kategorije upita", icon: "scissors" },
  { href: "/client/availability", label: "Radno vrijeme", icon: "clock" },
  { href: "/client/settings", label: "Postavke", icon: "settings" }
] as const;

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "CLIENT") redirect("/overview");
  if (!session.clientId) redirect("/login");

  const client = await prisma.client.findUnique({
    where: { id: session.clientId },
    select: { businessName: true, isActive: true, productType: true }
  });
  if (!client || !client.isActive) redirect("/login");

  if (client.productType === "WHATSAPP_SUPPORT") {
    return <div className={support.shell}><header className={support.header}><div className={support.brand}><span className={support.mark}>V</span><div><strong>{client.businessName}</strong><div><small>Podrška gostima</small></div></div></div><form action={logoutAction}><button className={support.secondary}>Odjava</button></form></header><main>{children}</main></div>;
  }

  const navItems = client.productType === "RESTAURANT_RECEPTIONIST"
    ? restaurantNavItems
      : client.productType === "INTAKE_RECEPTIONIST"
      ? intakeNavItems
      : appointmentNavItems;
  const contentWidth = client.productType === "RESTAURANT_RECEPTIONIST"
    ? "max-w-[1720px]"
    : "max-w-7xl";
  const portalSubtitle = client.productType === "INTAKE_RECEPTIONIST"
    ? "Klijentski portal za telefonsko zaprimanje upita"
    : client.productType === "RESTAURANT_RECEPTIONIST"
      ? "Klijentski portal za restoranske rezervacije"
      : "Klijentski portal za termine i pozive";
  const isWhatsAppSupport = false;

  return (
    <div className={`min-h-screen ${isWhatsAppSupport ? "bg-[#f4f7fd]" : ""}`}>
      <header className={`sticky top-0 z-20 backdrop-blur ${isWhatsAppSupport ? "border-b border-white/80 bg-white/80" : "border-b border-slate-200/80 bg-white/90"}`}>
        <div className={`mx-auto flex items-center justify-between gap-4 px-4 py-3 sm:px-6 ${contentWidth}`}>
          <div className="min-w-0">
            <div className="truncate text-lg font-bold tracking-tight text-slate-950">{client.businessName}</div>
            <div className="text-xs font-medium text-slate-500">{portalSubtitle}</div>
          </div>
          <form action={logoutAction}>
            <button className={buttonClassName("outline")} type="submit">
              Odjava
            </button>
          </form>
        </div>
      </header>
      <div className={`mx-auto grid grid-cols-1 gap-5 px-4 py-5 sm:px-6 ${isWhatsAppSupport ? "md:grid-cols-[250px_minmax(0,1fr)]" : "md:grid-cols-[232px_minmax(0,1fr)]"} ${contentWidth}`}>
        <aside className={`h-fit p-2 ${isWhatsAppSupport ? "rounded-[26px] border border-white bg-white/95 shadow-[0_18px_50px_rgba(15,23,42,0.07)]" : "rounded-lg border border-slate-200/80 bg-white/90 shadow-sm shadow-slate-200/60"}`}>
          <SidebarNav items={navItems} />
        </aside>
        <main className="min-w-0 pb-10">{children}</main>
      </div>
    </div>
  );
}
