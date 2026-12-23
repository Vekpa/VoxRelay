import Link from "next/link";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { Bot, CheckCircle2, Inbox, MessageCircle, PhoneForwarded } from "lucide-react";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  dateTimePartsInTimezone,
  formatDateOnlyInTimezone,
  parseZonedDateTime
} from "@/lib/timezones";
import { formatDateTime } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { RestaurantOperationsDashboard } from "./restaurant/RestaurantOperationsDashboard";

export const dynamic = "force-dynamic";

export default async function ClientHomePage({
  searchParams
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "CLIENT") redirect("/overview");
  if (!session.clientId) redirect("/login");

  const client = await prisma.client.findUnique({
    where: { id: session.clientId },
    select: {
      id: true,
      businessName: true,
      productType: true,
      timezone: true,
      restaurantSettings: true,
      availabilityRules: {
        where: { isActive: true },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }]
      },
      diningAreas: {
        where: { isActive: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: {
          tables: {
            where: { isActive: true },
            orderBy: { name: "asc" }
          }
        }
      }
    }
  });
  if (!client) redirect("/login");

  if (client.productType === "RESTAURANT_RECEPTIONIST") {
    const params = await searchParams;
    const today = formatDateOnlyInTimezone(new Date(), client.timezone);
    const initialDate = validDateOnly(params.date) ? params.date! : today;
    const days = buildRestaurantDays(initialDate, client.timezone, 14, today);
    const rangeStart = parseZonedDateTime(days[0].date, "00:00", client.timezone);
    const rangeEnd = parseZonedDateTime(addDays(days.at(-1)!.date, 1), "00:00", client.timezone);
    const [reservations, blockedTimes] = await Promise.all([
      prisma.restaurantReservation.findMany({
        where: {
          clientId: client.id,
          startsAt: { lt: rangeEnd },
          endsAt: { gt: rangeStart },
          status: { notIn: ["CANCELLED", "NO_SHOW"] }
        },
        orderBy: { startsAt: "asc" },
        include: {
          preferredArea: true,
          tables: {
            include: {
              table: {
                include: { diningArea: true }
              }
            }
          }
        }
      }),
      prisma.blockedTime.findMany({
        where: {
          clientId: client.id,
          startsAt: { lt: rangeEnd },
          endsAt: { gt: rangeStart }
        },
        orderBy: { startsAt: "asc" }
      })
    ]);

    return (
      <RestaurantOperationsDashboard
        businessName={client.businessName}
        timezone={client.timezone}
        defaultReservationMinutes={client.restaurantSettings?.defaultReservationMinutes || 90}
        initialDate={initialDate}
        days={days}
        areas={client.diningAreas.map(serializeRestaurantArea)}
        reservations={reservations.map((reservation) => serializeRestaurantReservation(reservation, client.timezone))}
        blockedTimes={blockedTimes.map((blockedTime) => serializeRestaurantBlockedTime(blockedTime, client.timezone))}
        availabilityRules={client.availabilityRules.map((rule) => ({
          dayOfWeek: rule.dayOfWeek,
          startTime: rule.startTime,
          endTime: rule.endTime
        }))}
      />
    );
  }

  if (client.productType === "WHATSAPP_SUPPORT") redirect("/client/whatsapp");

  if (client.productType === "INTAKE_RECEPTIONIST") {
    const todayStart = startOfDay(new Date());
    const [
      recentCalls,
      recentGuestConversations,
      openCallCount,
      openGuestCount,
      todayCallCount,
      todayGuestCount,
      resolvedCallCount,
      resolvedGuestCount,
      categoriesCount
    ] = await Promise.all([
      prisma.call.findMany({
        where: { clientId: session.clientId },
        take: 8,
        orderBy: { startedAt: "desc" }
      }),
      prisma.guestConversation.findMany({
        where: { clientId: session.clientId },
        take: 5,
        orderBy: { lastMessageAt: "desc" }
      }),
      prisma.call.count({ where: { clientId: session.clientId, reviewedAt: null } }),
      prisma.guestConversation.count({ where: { clientId: session.clientId, status: { in: ["OPEN", "IN_PROGRESS"] } } }),
      prisma.call.count({ where: { clientId: session.clientId, startedAt: { gte: todayStart } } }),
      prisma.guestConversation.count({ where: { clientId: session.clientId, createdAt: { gte: todayStart } } }),
      prisma.call.count({ where: { clientId: session.clientId, reviewedAt: { not: null } } }),
      prisma.guestConversation.count({ where: { clientId: session.clientId, status: "RESOLVED" } }),
      prisma.service.count({ where: { clientId: session.clientId, isActive: true } })
    ]);
    const openCount = openCallCount + openGuestCount;
    const todayCount = todayCallCount + todayGuestCount;
    const resolvedCount = resolvedCallCount + resolvedGuestCount;

    return (
      <div className="grid gap-5">
        <PageHeader
          eyebrow="Danas"
          title="Pregled AI supporta"
          description="WhatsApp i telefonski upiti dolaze u jedan operativni pregled, a AI automatski odgovara kada je dovoljno siguran."
          actions={
            <Link className="rounded-md bg-slate-950 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800" href="/client/whatsapp">
              Otvori WhatsApp AI
            </Link>
          }
        />

        <div className="grid gap-3 md:grid-cols-4">
          <MetricCard label="Otvoreni razgovori" value={openCount} tone={openCount ? "amber" : "green"} />
          <MetricCard label="Zaprimljeno danas" value={todayCount} tone="blue" />
          <MetricCard label="Riješeni upiti" value={resolvedCount} />
          <MetricCard label="Kategorije upita" value={categoriesCount} tone="green" />
        </div>

        <div className="grid gap-5 xl:grid-cols-[1fr_.85fr]">
          <Card>
            <CardHeader>
              <CardTitle>Zadnji support razgovori</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              {recentGuestConversations.map((conversation) => (
                <Link
                  key={conversation.id}
                  href="/client/whatsapp"
                  className="rounded-lg border border-emerald-100 bg-emerald-50/50 p-4 shadow-sm shadow-emerald-100/40 transition hover:-translate-y-0.5 hover:border-emerald-200 hover:bg-emerald-50"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-semibold text-slate-950">
                        <Inbox className="h-4 w-4 text-emerald-600" />
                        {conversation.subject || conversation.category || "WhatsApp upit"}
                      </div>
                      <p className="mt-1 line-clamp-2 text-sm leading-6 text-slate-500">
                        {conversation.aiSummary || conversation.suggestedReply || "Otvori WhatsApp inbox za detalje upita."}
                      </p>
                    </div>
                    <StatusBadge tone={conversation.status === "RESOLVED" ? "green" : "amber"}>
                      {conversation.status === "RESOLVED" ? "Riješeno" : "WhatsApp"}
                    </StatusBadge>
                  </div>
                </Link>
              ))}
              {recentCalls.map((call) => {
                const summary = normalizeSummary(call.summary);
                return (
                  <Link
                    key={call.id}
                    href="/client/intake"
                    className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/50 transition hover:-translate-y-0.5 hover:border-blue-200 hover:bg-blue-50/30"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-semibold text-slate-950">
                          <Inbox className="h-4 w-4 text-blue-600" />
                          {summary.reason || summary.callerName || call.callerPhone || "Novi upit"}
                        </div>
                        <p className="mt-1 line-clamp-2 text-sm leading-6 text-slate-500">
                          {summary.shortSummary || summary.nextStep || "Otvorite inbox za detalje poziva."}
                        </p>
                      </div>
                      <StatusBadge tone={call.reviewedAt ? "green" : "amber"}>
                        {call.reviewedAt ? "Riješeno" : "Novo"}
                      </StatusBadge>
                    </div>
                  </Link>
                );
              })}
              {!recentCalls.length && !recentGuestConversations.length ? (
                <EmptyState title="Još nema zaprimljenih upita" description="Kad AI zaprimi prvu poruku, prikazat će se ovdje." />
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Radni tok tima</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              <WorkflowStep
                icon={<PhoneForwarded className="h-4 w-4" />}
                title="1. AI zaprimi poruku"
                description="Pozivatelj ostavi razlog upita, ime i kontakt kada se tim ne stigne javiti."
              />
              <WorkflowStep
                icon={<Inbox className="h-4 w-4" />}
                title="2. Upit ulazi u inbox"
                description="Tim vidi sažetak, kategoriju, kontakt i predloženi sljedeći korak."
              />
              <WorkflowStep
                icon={<CheckCircle2 className="h-4 w-4" />}
                title="3. Tim označi riješeno"
                description="Nakon odgovora gostu ili interne obrade upit se uklanja iz otvorenih."
              />
              <QuickLink href="/client/whatsapp" label="Otvori WhatsApp AI support" description="Pregledaj autopilot, ručni review, razgovore i bazu znanja." />
              <QuickLink href="/client/intake" label="Pregledaj telefonske upite" description="Otvori inbox i riješi najnovije telefonske upite." />
              <QuickLink href="/client/services" label="Uredi kategorije upita" description="Dodaj check-in, parking, WiFi, servisni upit ili druge kategorije." />
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }
  const now = new Date();
  const todayStart = startOfDay(now);
  const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
  const afterTomorrowStart = new Date(tomorrowStart.getTime() + 24 * 60 * 60 * 1000);

  const [todayAppointments, tomorrowAppointments, recentAiAppointments, calls, servicesCount] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        clientId: session.clientId,
        startsAt: { gte: todayStart, lt: tomorrowStart },
        status: { notIn: ["CANCELLED", "NO_SHOW"] }
      },
      orderBy: { startsAt: "asc" },
      include: { service: true }
    }),
    prisma.appointment.findMany({
      where: {
        clientId: session.clientId,
        startsAt: { gte: tomorrowStart, lt: afterTomorrowStart },
        status: { notIn: ["CANCELLED", "NO_SHOW"] }
      },
      orderBy: { startsAt: "asc" },
      include: { service: true }
    }),
    prisma.appointment.findMany({
      where: {
        clientId: session.clientId,
        source: "ai_phone"
      },
      take: 5,
      orderBy: { createdAt: "desc" },
      include: { service: true }
    }),
    prisma.call.findMany({
      where: { clientId: session.clientId },
      take: 20,
      orderBy: { startedAt: "desc" },
      include: { appointments: true }
    }),
    prisma.service.count({
      where: {
        clientId: session.clientId,
        isActive: true
      }
    })
  ]);

  const callsForReview = calls.filter((call) => needsReview(call)).length;

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Danas"
        title="Pregled termina"
        description="Najvažniji termini, zadnji AI upisi i brze akcije za svakodnevni rad."
        actions={
          <Link className="rounded-md bg-slate-950 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-slate-800" href="/client/calendar">
            Dodaj termin
          </Link>
        }
      />

      <div className="grid gap-3 md:grid-cols-4">
        <MetricCard label="Termini danas" value={todayAppointments.length} tone="blue" />
        <MetricCard label="Termini sutra" value={tomorrowAppointments.length} />
        <MetricCard label="Pozivi za provjeru" value={callsForReview} tone={callsForReview ? "amber" : "default"} />
        <MetricCard label="Aktivne usluge" value={servicesCount} tone="green" />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <AppointmentList title="Današnji termini" appointments={todayAppointments} emptyText="Danas nema termina." />
        <AppointmentList title="Sutrašnji termini" appointments={tomorrowAppointments} emptyText="Sutra nema termina." />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_.9fr]">
        <Card>
          <CardHeader>
            <CardTitle>Zadnji AI rezervirani termini</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {recentAiAppointments.map((appointment) => (
              <div key={appointment.id} className="rounded-md border border-slate-200 bg-white p-4">
                <div className="font-semibold text-slate-950">{formatDateTime(appointment.startsAt)}</div>
                <div className="mt-1 text-sm text-slate-500">
                  {appointment.customerName || "Bez imena"} - {appointment.service?.name || "Bez usluge"} - {appointment.customerPhone || "bez telefona"}
                </div>
              </div>
            ))}
            {!recentAiAppointments.length ? (
              <EmptyState title="Još nema AI rezerviranih termina" description="Kad AI dogovori prvi termin, pojavit će se ovdje." />
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Brze akcije</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            <QuickLink href="/client/calendar" label="Otvori kalendar" description="Dodaj ili pregledaj termine po danima." />
            <QuickLink href="/client/calls" label="Pregledaj pozive" description="Vidi sažetke razgovora koje je AI vodio." />
            <QuickLink href="/client/services" label="Uredi usluge" description="Promijeni trajanje, naziv ili aktivne usluge." />
            <QuickLink href="/client/availability" label="Uredi radno vrijeme" description="Odredi kada AI smije nuditi termine." />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function AppointmentList({
  title,
  appointments,
  emptyText
}: {
  title: string;
  appointments: Array<any>;
  emptyText: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        {appointments.map((appointment) => (
          <div key={appointment.id} className="rounded-md border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/50">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="font-semibold text-slate-950">
                  {formatTime(appointment.startsAt)} - {appointment.customerName || "Termin"}
                </div>
                <div className="mt-1 text-sm text-slate-500">
                  {appointment.service?.name || "Bez usluge"} Â· {appointment.customerPhone || "bez telefona"}
                </div>
              </div>
              <StatusBadge tone={statusTone(appointment.status)}>{statusLabel(appointment.status)}</StatusBadge>
            </div>
          </div>
        ))}
        {!appointments.length ? <EmptyState title={emptyText} description="Kad se pojavi novi termin, prikazat će se ovdje." /> : null}
      </CardContent>
    </Card>
  );
}

function QuickLink({ href, label, description }: { href: string; label: string; description: string }) {
  return (
    <Link
      className="rounded-md border border-slate-200 bg-white p-4 text-sm shadow-sm shadow-slate-200/40 transition hover:-translate-y-0.5 hover:border-blue-200 hover:bg-blue-50/40 hover:shadow-md"
      href={href}
    >
      <div className="font-semibold text-slate-900">{label}</div>
      <div className="mt-1 leading-5 text-slate-500">{description}</div>
    </Link>
  );
}

function WorkflowStep({
  icon,
  title,
  description
}: {
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-2 font-semibold text-slate-950">
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-blue-50 text-blue-700">
          {icon}
        </span>
        {title}
      </div>
      <p className="mt-2 text-sm leading-6 text-slate-500">{description}</p>
    </div>
  );
}

function normalizeSummary(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as {
    shortSummary?: string;
    callerName?: string;
    callerPhone?: string;
    reason?: string;
    desiredTime?: string;
    nextStep?: string;
  };
}

function needsReview(call: any) {
  const summary = call.summary as { shortSummary?: string; nextStep?: string } | null;
  if (call.status !== "COMPLETED") return true;
  if (!summary?.shortSummary) return true;
  if ((call.durationSeconds || 0) > 20 && !call.appointments.length) return true;
  if (summary.nextStep && /jav|kontakt|provjer|naknad/i.test(summary.nextStep)) return true;
  return false;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function formatTime(date: Date) {
  return new Intl.DateTimeFormat("hr-HR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Europe/Zagreb"
  }).format(date);
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    PENDING: "Na čekanju",
    CONFIRMED: "Potvrđen",
    CANCELLED: "Otkazan",
    COMPLETED: "Odrađen",
    NO_SHOW: "Nije došao",
    NEEDS_REVIEW: "Treba provjeru"
  };
  return labels[status] || status;
}

function statusTone(status: string): "slate" | "green" | "amber" | "red" {
  if (status === "CONFIRMED" || status === "COMPLETED") return "green";
  if (status === "CANCELLED" || status === "NO_SHOW") return "red";
  if (status === "NEEDS_REVIEW" || status === "PENDING") return "amber";
  return "slate";
}

function serializeRestaurantArea(area: any) {
  return {
    id: area.id,
    name: area.name,
    canvasWidth: area.canvasWidth,
    canvasHeight: area.canvasHeight,
    tables: area.tables.map((table: any) => ({
      id: table.id,
      name: table.name,
      capacityMax: table.capacityMax,
      shape: table.shape,
      positionX: table.positionX,
      positionY: table.positionY,
      width: table.width,
      height: table.height,
      rotation: table.rotation,
      isReservable: table.isReservable
    }))
  };
}

function serializeRestaurantReservation(reservation: any, timezone: string) {
  const startsAt = dateTimePartsInTimezone(reservation.startsAt, timezone);
  const endsAt = dateTimePartsInTimezone(reservation.endsAt, timezone);
  const assignedArea = reservation.tables[0]?.table?.diningArea || null;
  return {
    id: reservation.id,
    date: `${startsAt.year}-${startsAt.month}-${startsAt.day}`,
    startsAt: reservation.startsAt.toISOString(),
    endsAt: reservation.endsAt.toISOString(),
    startTime: `${startsAt.hour}:${startsAt.minute}`,
    endTime: `${endsAt.hour}:${endsAt.minute}`,
    customerName: reservation.customerName || "Rezervacija",
    customerPhone: reservation.customerPhone || "",
    partySize: reservation.partySize,
    status: reservation.status,
    notes: reservation.notes || "",
    source: reservation.source,
    areaId: reservation.preferredArea?.id || assignedArea?.id || null,
    areaName: reservation.preferredArea?.name || assignedArea?.name || "Bez prostorije",
    tableIds: reservation.tables.map((assignment: any) => assignment.table.id),
    tableNames: reservation.tables.map((assignment: any) => assignment.table.name)
  };
}

function serializeRestaurantBlockedTime(blockedTime: any, timezone: string) {
  const startsAt = dateTimePartsInTimezone(blockedTime.startsAt, timezone);
  const endsAt = dateTimePartsInTimezone(blockedTime.endsAt, timezone);
  const inclusiveEnd = dateTimePartsInTimezone(
    new Date(blockedTime.endsAt.getTime() - 1),
    timezone
  );
  return {
    id: blockedTime.id,
    startsAt: blockedTime.startsAt.toISOString(),
    endsAt: blockedTime.endsAt.toISOString(),
    startDate: `${startsAt.year}-${startsAt.month}-${startsAt.day}`,
    endDate: `${inclusiveEnd.year}-${inclusiveEnd.month}-${inclusiveEnd.day}`,
    startTime: `${startsAt.hour}:${startsAt.minute}`,
    endTime: `${endsAt.hour}:${endsAt.minute}`,
    reason: blockedTime.reason || "Blokirano vrijeme"
  };
}

function buildRestaurantDays(startDate: string, timezone: string, count: number, today: string) {
  return Array.from({ length: count }, (_, index) => {
    const date = addDays(startDate, index);
    const localNoon = parseZonedDateTime(date, "12:00", timezone);
    return {
      date,
      weekday: new Intl.DateTimeFormat("hr-HR", {
        weekday: "short",
        timeZone: timezone
      }).format(localNoon),
      dayNumber: new Intl.DateTimeFormat("hr-HR", {
        day: "numeric",
        timeZone: timezone
      }).format(localNoon),
      month: new Intl.DateTimeFormat("hr-HR", {
        month: "short",
        timeZone: timezone
      }).format(localNoon),
      isToday: date === today
    };
  });
}

function validDateOnly(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function addDays(dateOnly: string, count: number) {
  const [year, month, day] = dateOnly.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + count, 12));
  return date.toISOString().slice(0, 10);
}

