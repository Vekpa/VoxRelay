import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmSubmitButton } from "@/components/ConfirmSubmitButton";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { buttonClassName } from "@/components/ui/button-variants";
import { createManualAppointmentAction, deleteCalendarAppointmentAction, updateCalendarAppointmentAction } from "./actions";
import { EditAppointmentForm } from "./EditAppointmentForm";
import { ManualAppointmentForm } from "./ManualAppointmentForm";
import { CalendarSmoothScroll } from "./smooth-scroll";
import { CalendarLiveRefresh } from "./CalendarLiveRefresh";
import { DEFAULT_TIMEZONE, dateTimePartsInTimezone, formatDateOnlyInTimezone, normalizeTimezone } from "@/lib/timezones";

export const dynamic = "force-dynamic";

const weekDays = ["Pon", "Uto", "Sri", "Čet", "Pet", "Sub", "Ned"];
const appointmentStatusOptions = [
  { value: "PENDING", label: "Na čekanju" },
  { value: "CONFIRMED", label: "Potvrđen" },
  { value: "CANCELLED", label: "Otkazan" },
  { value: "COMPLETED", label: "Odrađen" },
  { value: "NO_SHOW", label: "Nije došao" },
  { value: "NEEDS_REVIEW", label: "Treba provjeru" }
];

