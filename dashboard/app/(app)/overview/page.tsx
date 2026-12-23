import Link from "next/link";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { buttonClassName } from "@/components/ui/button-variants";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { requireAdminPermission } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  await requireAdminPermission("OVERVIEW");
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const weekEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const todayStart = startOfDay(now);
  const tomorrowStart = startOfDay(new Date(now.getTime() + 24 * 60 * 60 * 1000));

  const [
    activeClients,
    clients,
    usageClients,
    callsForReview,
    callsThisMonth,
    callMinutesThisMonth,
    monthlyUsageByClient,
    appointmentsToday,
    appointmentsThisWeek,
    recentCalls,
    newMessages
  ] = await Promise.all([
    prisma.client.count({ where: { isActive: true } }),
    prisma.client.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      include: {
        plan: true,
        services: { where: { isActive: true } },
        availabilityRules: { where: { isActive: true } },
        diningAreas: { where: { isActive: true } },
        restaurantSettings: true,
        users: { where: { role: "CLIENT" } },
        _count: {
          select: {
            calls: true,
            appointments: true,
            restaurantReservations: true,
            restaurantTables: true
          }
        }
      }
    }),
    prisma.client.findMany({
      where: { isActive: true },
      orderBy: { businessName: "asc" },
      include: { plan: true }
    }),
    prisma.call.count({
      where: {
        reviewedAt: null,
        OR: [
          { status: { not: "COMPLETED" } },
          {
            AND: [
              { appointments: { none: {} } },
              { restaurantReservations: { none: {} } }
            ]
          }
        ]
      }
    }),
    prisma.call.count({ where: { startedAt: { gte: monthStart } } }),
    prisma.call.aggregate({
      where: { startedAt: { gte: monthStart } },
      _sum: { durationSeconds: true }
    }),
    prisma.call.groupBy({
      by: ["clientId"],
      where: {
        clientId: { not: null },
        startedAt: { gte: monthStart }
      },
      _sum: { durationSeconds: true },
      _count: { _all: true }
    }),
    Promise.all([
      prisma.appointment.count({
        where: {
          startsAt: { gte: todayStart, lt: tomorrowStart },
          status: { notIn: ["CANCELLED", "NO_SHOW"] }
        }
      }),
      prisma.restaurantReservation.count({
        where: {
          startsAt: { gte: todayStart, lt: tomorrowStart },
          status: { notIn: ["CANCELLED", "NO_SHOW"] }
        }
      })
    ]).then(([appointments, reservations]) => appointments + reservations),
    Promise.all([
      prisma.appointment.count({
        where: { startsAt: { gte: now, lt: weekEnd }, status: { notIn: ["CANCELLED", "NO_SHOW"] } }
      }),
      prisma.restaurantReservation.count({
        where: { startsAt: { gte: now, lt: weekEnd }, status: { notIn: ["CANCELLED", "NO_SHOW"] } }
      })
    ]).then(([appointments, reservations]) => appointments + reservations),
    prisma.call.findMany({
      take: 5,
      orderBy: { startedAt: "desc" },
      include: { client: true, appointments: true, restaurantReservations: true }
    }),
    prisma.lead.count({ where: { source: "landing", status: "NEW", doNotContact: false } })
  ]);

  const setupClients = clients.map((client) => ({
    ...client,
    missing: setupMissingItems(client)
  }));
  const usageSeconds = new Map(monthlyUsageByClient.map((item) => [item.clientId, item._sum.durationSeconds || 0]));
  const usageCalls = new Map(monthlyUsageByClient.map((item) => [item.clientId, item._count._all || 0]));
  const usageRows = usageClients
    .filter((client) => client.plan)
    .map((client) => usageRow(client, usageSeconds.get(client.id) || 0, usageCalls.get(client.id) || 0))
    .sort((a, b) => b.percent - a.percent);
  const overLimitRows = usageRows.filter((row) => row.percent >= 100);
  const nearLimitRows = usageRows.filter((row) => row.percent >= 80 && row.percent < 100);
  const estimatedOverageCents = usageRows.reduce((sum, row) => sum + row.overageCents, 0);

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Operativa"
        title="Pregled sustava"
        description="Najvažniji signali za klijente, pozive, termine, potrošnju i poruke sa stranice."
        actions={
          <>
            <Link className={buttonClassName("default")} href="/clients/new">Dodaj klijenta</Link>
            <Link className={buttonClassName("outline")} href="/messages">Otvori poruke</Link>
          </>
        }
      />

      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
        <MetricCard label="Aktivni klijenti" value={activeClients} tone="blue" />
        <MetricCard label="Pozivi ovaj mjesec" value={callsThisMonth} />
        <MetricCard label="Minute ovaj mjesec" value={formatMinutes(callMinutesThisMonth._sum.durationSeconds || 0)} />
        <MetricCard label="Termini danas" value={appointmentsToday} tone="green" />
        <MetricCard label="Za provjeru" value={callsForReview} tone={callsForReview ? "amber" : "default"} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.1fr_.9fr]">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>Prioriteti danas</CardTitle>
              <StatusBadge tone={callsForReview || newMessages ? "amber" : "green"}>
                {callsForReview || newMessages ? "Treba pažnju" : "Sve mirno"}
              </StatusBadge>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3">
            <PriorityLink href="/calls" label="Pozivi za provjeru" value={callsForReview} tone={callsForReview ? "amber" : "green"} />
            <PriorityLink href="/messages" label="Nove poruke sa stranice" value={newMessages} tone={newMessages ? "blue" : "green"} />
            <PriorityLink href="/usage" label="Klijenti blizu limita" value={nearLimitRows.length + overLimitRows.length} tone={overLimitRows.length ? "red" : nearLimitRows.length ? "amber" : "green"} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Potrošnja ovog mjeseca</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <MetricCard label="Preko limita" value={overLimitRows.length} tone={overLimitRows.length ? "red" : "default"} />
              <MetricCard label="Blizu limita" value={nearLimitRows.length} tone={nearLimitRows.length ? "amber" : "default"} />
              <MetricCard label="Prekoračenje" value={`${formatEuro(estimatedOverageCents)} €`} />
            </div>
            {usageRows.slice(0, 4).map((row) => (
              <UsageRow key={row.clientId} row={row} />
            ))}
            {!usageRows.length ? (
              <EmptyState title="Još nema mjesečne potrošnje" description="Kad klijenti krenu primati pozive, ovdje ćeš vidjeti minute i limite." />
            ) : null}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.1fr_.9fr]">
        <Card>
          <CardHeader>
            <CardTitle>Klijenti u pripremi</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {setupClients.map((client) => (
              <div key={client.id} className="rounded-md border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-950">{client.businessName}</div>
                    <div className="mt-1 text-sm text-slate-500">{client.phoneNumber}</div>
                  </div>
                  <Link className="text-sm font-semibold text-blue-700 hover:text-blue-900" href={`/clients/${client.id}`}>
                    Otvori
                  </Link>
                </div>
                {client.missing.length ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {client.missing.map((item) => (
                      <StatusBadge key={item} tone="amber">{item}</StatusBadge>
                    ))}
                  </div>
                ) : (
                  <div className="mt-3">
                    <StatusBadge tone="green">Spreman za pilot</StatusBadge>
                  </div>
                )}
              </div>
            ))}
            {!setupClients.length ? (
              <EmptyState title="Još nema klijenata" description="Dodaj prvog demo klijenta i prođi setup checklistu." />
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Zadnji pozivi</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {recentCalls.map((call) => (
              <div key={call.id} className="rounded-md border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-950">{call.client?.businessName || "Nepoznat klijent"}</div>
                    <div className="mt-1 text-sm text-slate-500">{formatDateTime(call.startedAt)}</div>
                  </div>
                  <StatusBadge tone={call.appointments.length + call.restaurantReservations.length ? "green" : "amber"}>
                    {call.appointments.length + call.restaurantReservations.length} termina
                  </StatusBadge>
                </div>
              </div>
            ))}
            {!recentCalls.length ? (
              <EmptyState title="Još nema poziva" description="Nakon testnog poziva ovdje ćeš vidjeti zadnje razgovore." />
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <div className="font-semibold text-slate-950">Termini sljedećih 7 dana</div>
            <div className="mt-1 text-sm text-slate-500">Brzi signal koliko se termina trenutno puni kroz AI i ručni unos.</div>
          </div>
          <div className="text-3xl font-bold text-slate-950">{appointmentsThisWeek}</div>
        </CardContent>
      </Card>
    </div>
  );
}

function PriorityLink({ href, label, value, tone }: { href: string; label: string; value: number; tone: "green" | "blue" | "amber" | "red" }) {
  return (
    <Link href={href} className="flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-white p-4 hover:bg-slate-50">
      <span className="text-sm font-semibold text-slate-800">{label}</span>
      <StatusBadge tone={tone}>{value}</StatusBadge>
    </Link>
  );
}

function UsageRow({ row }: { row: ReturnType<typeof usageRow> }) {
  const tone = row.percent >= 100 ? "red" : row.percent >= 80 ? "amber" : "green";
  return (
    <div className="rounded-md border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-semibold text-slate-950">{row.businessName}</div>
          <div className="mt-1 text-sm text-slate-500">
            {row.planName}: {row.usedMinutes.toFixed(1)} / {row.includedMinutes} min
          </div>
        </div>
        <StatusBadge tone={tone}>{row.percent.toFixed(0)}%</StatusBadge>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${row.percent >= 100 ? "bg-red-500" : row.percent >= 80 ? "bg-amber-500" : "bg-emerald-500"}`}
          style={{ width: `${Math.min(row.percent, 100)}%` }}
        />
      </div>
      {row.overageMinutes > 0 ? (
        <div className="mt-2 text-xs font-medium text-red-700">
          Prekoračenje: {row.overageMinutes.toFixed(1)} min / {formatEuro(row.overageCents)} €
        </div>
      ) : null}
    </div>
  );
}

function setupMissingItems(client: any) {
  const missing = [];
  const isRestaurant = client.productType === "RESTAURANT_RECEPTIONIST";
  if (!client.infobipWebsocketEndpointConfigId) missing.push("Infobip config");
  if (isRestaurant) {
    if (!client.restaurantSettings) missing.push("postavke restorana");
    if (!client.diningAreas.length || !client._count.restaurantTables) missing.push("prostor i stolovi");
  } else if (!client.services.length) {
    missing.push("usluge");
  }
  if (!client.availabilityRules.length) missing.push("radno vrijeme");
  if (!client.users.length) missing.push("pristup");
  if (!client._count.calls) missing.push("test poziv");
  if (isRestaurant) {
    if (!client._count.restaurantReservations) missing.push("test rezervacija");
  } else if (!client._count.appointments) {
    missing.push("test termin");
  }
  return missing;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function formatMinutes(seconds: number) {
  return (seconds / 60).toFixed(1);
}

function usageRow(client: any, seconds: number, calls: number) {
  const usedMinutes = seconds / 60;
  const includedMinutes = client.plan.includedMinutes || 0;
  const percent = includedMinutes > 0 ? (usedMinutes / includedMinutes) * 100 : 0;
  const overageMinutes = Math.max(0, usedMinutes - includedMinutes);
  const overageCents = Math.round(overageMinutes * client.plan.overagePriceCentsPerMinute);

  return {
    clientId: client.id,
    businessName: client.businessName,
    planName: client.plan.name,
    calls,
    usedMinutes,
    includedMinutes,
    percent,
    overageMinutes,
    overageCents
  };
}

function formatEuro(cents: number) {
  return (cents / 100).toFixed(2);
}
