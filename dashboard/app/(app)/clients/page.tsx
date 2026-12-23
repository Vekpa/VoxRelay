import { prisma } from "@/lib/db";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { buttonClassName } from "@/components/ui/button-variants";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { updateClientStatusAction } from "./actions";
import { requireAdminPermission } from "@/lib/permissions";

export const dynamic = "force-dynamic";

const statusOrder = ["SETUP", "READY_FOR_TEST", "PILOT_ACTIVE", "ACTIVE", "PAUSED"];

export default async function ClientsPage({
  searchParams
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireAdminPermission("CLIENTS");
  const params = await searchParams;
  const selectedStatus = statusOrder.includes(params.status || "") ? params.status : "";

  const clients: any[] = await prisma.client.findMany({
    where: selectedStatus ? { status: selectedStatus as any } : undefined,
    orderBy: { createdAt: "desc" },
    include: {
      services: true,
      availabilityRules: true,
      restaurantSettings: true,
      diningAreas: true,
      users: {
        where: { role: "CLIENT" },
        select: { id: true, username: true }
      },
      _count: {
        select: {
          calls: true,
          appointments: true,
          restaurantTables: true,
          restaurantReservations: true,
          guestConversations: true,
          guestKnowledgeItems: true
        }
      }
    }
  });

  const allStatusCounts = await prisma.client.groupBy({
    by: ["status"],
    _count: { status: true }
  });
  const statusCounts = Object.fromEntries(allStatusCounts.map((item) => [item.status, item._count.status]));
  const totalClients = allStatusCounts.reduce((sum, item) => sum + item._count.status, 0);

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Admin"
        title="Klijenti"
        description="Onboarding, statusi i konfiguracije AI recepcionara za klinike, salone i uslužne firme."
        actions={
          <Link href="/clients/new" className={buttonClassName()}>
            Dodaj klijenta
          </Link>
        }
      />

      <div className="grid gap-3 md:grid-cols-6">
        <StatusFilterCard href="/clients" active={!selectedStatus} label="Svi" count={totalClients} />
        {statusOrder.map((status) => (
          <StatusFilterCard
            key={status}
            href={`/clients?status=${status}`}
            active={selectedStatus === status}
            label={clientStatusLabel(status)}
            count={statusCounts[status] || 0}
            tone={clientStatusTone(status)}
          />
        ))}
      </div>

      <div className="grid gap-4">
        {clients.map((client: any) => {
          const progress = onboardingProgress(client);
          const statusMeta = clientStatusMeta(client.status);
          const updateStatus = updateClientStatusAction.bind(null, client.id);

          return (
            <Card key={client.id} className={client.status === "PAUSED" ? "border-slate-300 bg-slate-50" : undefined}>
              <CardHeader>
                <div className="flex flex-wrap justify-between gap-3">
                  <div>
                    <CardTitle>
                      <Link href={`/clients/${client.id}`} className="hover:underline">
                        {client.businessName}
                      </Link>
                    </CardTitle>
                    <p className="mt-1 text-sm text-slate-500">{client.phoneNumber}</p>
                    <div className="mt-2">
                      <StatusBadge tone="blue">{clientProductLabel(client.productType)}</StatusBadge>
                    </div>
                  </div>
                  <div className="grid gap-2 sm:min-w-[220px]">
                    <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
                    <form action={updateStatus} className="flex gap-2">
                      <select
                        name="status"
                        defaultValue={client.status}
                        className="h-9 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-800"
                        aria-label={`Status za ${client.businessName}`}
                      >
                        {statusOrder.map((status) => (
                          <option key={status} value={status}>
                            {clientStatusLabel(status)}
                          </option>
                        ))}
                      </select>
                      <Button type="submit" variant="outline" className="h-9 px-3 text-xs">
                        Spremi
                      </Button>
                    </form>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="grid gap-4 text-sm text-slate-600">
                <div className="grid gap-3 md:grid-cols-[1fr_220px]">
                  <div className="grid gap-2">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-semibold text-slate-700">Onboarding napredak</span>
                      <span className="text-xs font-semibold text-slate-500">{progress.done}/{progress.total}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full ${progressBarClass(progress.percent)}`} style={{ width: `${progress.percent}%` }} />
                    </div>
                    <p className="text-xs text-slate-500">{nextOnboardingStep(client)}</p>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-white p-3">
                    <div className="font-semibold text-slate-950">Brzi pregled</div>
                    <div className="mt-1 text-xs text-slate-500">
                      {client._count.calls} poziva |{" "}
                      {client.productType === "RESTAURANT_RECEPTIONIST"
                        ? `${client._count.restaurantReservations} rezervacija`
                        : client.productType === "WHATSAPP_SUPPORT"
                          ? `${client._count.guestConversations} WhatsApp razgovora`
                        : client.productType === "INTAKE_RECEPTIONIST"
                          ? `${client._count.calls} upita`
                          : `${client._count.appointments} termina`}
                    </div>
                  </div>
                </div>

                <div className="grid gap-2 md:grid-cols-2">
                  <div>Glas: <span className="font-medium text-slate-950">{client.voice}</span></div>
                  <div>Portal: <span className="font-medium text-slate-950">{client.users[0]?.username || "nije kreiran"}</span></div>
                  <div>
                    {client.productType === "RESTAURANT_RECEPTIONIST"
                      ? `Prostor: ${client.diningAreas.length} zona, ${client._count.restaurantTables} stolova`
                      : client.productType === "WHATSAPP_SUPPORT"
                        ? `Baza znanja: ${client._count.guestKnowledgeItems} zapisa`
                      : client.productType === "INTAKE_RECEPTIONIST"
                        ? `Kategorije: ${client.services.map((service: any) => `${service.name} (${service.durationMinutes}m)`).join(", ") || "-"}`
                        : `Usluge: ${client.services.map((service: any) => `${service.name} (${service.durationMinutes}m)`).join(", ") || "-"}`}
                  </div>
                  <div>Radno vrijeme: {client.availabilityRules.filter((rule: any) => rule.isActive).length} aktivnih pravila</div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link href={`/clients/${client.id}`} className="text-sm font-semibold text-slate-950 hover:underline">
                    Otvori onboarding i konfiguraciju
                  </Link>
                  {client.status !== "ACTIVE" && progress.percent === 100 ? (
                    <StatusBadge tone="green">Spreman za aktivaciju</StatusBadge>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          );
        })}
        {!clients.length ? (
          <Card>
            <CardContent>
              <EmptyState title="Nema klijenata za odabrani status" description="Promijeni filter ili dodaj novog klijenta za onboarding." />
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function StatusFilterCard({
  href,
  active,
  label,
  count,
  tone = "slate"
}: {
  href: string;
  active: boolean;
  label: string;
  count: number;
  tone?: string;
}) {
  return (
    <Link
      href={href}
      className={`rounded-md border p-3 transition hover:bg-slate-50 ${
        active ? "border-slate-950 bg-slate-950 text-white hover:bg-slate-950" : "border-slate-200 bg-white text-slate-700"
      }`}
    >
      <div className={`text-xs font-semibold ${active ? "text-slate-200" : statusTextClass(tone)}`}>{label}</div>
      <div className="mt-1 text-2xl font-bold">{count}</div>
    </Link>
  );
}

function onboardingProgress(client: any) {
  const checks = onboardingChecks(client);
  const done = checks.filter(Boolean).length;
  return {
    done,
    total: checks.length,
    percent: Math.round((done / checks.length) * 100)
  };
}

function onboardingChecks(client: any) {
  const isRestaurant = client.productType === "RESTAURANT_RECEPTIONIST";
  const isIntake = client.productType === "INTAKE_RECEPTIONIST";
  const isWhatsAppSupport = client.productType === "WHATSAPP_SUPPORT";
  return [
    Boolean(client.phoneNumber),
    Boolean(client.systemPrompt?.trim()),
    isWhatsAppSupport || Boolean(client.voice?.trim()),
    isWhatsAppSupport || Boolean(client.infobipWebsocketEndpointConfigId?.trim()),
    client.users.length > 0,
    isWhatsAppSupport
      ? client._count.guestKnowledgeItems > 0
      : isRestaurant ? Boolean(client.restaurantSettings) : client.services.some((service: any) => service.isActive),
    ...(isRestaurant ? [client._count.restaurantTables > 0] : []),
    isWhatsAppSupport || client.availabilityRules.some((rule: any) => rule.isActive),
    isWhatsAppSupport ? client._count.guestConversations > 0 : client._count.calls > 0,
    ...(isIntake || isWhatsAppSupport ? [] : [isRestaurant ? client._count.restaurantReservations > 0 : client._count.appointments > 0])
  ];
}

function nextOnboardingStep(client: any) {
  const isRestaurant = client.productType === "RESTAURANT_RECEPTIONIST";
  const isIntake = client.productType === "INTAKE_RECEPTIONIST";
  const isWhatsAppSupport = client.productType === "WHATSAPP_SUPPORT";
  if (!client.phoneNumber) return "Sljedeće: dodaj telefonski broj klijenta.";
  if (!client.systemPrompt?.trim()) return "Sljedeće: napiši prompt za recepcionara.";
  if (!isWhatsAppSupport && !client.voice?.trim()) return "Sljedeće: odaberi glas.";
  if (!isWhatsAppSupport && !client.infobipWebsocketEndpointConfigId?.trim()) return "Sljedeće: dodaj WebSocket endpoint config ID.";
  if (!client.users.length) return "Sljedeće: kreiraj klijentski portal pristup.";
  if (isWhatsAppSupport && client._count.guestKnowledgeItems === 0) return "Sljedeće: dodaj bazu znanja za WhatsApp AI.";
  if (isRestaurant && !client.restaurantSettings) return "Sljedeće: kreiraj postavke restorana.";
  if (isRestaurant && client._count.restaurantTables === 0) return "Sljedeće: nacrtaj prostor i dodaj stolove.";
  if (!isWhatsAppSupport && !isRestaurant && !client.services.some((service: any) => service.isActive)) {
    return isIntake ? "Sljedeće: dodaj barem jednu kategoriju upita." : "Sljedeće: dodaj barem jednu aktivnu uslugu.";
  }
  if (!isWhatsAppSupport && !client.availabilityRules.some((rule: any) => rule.isActive)) return "Sljedeće: dodaj radno vrijeme.";
  if (isWhatsAppSupport && client._count.guestConversations === 0) return "Sljedeće: pošalji test WhatsApp poruku.";
  if (!isWhatsAppSupport && client._count.calls === 0) return "Sljedeće: napravi test poziv.";
  if (isWhatsAppSupport) return "WhatsApp support proizvod je spreman za demo i pilot.";
  if (isIntake) return "Sve osnovno je spremno. Klijent može koristiti inbox zaprimljenih upita.";
  if (isRestaurant && client._count.restaurantReservations === 0) return "Sljedeće: testiraj rezervaciju stola.";
  if (!isRestaurant && client._count.appointments === 0) return "Sljedeće: testiraj rezervaciju termina.";
  return "Sve osnovno je spremno. Klijenta možeš aktivirati.";
}

function progressBarClass(percent: number) {
  if (percent >= 100) return "bg-emerald-500";
  if (percent >= 65) return "bg-blue-500";
  if (percent >= 35) return "bg-amber-500";
  return "bg-red-500";
}

function clientProductLabel(productType: string) {
  if (productType === "RESTAURANT_RECEPTIONIST") return "Restoranski recepcionar";
  if (productType === "INTAKE_RECEPTIONIST") return "Zaprimanje upita";
  if (productType === "WHATSAPP_SUPPORT") return "WhatsApp AI support";
  return "Recepcionar za termine";
}

function clientStatusMeta(status: string) {
  const label = clientStatusLabel(status);
  const tone = clientStatusTone(status);
  return {
    label,
    tone: statusBadgeTone(tone)
  };
}

function statusBadgeTone(tone: string): "slate" | "blue" | "green" | "amber" | "red" {
  if (tone === "emerald") return "green";
  if (tone === "blue") return "blue";
  if (tone === "amber" || tone === "purple") return "amber";
  return "slate";
}

function clientStatusLabel(status: string) {
  const labels: Record<string, string> = {
    SETUP: "U pripremi",
    READY_FOR_TEST: "Spreman za test",
    PILOT_ACTIVE: "Pilot aktivan",
    ACTIVE: "Aktivan klijent",
    PAUSED: "Pauziran"
  };
  return labels[status] || status;
}

function clientStatusTone(status: string) {
  const tones: Record<string, string> = {
    SETUP: "amber",
    READY_FOR_TEST: "blue",
    PILOT_ACTIVE: "purple",
    ACTIVE: "emerald",
    PAUSED: "slate"
  };
  return tones[status] || "slate";
}

function statusTextClass(tone: string) {
  const classes: Record<string, string> = {
    amber: "text-amber-700",
    blue: "text-blue-700",
    purple: "text-violet-700",
    emerald: "text-emerald-700",
    slate: "text-slate-500"
  };
  return classes[tone] || classes.slate;
}