export default async function ClientCalendarPage({
  searchParams
}: {
  searchParams: Promise<{ month?: string; date?: string; error?: string; created?: string; updated?: string; deleted?: string; scroll?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "CLIENT") redirect("/overview");
  if (!session.clientId) redirect("/login");

  const params = await searchParams;
  const month = parseMonth(params.month);
  const monthKey = formatMonthKey(month);
  const selectedDate = isDateKey(params.date) ? params.date : formatDateOnly(new Date());
  const previousMonth = addMonths(month, -1);
  const nextMonth = addMonths(month, 1);
  const days = calendarDays(month);
  const gridStart = parseDateOnly(days[0].dateKey);
  const gridEnd = addDays(parseDateOnly(days[days.length - 1].dateKey), 1);

  const [client, appointments, services, availabilityRules, blockedTimes] = await Promise.all([
    prisma.client.findUnique({
      where: { id: session.clientId },
      select: { timezone: true }
    }),
    prisma.appointment.findMany({
      where: {
        clientId: session.clientId,
        startsAt: { lt: gridEnd },
        endsAt: { gt: gridStart },
        status: { notIn: ["CANCELLED", "NO_SHOW"] }
      },
      orderBy: { startsAt: "asc" },
      include: { service: true }
    }),
    prisma.service.findMany({
      where: {
        clientId: session.clientId,
        isActive: true
      },
      orderBy: { name: "asc" }
    }),
    prisma.availabilityRule.findMany({
      where: {
        clientId: session.clientId,
        isActive: true
      },
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }]
    }),
    prisma.blockedTime.findMany({
      where: {
        clientId: session.clientId,
        startsAt: { lt: gridEnd },
        endsAt: { gt: gridStart }
      },
      orderBy: { startsAt: "asc" }
    })
  ]);

  const timezone = normalizeTimezone(client?.timezone);
  const appointmentsByDay = groupAppointmentsByDay(appointments, timezone);
  const blockedTimesByDay = groupBlockedTimesByDay(blockedTimes, days, timezone);
  const selectedDayAppointments = appointmentsByDay.get(selectedDate) || [];
  const selectedDayBlockedTimes = blockedTimesByDay.get(selectedDate) || [];
  const monthAppointmentCount = appointments.length;
  const monthBlockedCount = blockedTimes.length;

  return (
    <div className="grid gap-5">
      <CalendarSmoothScroll targetId={params.scroll === "manual" ? "manual-appointment" : null} scrollKey={selectedDate} />

      <PageHeader
        eyebrow="Raspored"
        title="Kalendar"
        description="Mjesečni pregled termina i blokada. Sve što se ovdje upiše AI odmah vidi kao zauzeto."
        actions={
          <>
            <Link className={buttonClassName("outline")} href={`/client/calendar?month=${formatMonthKey(previousMonth)}`}>
              Prethodni
            </Link>
            <Link className={buttonClassName("outline")} href={`/client/calendar?month=${formatMonthKey(nextMonth)}`}>
              Sljedeći
            </Link>
          </>
        }
      />

      {params.error === "slot_busy" ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Taj termin se preklapa s postojećim terminom ili blokadom.
        </div>
      ) : null}
      {params.error === "outside_hours" ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Termin mora biti unutar aktivnog radnog vremena za taj dan.
        </div>
      ) : null}
      {params.error === "missing_customer_name" ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Unesite ime osobe za termin.
        </div>
      ) : null}
      {params.error === "invalid_phone" ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Unesite ispravan broj telefona, barem 6 znamenki.
        </div>
      ) : null}
      {params.created ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          Termin je uspješno dodan u kalendar.
        </div>
      ) : null}
      {params.updated ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          Spremljeno. Termin je uspješno ažuriran.
        </div>
      ) : null}
      {params.deleted ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          Termin je obrisan iz kalendara.
        </div>
      ) : null}

      <div className="grid gap-3 md:grid-cols-3">
        <MetricCard label="Termini u prikazu" value={monthAppointmentCount} tone="blue" />
        <MetricCard label="Blokade u prikazu" value={monthBlockedCount} tone={monthBlockedCount ? "amber" : "default"} />
        <MetricCard label="Odabrani dan" value={selectedDayAppointments.length + selectedDayBlockedTimes.length} tone="green" />
      </div>

      <Card className="overflow-hidden border-slate-200/90 shadow-lg shadow-slate-200/70">
        <CardHeader className="border-b border-slate-100 bg-gradient-to-r from-white via-blue-50/40 to-emerald-50/30">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <CardTitle className="text-xl capitalize">{monthLabel(month)}</CardTitle>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <LegendDot className="bg-blue-500" label="Termin" />
                <LegendDot className="bg-orange-500" label="Blokada" />
                <LegendDot className="bg-slate-950" label="Danas" />
              </div>
            </div>
            <div className="grid gap-1 text-right">
              <div className="text-sm font-medium text-slate-600">{appointments.length} termina u prikazu</div>
              <CalendarLiveRefresh />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/90 text-center text-[11px] font-bold uppercase tracking-wide text-slate-500">
            {weekDays.map((day) => (
              <div key={day} className="px-2 py-3">
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 bg-slate-100/80 p-px">
            {days.map((day) => {
              const dayAppointments = appointmentsByDay.get(day.dateKey) || [];
              const dayBlockedTimes = blockedTimesByDay.get(day.dateKey) || [];
              const isSelected = day.dateKey === selectedDate;
              const visibleBlockedTimes = dayBlockedTimes.slice(0, 1);
              const visibleAppointments = dayAppointments.slice(0, Math.max(0, 2 - visibleBlockedTimes.length));
              const hiddenItemsCount =
                dayAppointments.length + dayBlockedTimes.length - visibleAppointments.length - visibleBlockedTimes.length;
              return (
                <Link
                  key={day.dateKey}
                  href={`/client/calendar?month=${day.dateKey.slice(0, 7)}&date=${day.dateKey}&scroll=manual`}
                  scroll={false}
                  className={`group relative m-px flex h-[142px] flex-col overflow-hidden rounded-[6px] p-2.5 transition duration-200 ${
                    day.inMonth ? "bg-white text-slate-900" : "bg-slate-50/80 text-slate-400"
                  } ${
                    isSelected
                      ? "z-10 scale-[1.01] bg-blue-50 shadow-md shadow-blue-200/60 ring-2 ring-inset ring-blue-500"
                      : "hover:z-10 hover:-translate-y-0.5 hover:bg-white hover:shadow-md hover:shadow-slate-200/80"
                  }`}
                >
                  <div className="mb-1.5 flex min-h-7 items-center justify-between gap-1">
                    <span
                      className={`grid h-7 w-7 place-items-center rounded-full text-sm font-bold ${
                        isSelected
                          ? "bg-blue-600 text-white"
                          : day.isToday
                            ? "bg-slate-950 text-white"
                            : "text-slate-700"
                      }`}
                    >
                      {day.dayNumber}
                    </span>
                    <span className="flex min-w-0 items-center gap-1">
                      {dayAppointments.length ? (
                        <span className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[11px] font-bold text-blue-700">
                          {dayAppointments.length}
                        </span>
                      ) : null}
                      {dayBlockedTimes.length ? (
                        <span className="rounded-full bg-orange-100 px-1.5 py-0.5 text-[11px] font-bold text-orange-700">
                          {dayBlockedTimes.length}b
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <div className="grid min-w-0 gap-1.5 overflow-hidden">
                    {visibleBlockedTimes.map((blockedTime) => (
                      <div
                        key={blockedTime.id}
                        className="min-w-0 rounded-md border border-orange-200 bg-gradient-to-r from-orange-50 to-amber-50 px-2 py-1 text-[11px] leading-4 text-orange-950 shadow-sm"
                        title={`${blockTimeLabel(blockedTime, timezone)} ${blockedTime.reason || "Blokada"}`}
                      >
                        <div className="truncate font-bold">{blockTimeLabel(blockedTime, timezone)} blok.</div>
                      </div>
                    ))}
                    {visibleAppointments.map((appointment) => (
                      <div
                        key={appointment.id}
                        className="min-w-0 rounded-md border border-blue-200 bg-gradient-to-r from-blue-50 to-sky-50 px-2 py-1 text-[11px] leading-4 text-blue-950 shadow-sm"
                        title={`${timeLabel(appointment.startsAt, timezone)} ${appointment.customerName || ""}`}
                      >
                        <div className="truncate font-bold">{timeLabel(appointment.startsAt, timezone)} {appointment.customerName || "Termin"}</div>
                        <div className="truncate text-[10px] font-medium text-blue-700/80">{appointment.service?.name || "Termin"}</div>
                      </div>
                    ))}
                    {hiddenItemsCount > 0 ? (
                      <div className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-bold leading-4 text-slate-600">+još {hiddenItemsCount}</div>
                    ) : null}
                  </div>
                </Link>
              );
            })}
          </div>
        </CardContent>
      </Card>


      <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
      <Card id="manual-appointment" className="h-fit">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>Ručno dodaj termin</CardTitle>
            <div className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-700">
              Odabrano: {formatReadableDate(selectedDate)}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <ManualAppointmentForm
            key={selectedDate}
            action={createManualAppointmentAction}
            month={monthKey}
            selectedDate={selectedDate}
            services={services.map((service) => ({
              id: service.id,
              name: service.name,
              durationMinutes: service.durationMinutes
            }))}
            availabilityRules={availabilityRules.map((rule) => ({
              dayOfWeek: rule.dayOfWeek,
              startTime: rule.startTime,
              endTime: rule.endTime
            }))}
            busyAppointments={appointments.map((appointment) => ({
              id: appointment.id,
              startDate: formatDateOnlyInTimezone(appointment.startsAt, timezone),
              startTime: timeValue(appointment.startsAt, timezone),
              endDate: formatDateOnlyInTimezone(appointment.endsAt, timezone),
              endTime: timeValue(appointment.endsAt, timezone),
              customerName: appointment.customerName,
              serviceName: appointment.service?.name || null
            }))}
            blockedTimes={blockedTimes.map((blockedTime) => ({
              startDate: formatDateOnlyInTimezone(blockedTime.startsAt, timezone),
              startTime: timeValue(blockedTime.startsAt, timezone),
              endDate: formatDateOnlyInTimezone(blockedTime.endsAt, timezone),
              endTime: timeValue(blockedTime.endsAt, timezone),
              reason: blockedTime.reason
            }))}
          />
        </CardContent>
      </Card>
      <Card id="day-details" className="h-fit">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Termini za {formatReadableDate(selectedDate)}</CardTitle>
              <p className="mt-1 text-sm text-slate-500">Pregled svega što je zauzeto na odabrani dan.</p>
            </div>
            <StatusBadge tone={selectedDayAppointments.length || selectedDayBlockedTimes.length ? "blue" : "slate"}>
              {selectedDayAppointments.length + selectedDayBlockedTimes.length} stavki
            </StatusBadge>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3">
          {selectedDayBlockedTimes.length ? (
            <div className="grid gap-2 rounded-md border border-orange-200 bg-orange-50 p-4">
              <div className="text-sm font-semibold text-orange-950">Blokade za ovaj dan</div>
              {selectedDayBlockedTimes.map((blockedTime) => (
                <div key={blockedTime.id} className="rounded-md border border-orange-100 bg-white p-3 text-sm">
                  <div className="font-semibold text-orange-950">{blockTimeLabel(blockedTime, timezone)} - {blockedTime.reason || "Blokada"}</div>
                  <div className="mt-1 text-orange-700">AI neće nuditi termine u ovom periodu.</div>
                </div>
              ))}
            </div>
          ) : null}
          {selectedDayAppointments.map((appointment) => {
            const updateAppointment = updateCalendarAppointmentAction.bind(null, appointment.id);
            const deleteAppointment = deleteCalendarAppointmentAction.bind(null, appointment.id);
            const serviceOptions =
              appointment.service && !services.some((service) => service.id === appointment.serviceId)
                ? [appointment.service, ...services]
                : services;
            return (
              <div key={appointment.id} className="grid gap-4 rounded-lg border border-blue-100 bg-gradient-to-r from-white to-blue-50/40 p-4 shadow-sm shadow-slate-200/60">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-blue-600 px-2.5 py-1 text-xs font-bold text-white">
                        {timeLabel(appointment.startsAt, timezone)}
                      </span>
                      <span className="font-semibold text-slate-950">{appointment.customerName || "Termin"}</span>
                    </div>
                    <div className="mt-1 text-sm text-slate-500">
                      {timeLabel(appointment.startsAt, timezone)} - {timeLabel(appointment.endsAt, timezone)} · {appointment.service?.name || "Bez usluge"} · {appointment.customerPhone || "bez telefona"} · {statusLabel(appointment.status)}
                    </div>
                  </div>
                  <form action={deleteAppointment}>
                    <input type="hidden" name="month" value={monthKey} />
                    <input type="hidden" name="date" value={selectedDate} />
                    <ConfirmSubmitButton message="Jeste li sigurni da želite obrisati ovaj termin?">
                      Obriši
                    </ConfirmSubmitButton>
                  </form>
                </div>

                <EditAppointmentForm
                  action={updateAppointment}
                  month={monthKey}
                  appointment={{
                    id: appointment.id,
                    date: formatDateOnlyInTimezone(appointment.startsAt, timezone),
                    time: timeValue(appointment.startsAt, timezone),
                    serviceId: appointment.serviceId || "",
                    status: appointment.status,
                    customerName: appointment.customerName || "",
                    customerPhone: appointment.customerPhone || "",
                    notes: appointment.notes || ""
                  }}
                  services={serviceOptions.map((service) => ({
                    id: service.id,
                    name: service.name,
                    durationMinutes: service.durationMinutes
                  }))}
                  statusOptions={appointmentStatusOptions}
                  availabilityRules={availabilityRules.map((rule) => ({
                    dayOfWeek: rule.dayOfWeek,
                    startTime: rule.startTime,
                    endTime: rule.endTime
                  }))}
                  busyAppointments={appointments.map((item) => ({
                    id: item.id,
                    startDate: formatDateOnlyInTimezone(item.startsAt, timezone),
                    startTime: timeValue(item.startsAt, timezone),
                    endDate: formatDateOnlyInTimezone(item.endsAt, timezone),
                    endTime: timeValue(item.endsAt, timezone),
                    customerName: item.customerName,
                    serviceName: item.service?.name || null
                  }))}
                  blockedTimes={blockedTimes.map((blockedTime) => ({
                    startDate: formatDateOnlyInTimezone(blockedTime.startsAt, timezone),
                    startTime: timeValue(blockedTime.startsAt, timezone),
                    endDate: formatDateOnlyInTimezone(blockedTime.endsAt, timezone),
                    endTime: timeValue(blockedTime.endsAt, timezone),
                    reason: blockedTime.reason
                  }))}
                />
              </div>
            );
          })}
          {!selectedDayAppointments.length && !selectedDayBlockedTimes.length ? (
            <EmptyState title="Nema termina ni blokada za ovaj dan" description="Odaberite drugi dan ili ručno dodajte novi termin." />
          ) : null}
        </CardContent>
      </Card>
      </div>
    </div>
  );
}

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-2.5 py-1 font-semibold text-slate-600 ring-1 ring-slate-200">
      <span className={`h-2 w-2 rounded-full ${className}`} />
      {label}
    </span>
  );
}

function parseMonth(value?: string) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})$/);
  if (match) return new Date(Number(match[1]), Number(match[2]) - 1, 1);
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

