import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, Phone } from "lucide-react";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateTime, formatDuration } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function ClientCallsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "CLIENT") redirect("/overview");
  if (!session.clientId) redirect("/login");

  const [client, calls] = await Promise.all([
    prisma.client.findUnique({
      where: { id: session.clientId },
      select: { productType: true, timezone: true }
    }),
    prisma.call.findMany({
      where: { clientId: session.clientId },
      take: 100,
      orderBy: { startedAt: "desc" },
      include: {
        appointments: {
          orderBy: { startsAt: "asc" },
          include: { service: true }
        },
        restaurantReservations: {
          orderBy: { startsAt: "asc" },
          include: {
            preferredArea: true,
            tables: {
              include: { table: true }
            }
          }
        }
      }
    })
  ]);
  if (!client) redirect("/login");
  const isRestaurant = client.productType === "RESTAURANT_RECEPTIONIST";
  const isIntake = client.productType === "INTAKE_RECEPTIONIST";

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">{isIntake ? "Svi zaprimljeni pozivi" : "Pozivi"}</h1>
        <p className="text-sm text-slate-500">
          {isIntake
            ? "Arhiva poziva, poruka i kratkih sažetaka koje je AI zaprimio za osoblje."
            : "Pregled poziva, kratki sažeci i termini koji su nastali iz razgovora."}
        </p>
      </div>

      <div className="grid gap-4">
        {calls.map((call) => {
          const summary = normalizeSummary(call.summary);
          return (
            <Card key={call.id}>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Phone className="h-5 w-5 text-slate-500" />
                      {call.callerPhone || "Nepoznat broj"}
                    </CardTitle>
                    <p className="mt-1 text-sm text-slate-500">
                      {formatDateTime(call.startedAt)} - {formatDuration(call.durationSeconds)} - {callStatusLabel(call.status)}
                    </p>
                  </div>
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                    {isIntake
                      ? (call.reviewedAt ? "riješeno" : "za obradu")
                      : isRestaurant
                      ? `${call.restaurantReservations.length} rezervacija`
                      : `${call.appointments.length} termin(a)`}
                  </span>
                </div>
              </CardHeader>
              <CardContent className="grid gap-4">
                <div className="rounded-md bg-slate-50 p-4">
                  <div className="text-sm font-semibold text-slate-700">Opis poziva</div>
                  <p className="mt-1 text-sm text-slate-600">{summary.shortSummary || "Nema sažetka za ovaj poziv."}</p>
                  <div className="mt-3 grid gap-1 text-xs text-slate-500 md:grid-cols-2">
                    <div>Ime: {summary.callerName || "-"}</div>
                    <div>Telefon: {summary.callerPhone || call.callerPhone || "-"}</div>
                    <div>Razlog: {summary.reason || "-"}</div>
                    <div>Željeno vrijeme: {summary.desiredTime || "-"}</div>
                    <div className="md:col-span-2">Sljedeći korak: {summary.nextStep || "-"}</div>
                  </div>
                </div>

                <div className="grid gap-2">
                  <div className="text-sm font-semibold text-slate-700">
                    {isIntake ? "Status obrade" : isRestaurant ? "Povezane rezervacije" : "Povezani termini"}
                  </div>
                  {isIntake ? (
                    <p className="rounded-md border border-slate-200 bg-white p-3 text-sm text-slate-500">
                      {call.reviewedAt
                        ? `Upit je označen kao riješen ${formatDateTime(call.reviewedAt)}.`
                        : "Upit čeka ljudsku provjeru u inboxu zaprimljenih upita."}
                    </p>
                  ) : null}
                  {isRestaurant ? call.restaurantReservations.map((reservation) => (
                    <div key={reservation.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white p-3 text-sm">
                      <div>
                        <div className="font-semibold text-slate-950">
                          {formatDateTimeInTimezone(reservation.startsAt, client.timezone)} - {reservation.partySize} gostiju
                        </div>
                        <div className="mt-1 text-slate-500">
                          {reservation.customerName || "Bez imena"} - {reservation.customerPhone || "bez telefona"} - {restaurantStatusLabel(reservation.status)}
                        </div>
                        <div className="mt-1 text-xs text-slate-400">
                          {reservation.preferredArea?.name || "Prostorija nije navedena"}
                          {reservation.tables.length
                            ? ` - stol ${reservation.tables.map((item) => item.table.name).join(" + ")}`
                            : ""}
                        </div>
                      </div>
                      <Link
                        href={`/client?date=${formatDateOnlyInTimezone(reservation.startsAt, client.timezone)}`}
                        className="inline-flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <CalendarDays className="h-4 w-4" />
                        Otvori rezervaciju
                      </Link>
                    </div>
                  )) : null}
                  {!isRestaurant ? call.appointments.map((appointment) => (
                    <div key={appointment.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white p-3 text-sm">
                      <div>
                        <div className="font-semibold text-slate-950">
                          {formatDateTime(appointment.startsAt)} - {appointment.service?.name || "Bez usluge"}
                        </div>
                        <div className="mt-1 text-slate-500">
                          {appointment.customerName || "Bez imena"} - {appointment.customerPhone || "bez telefona"} - {appointmentStatusLabel(appointment.status)}
                        </div>
                      </div>
                      <Link
                        href={`/client/calendar?month=${formatMonthKey(appointment.startsAt)}&date=${formatDateOnlyZagreb(appointment.startsAt)}&scroll=manual`}
                        className="inline-flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <CalendarDays className="h-4 w-4" />
                        Otvori u kalendaru
                      </Link>
                    </div>
                  )) : null}
                  {!isIntake && !(isRestaurant ? call.restaurantReservations.length : call.appointments.length) ? (
                    <p className="rounded-md border border-slate-200 bg-white p-3 text-sm text-slate-500">
                      Ovaj poziv nema povezanu {isRestaurant ? "rezervaciju" : "termin"}.
                    </p>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          );
        })}
        {!calls.length ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-slate-500">Još nema poziva.</CardContent>
          </Card>
        ) : null}
      </div>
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

function appointmentStatusLabel(status: string) {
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

function restaurantStatusLabel(status: string) {
  const labels: Record<string, string> = {
    PENDING: "Na čekanju",
    CONFIRMED: "Potvrđena",
    ARRIVING: "Uskoro dolaze",
    SEATED: "Za stolom",
    COMPLETED: "Završena",
    CANCELLED: "Otkazana",
    NO_SHOW: "Nisu došli",
    NEEDS_REVIEW: "Treba provjeru"
  };
  return labels[status] || status;
}

function callStatusLabel(status: string) {
  const labels: Record<string, string> = {
    STARTED: "Započet",
    COMPLETED: "Završen",
    FAILED: "Greška",
    MISSED: "Propušten"
  };
  return labels[status] || status;
}

function formatMonthKey(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Zagreb",
    year: "numeric",
    month: "2-digit"
  }).format(date);
}

function formatDateOnlyZagreb(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Zagreb",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function formatDateOnlyInTimezone(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function formatDateTimeInTimezone(date: Date, timezone: string) {
  return new Intl.DateTimeFormat("hr-HR", {
    timeZone: timezone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date);
}
