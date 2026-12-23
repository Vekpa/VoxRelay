import { redirect } from "next/navigation";
import type { DashboardSession } from "@/lib/auth";
import { getSession, isOwner } from "@/lib/auth";

export const ADMIN_PERMISSIONS = [
  "OVERVIEW",
  "CALLS",
  "APPOINTMENTS",
  "CLIENTS",
  "USAGE",
  "CALCULATOR",
  "LEADS",
  "OUTREACH",
  "CONTRACTS",
  "PLANS",
  "AUDIT",
  "DOCS"
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export const ADMIN_PERMISSION_LABELS: Record<AdminPermission, string> = {
  OVERVIEW: "Pregled",
  CALLS: "Pozivi za provjeru",
  APPOINTMENTS: "Termini",
  CLIENTS: "Klijenti",
  USAGE: "Korištenje i minute",
  CALCULATOR: "Kalkulator ponude",
  LEADS: "Poruke sa stranice",
  OUTREACH: "Outreach materijali",
  CONTRACTS: "Ugovori",
  PLANS: "Paketi",
  AUDIT: "Audit log",
  DOCS: "Upute"
};

export const DEFAULT_STAFF_PERMISSIONS: AdminPermission[] = ["OVERVIEW", "CALLS", "APPOINTMENTS", "DOCS"];

export function hasAdminPermission(session: DashboardSession | null, permission: AdminPermission) {
  if (!session) return false;
  if (isOwner(session.role)) return true;
  if (session.role !== "ADMIN") return false;
  return (session.permissions || []).includes(permission);
}

export function filterAdminItems<T extends { permission?: AdminPermission }>(
  session: DashboardSession,
  items: readonly T[]
) {
  return items.filter((item) => !item.permission || hasAdminPermission(session, item.permission));
}

export async function requireAdminPermission(permission: AdminPermission) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasAdminPermission(session, permission)) redirect(firstAllowedAdminPath(session));
  return session;
}

export function firstAllowedAdminPath(session: DashboardSession) {
  if (hasAdminPermission(session, "OVERVIEW")) return "/overview";
  if (hasAdminPermission(session, "CALLS")) return "/calls";
  if (hasAdminPermission(session, "APPOINTMENTS")) return "/appointments";
  if (hasAdminPermission(session, "DOCS")) return "/docs";
  return "/login";
}