function isDateKey(value?: string): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

function calendarDays(month: Date) {
  const monthStart = new Date(month.getFullYear(), month.getMonth(), 1);
  const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const startOffset = isoDay(monthStart) - 1;
  const gridStart = addDays(monthStart, -startOffset);
  const days = [];
  for (let index = 0; index < 42; index += 1) {
    const date = addDays(gridStart, index);
    days.push({
      date,
      dateKey: formatDateOnly(date),
      dayNumber: date.getDate(),
      inMonth: date >= monthStart && date <= monthEnd,
      isToday: formatDateOnly(date) === formatDateOnly(new Date())
    });
  }
  return days;
}

function groupAppointmentsByDay(appointments: Array<{ startsAt: Date } & any>, timezone = DEFAULT_TIMEZONE) {
  const map = new Map<string, typeof appointments>();
  for (const appointment of appointments) {
    const key = formatDateOnlyInTimezone(appointment.startsAt, timezone);
    const existing = map.get(key) || [];
    existing.push(appointment);
    map.set(key, existing);
  }
  return map;
}

function parseDateOnly(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 0, 0, 0, 0);
}

function addDays(date: Date, days: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function addMonths(date: Date, months: number) {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function isoDay(date: Date) {
  const day = date.getDay();
  return day === 0 ? 7 : day;
}

function formatMonthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function formatDateOnly(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function monthLabel(date: Date) {
  return new Intl.DateTimeFormat("hr-HR", {
    month: "long",
    year: "numeric"
  }).format(date);
}

function formatReadableDate(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat("hr-HR", {
    dateStyle: "full"
  }).format(new Date(year, month - 1, day));
}

function groupBlockedTimesByDay(blockedTimes: Array<{ startsAt: Date; endsAt: Date } & any>, days: Array<{ dateKey: string }>, timezone = DEFAULT_TIMEZONE) {
  const map = new Map<string, typeof blockedTimes>();
  for (const blockedTime of blockedTimes) {
    const startKey = formatDateOnlyInTimezone(blockedTime.startsAt, timezone);
    const endKey = formatDateOnlyInTimezone(blockedTime.endsAt, timezone);
    for (const day of days) {
      if (day.dateKey < startKey || day.dateKey > endKey) continue;
      const existing = map.get(day.dateKey) || [];
      existing.push(blockedTime);
      map.set(day.dateKey, existing);
    }
  }
  return map;
}

function statusLabel(status: string) {
  return appointmentStatusOptions.find((option) => option.value === status)?.label || status;
}

function timeValue(date: Date, timezone = DEFAULT_TIMEZONE) {
  const values = dateTimePartsInTimezone(date, timezone);
  return `${values.hour}:${values.minute}`;
}

function timeLabel(date: Date, timezone = DEFAULT_TIMEZONE) {
  return new Intl.DateTimeFormat("hr-HR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
    hour12: false
  }).format(date);
}

function blockTimeLabel(blockedTime: { startsAt: Date; endsAt: Date }, timezone = DEFAULT_TIMEZONE) {
  return `${timeLabel(blockedTime.startsAt, timezone)} - ${timeLabel(blockedTime.endsAt, timezone)}`;
}
