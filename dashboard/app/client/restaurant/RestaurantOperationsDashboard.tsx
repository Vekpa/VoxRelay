"use client";

import {
  Armchair,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Loader2,
  Map,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  X,
  Users
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  cancelRestaurantReservationAction,
  saveRestaurantReservationAction
} from "./actions";

type RestaurantTable = {
  id: string;
  name: string;
  capacityMax: number;
  shape: "RECTANGLE" | "ROUND";
  positionX: number;
  positionY: number;
  width: number;
  height: number;
  rotation: number;
  isReservable: boolean;
};

type DiningArea = {
  id: string;
  name: string;
  canvasWidth: number;
  canvasHeight: number;
  tables: RestaurantTable[];
};

type Reservation = {
  id: string;
  date: string;
  startsAt: string;
  endsAt: string;
  startTime: string;
  endTime: string;
  customerName: string;
  customerPhone: string;
  partySize: number;
  status: string;
  notes: string;
  source: string;
  areaId: string | null;
  areaName: string;
  tableIds: string[];
  tableNames: string[];
};

type AvailabilityRule = {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
};

type BlockedTime = {
  id: string;
  startsAt: string;
  endsAt: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  reason: string;
};

type DayOption = {
  date: string;
  weekday: string;
  dayNumber: string;
  month: string;
  isToday: boolean;
};

const statusMeta: Record<string, { label: string; table: string; dot: string; badge: string }> = {
  PENDING: {
    label: "Na čekanju",
    table: "border-amber-400 bg-amber-50 text-amber-950",
    dot: "bg-amber-500",
    badge: "bg-amber-50 text-amber-700"
  },
  CONFIRMED: {
    label: "Potvrđeno",
    table: "border-blue-500 bg-blue-50 text-blue-950",
    dot: "bg-blue-500",
    badge: "bg-blue-50 text-blue-700"
  },
  ARRIVING: {
    label: "Uskoro dolaze",
    table: "border-violet-500 bg-violet-50 text-violet-950",
    dot: "bg-violet-500",
    badge: "bg-violet-50 text-violet-700"
  },
  SEATED: {
    label: "Za stolom",
    table: "border-emerald-600 bg-emerald-100 text-emerald-950",
    dot: "bg-emerald-600",
    badge: "bg-emerald-100 text-emerald-800"
  },
  NEEDS_REVIEW: {
    label: "Treba provjeru",
    table: "border-red-500 bg-red-50 text-red-950",
    dot: "bg-red-500",
    badge: "bg-red-50 text-red-700"
  },
  COMPLETED: {
    label: "Završeno",
    table: "border-slate-400 bg-slate-100 text-slate-600",
    dot: "bg-slate-400",
    badge: "bg-slate-100 text-slate-600"
  }
};

export function RestaurantOperationsDashboard({
  businessName,
  timezone,
  defaultReservationMinutes,
  days,
  areas,
  reservations,
  blockedTimes,
  availabilityRules,
  initialDate
}: {
  businessName: string;
  timezone: string;
  defaultReservationMinutes: number;
  days: DayOption[];
  areas: DiningArea[];
  reservations: Reservation[];
  blockedTimes: BlockedTime[];
  availabilityRules: AvailabilityRule[];
  initialDate: string;
}) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [selectedAreaId, setSelectedAreaId] = useState(areas[0]?.id || "");
  const [selectedTableId, setSelectedTableId] = useState(areas[0]?.tables[0]?.id || "");
  const [editingReservation, setEditingReservation] = useState<Reservation | null>(null);
  const [reservationFormOpen, setReservationFormOpen] = useState(false);
  const timeOptions = useMemo(
    () => buildTimeOptions(selectedDate, availabilityRules),
    [selectedDate, availabilityRules]
  );
  const [selectedTime, setSelectedTime] = useState(() => nearestTime(timeOptions, currentTime(timezone)));

  const selectedArea = areas.find((area) => area.id === selectedAreaId) || areas[0];
  const selectedTable = selectedArea?.tables.find((table) => table.id === selectedTableId) || null;
  const dayReservations = useMemo(
    () => reservations.filter((reservation) => reservation.date === selectedDate),
    [reservations, selectedDate]
  );
  const selectedDayBlocks = useMemo(
    () => blockedTimes.filter((blockedTime) =>
      blockedTime.startDate <= selectedDate && blockedTime.endDate >= selectedDate
    ),
    [blockedTimes, selectedDate]
  );
  const selectedTableReservations = useMemo(
    () => selectedTable
      ? dayReservations.filter((reservation) => reservation.tableIds.includes(selectedTable.id))
      : [],
    [dayReservations, selectedTable]
  );

  useEffect(() => {
    setSelectedDate(initialDate);
  }, [initialDate]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      startRefresh(() => router.refresh());
    }, 30000);
    return () => window.clearInterval(interval);
  }, [router]);

  useEffect(() => {
    const options = buildTimeOptions(selectedDate, availabilityRules);
    if (!options.includes(selectedTime)) {
      setSelectedTime(nearestTime(options, currentTime(timezone)));
    }
  }, [selectedDate, selectedTime, availabilityRules, timezone]);

  const occupiedTableIds = new Set(
    dayReservations
      .filter((reservation) => reservationActiveAt(reservation, selectedTime))
      .flatMap((reservation) => reservation.tableIds)
  );
  const activeReservationIds = new Set(
    dayReservations
      .filter((reservation) => reservationActiveAt(reservation, selectedTime))
      .map((reservation) => reservation.id)
  );
  const allTables = areas.flatMap((area) => area.tables).filter((table) => table.isReservable);
  const activeReservations = dayReservations.filter((reservation) => activeReservationIds.has(reservation.id));
  const reviewCount = dayReservations.filter((reservation) => reservation.status === "NEEDS_REVIEW").length;
  const selectedDay = days.find((day) => day.date === selectedDate);

  function selectReservation(reservation: Reservation) {
    setSelectedTime(reservation.startTime);
    if (reservation.areaId) setSelectedAreaId(reservation.areaId);
    if (reservation.tableIds[0]) setSelectedTableId(reservation.tableIds[0]);
  }

  function changeDay(direction: number) {
    const currentIndex = days.findIndex((day) => day.date === selectedDate);
    const next = days[currentIndex + direction];
    if (next) setSelectedDate(next.date);
  }

  return (
    <div className="grid gap-5">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-blue-700">
            <Map className="h-3.5 w-3.5" />
            Operativni pregled restorana
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{businessName}</h1>
          <p className="mt-1 text-sm text-slate-500">
            Stolovi, dolasci i dnevne rezervacije u stvarnom vremenu. Standardno trajanje: {formatDuration(defaultReservationMinutes)}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative">
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="date"
              value={selectedDate}
              onChange={(event) => {
                const date = event.target.value;
                if (!date) return;
                setSelectedDate(date);
                startRefresh(() => router.push(`/client?date=${date}`));
              }}
              className="h-10 rounded-md border border-slate-200 bg-white pl-9 pr-3 text-sm font-semibold text-slate-700 shadow-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              aria-label="Odaberite datum pregleda"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              const today = localDateValue(new Date(), timezone);
              setSelectedDate(today);
              startRefresh(() => router.push(`/client?date=${today}`));
            }}
            className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Danas
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingReservation(null);
              setReservationFormOpen(true);
            }}
            className="flex h-10 items-center gap-2 rounded-md bg-slate-950 px-3.5 text-sm font-semibold text-white shadow-sm hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Nova rezervacija
          </button>
          <button
            type="button"
            onClick={() => startRefresh(() => router.refresh())}
            className="flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 shadow-sm"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
            {isRefreshing ? "Osvježavanje" : "Osvježi"}
          </button>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Metric label="Rezervacija" value={dayReservations.length} detail={selectedDay?.isToday ? "danas" : selectedDay?.month || ""} tone="blue" />
        <Metric label="Najavljenih gostiju" value={sumGuests(dayReservations)} detail="ukupno za dan" tone="slate" />
        <Metric label={`Zauzeto u ${selectedTime}`} value={occupiedTableIds.size} detail={`${activeReservations.length} aktivnih rezervacija`} tone="emerald" />
        <Metric label="Slobodnih stolova" value={Math.max(0, allTables.length - occupiedTableIds.size)} detail={`od ${allTables.length} aktivnih`} tone="slate" />
        <Metric label="Treba provjeru" value={reviewCount} detail={reviewCount ? "potrebna akcija" : "sve je u redu"} tone={reviewCount ? "red" : "slate"} />
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => changeDay(-1)}
            disabled={days[0]?.date === selectedDate}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-slate-200 text-slate-500 disabled:opacity-30"
            aria-label="Prethodni dan"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          {days.map((day) => (
            <button
              key={day.date}
              type="button"
              onClick={() => setSelectedDate(day.date)}
              className={`min-w-[86px] flex-1 rounded-md border px-3 py-2 text-center transition ${
                selectedDate === day.date
                  ? "border-slate-950 bg-slate-950 text-white"
                  : "border-transparent bg-slate-50 text-slate-600 hover:border-slate-200 hover:bg-white"
              }`}
            >
              <span className="block text-[10px] font-bold uppercase">{day.weekday}</span>
              <span className="mt-0.5 block text-lg font-black">{day.dayNumber}</span>
              <span className="block text-[10px] opacity-70">{day.month}</span>
              {blockedTimes.some((blockedTime) =>
                blockedTime.startDate <= day.date && blockedTime.endDate >= day.date
              ) ? (
                <span className={`mx-auto mt-1 block h-1.5 w-1.5 rounded-full ${
                  selectedDate === day.date ? "bg-amber-300" : "bg-amber-500"
                }`} />
              ) : null}
            </button>
          ))}
          <button
            type="button"
            onClick={() => changeDay(1)}
            disabled={days.at(-1)?.date === selectedDate}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-slate-200 text-slate-500 disabled:opacity-30"
            aria-label="Sljedeći dan"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      {selectedDayBlocks.length ? (
        <section className="grid gap-2 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 shadow-sm">
          <div className="font-bold">Blokirano vrijeme za odabrani dan</div>
          {selectedDayBlocks.map((blockedTime) => (
            <div key={blockedTime.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{blockedTime.reason}</span>
              <span className="font-semibold">
                {blockedTime.startDate === selectedDate ? blockedTime.startTime : "00:00"} -{" "}
                {blockedTime.endDate === selectedDate ? blockedTime.endTime : "24:00"}
              </span>
            </div>
          ))}
        </section>
      ) : null}

      <div className="grid min-w-0 gap-5 2xl:grid-cols-[minmax(0,1fr)_390px]">
        <section className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
            <div>
              <h2 className="font-bold text-slate-950">Raspored stolova</h2>
              <p className="text-xs text-slate-500">Odaberite vrijeme i kliknite stol za njegov dnevni raspored.</p>
            </div>
            <div className="flex gap-2 overflow-x-auto">
              {areas.map((area) => (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => {
                    setSelectedAreaId(area.id);
                    setSelectedTableId(area.tables[0]?.id || "");
                  }}
                  className={`shrink-0 rounded-md px-3 py-2 text-xs font-semibold ${
                    selectedArea?.id === area.id ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {area.name}
                </button>
              ))}
            </div>
          </div>

          <div className="border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2 overflow-x-auto">
              <Clock3 className="h-4 w-4 shrink-0 text-slate-400" />
              {timeOptions.map((time) => (
                <button
                  key={time}
                  type="button"
                  onClick={() => setSelectedTime(time)}
                  className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold ${
                    selectedTime === time ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {time}
                </button>
              ))}
              {!timeOptions.length ? <span className="text-xs text-slate-500">Nema radnog vremena za ovaj dan.</span> : null}
            </div>
          </div>

          {selectedArea ? (
            <OperationalFloorPlan
              area={selectedArea}
              reservations={dayReservations}
              selectedTime={selectedTime}
              selectedTableId={selectedTableId}
              onSelectTable={setSelectedTableId}
            />
          ) : (
            <div className="grid min-h-96 place-items-center text-center text-sm text-slate-500">
              Restoran još nema postavljenu prostoriju.
            </div>
          )}

          <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            <Legend color="bg-white border border-emerald-400" label="Slobodno" />
            <Legend color="bg-blue-500" label="Potvrđena rezervacija" />
            <Legend color="bg-emerald-600" label="Za stolom" />
            <Legend color="bg-violet-500" label="Uskoro dolaze" />
            <Legend color="bg-red-500" label="Treba provjeru" />
          </div>
        </section>

        <aside className="grid content-start gap-5">
          <TableSchedule
            table={selectedTable}
            reservations={selectedTableReservations}
            selectedDateLabel={selectedDay ? `${selectedDay.dayNumber}. ${selectedDay.month}` : selectedDate}
            onSelectReservation={selectReservation}
            onEditReservation={(reservation) => {
              setEditingReservation(reservation);
              setReservationFormOpen(true);
            }}
          />
          <DayReservationList
            reservations={dayReservations}
            onSelectReservation={selectReservation}
            onEditReservation={(reservation) => {
              setEditingReservation(reservation);
              setReservationFormOpen(true);
            }}
          />
        </aside>
      </div>

      {reservationFormOpen ? (
        <ReservationFormModal
          areas={areas}
          initialDate={selectedDate}
          initialTime={selectedTime}
          defaultReservationMinutes={defaultReservationMinutes}
          reservation={editingReservation}
          onClose={() => setReservationFormOpen(false)}
          onSaved={() => {
            setReservationFormOpen(false);
            startRefresh(() => router.refresh());
          }}
        />
      ) : null}
    </div>
  );
}

function OperationalFloorPlan({
  area,
  reservations,
  selectedTime,
  selectedTableId,
  onSelectTable
}: {
  area: DiningArea;
  reservations: Reservation[];
  selectedTime: string;
  selectedTableId: string;
  onSelectTable: (id: string) => void;
}) {
  return (
    <div className="overflow-auto bg-slate-100 p-3 sm:p-5">
      <div
        className="relative mx-auto min-w-[700px] overflow-hidden rounded-md border border-slate-300 bg-white shadow-inner"
        style={{
          aspectRatio: `${area.canvasWidth} / ${area.canvasHeight}`,
          maxWidth: `${Math.max(area.canvasWidth, 1100)}px`,
          backgroundImage:
            "linear-gradient(to right, rgb(226 232 240 / .55) 1px, transparent 1px), linear-gradient(to bottom, rgb(226 232 240 / .55) 1px, transparent 1px)",
          backgroundSize: "32px 32px"
        }}
      >
        <div className="absolute left-3 top-3 rounded bg-slate-950/80 px-2 py-1 text-[10px] font-bold uppercase text-white">
          {area.name}
        </div>
        {area.tables.map((table) => {
          const tableReservations = reservations.filter((reservation) => reservation.tableIds.includes(table.id));
          const activeReservation = tableReservations.find((reservation) => reservationActiveAt(reservation, selectedTime));
          const nextReservation = tableReservations.find(
            (reservation) => reservationBlocksTable(reservation) && reservation.startTime >= selectedTime
          );
          const meta = activeReservation ? statusMeta[activeReservation.status] || statusMeta.CONFIRMED : null;
          return (
            <button
              key={table.id}
              type="button"
              onClick={() => onSelectTable(table.id)}
              className={`absolute flex flex-col items-center justify-center border-2 shadow-sm transition ${
                table.shape === "ROUND" ? "rounded-full" : "rounded-md"
              } ${
                !table.isReservable
                  ? "border-slate-300 bg-slate-100 text-slate-400"
                  : meta?.table || "border-emerald-400 bg-white text-slate-900 hover:border-emerald-600"
              } ${
                selectedTableId === table.id ? "z-10 ring-4 ring-blue-200 ring-offset-2" : "hover:z-10 hover:-translate-y-0.5 hover:shadow-lg"
              }`}
              style={{
                left: `${(table.positionX / area.canvasWidth) * 100}%`,
                top: `${(table.positionY / area.canvasHeight) * 100}%`,
                width: `${(table.width / area.canvasWidth) * 100}%`,
                height: `${(table.height / area.canvasHeight) * 100}%`,
                transform: `rotate(${table.rotation}deg)`
              }}
              aria-label={`Stol ${table.name}, ${tableReservations.length} rezervacija`}
            >
              <span className="text-sm font-black">{table.name}</span>
              <span className="mt-0.5 flex items-center gap-1 text-[9px] font-semibold opacity-70">
                <Users className="h-2.5 w-2.5" />
                {activeReservation?.partySize || table.capacityMax}
              </span>
              <span className="mt-1 max-w-[88%] truncate text-[9px] font-bold">
                {activeReservation
                  ? `${activeReservation.startTime} · ${activeReservation.customerName}`
                  : nextReservation
                    ? `sljedeće ${nextReservation.startTime}`
                    : tableReservations.length
                      ? `${tableReservations.length} rez. danas`
                      : "slobodno"}
              </span>
            </button>
          );
        })}
        {!area.tables.length ? (
          <div className="absolute inset-0 grid place-items-center text-center">
            <div>
              <Armchair className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-500">U ovoj prostoriji još nema stolova.</p>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TableSchedule({
  table,
  reservations,
  selectedDateLabel,
  onSelectReservation,
  onEditReservation
}: {
  table: RestaurantTable | null;
  reservations: Reservation[];
  selectedDateLabel: string;
  onSelectReservation: (reservation: Reservation) => void;
  onEditReservation: (reservation: Reservation) => void;
}) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 p-4">
        <div className="text-xs font-bold uppercase text-slate-400">Dnevni raspored</div>
        <h2 className="mt-1 text-lg font-bold text-slate-950">
          {table ? `Stol ${table.name}` : "Odaberite stol"}
        </h2>
        <p className="text-xs text-slate-500">{selectedDateLabel}</p>
      </div>
      <div className="grid gap-2 p-4">
        {table && reservations.map((reservation) => (
          <div
            key={reservation.id}
            className="grid grid-cols-[54px_1fr_auto] gap-3 rounded-md border border-slate-200 p-3 text-left hover:border-blue-300 hover:bg-blue-50/40"
          >
            <button type="button" onClick={() => onSelectReservation(reservation)} className="text-left">
              <span className="text-sm font-black text-slate-950">{reservation.startTime}</span>
            </button>
            <button type="button" onClick={() => onSelectReservation(reservation)} className="min-w-0 text-left">
              <div className="truncate text-sm font-semibold text-slate-900">{reservation.customerName}</div>
              <div className="mt-0.5 text-xs text-slate-500">
                {reservation.partySize} gostiju · do {reservation.endTime}
              </div>
              <span className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${(statusMeta[reservation.status] || statusMeta.CONFIRMED).badge}`}>
                {(statusMeta[reservation.status] || statusMeta.CONFIRMED).label}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onEditReservation(reservation)}
              className="grid h-8 w-8 place-items-center rounded-md border border-slate-200 bg-white text-slate-500 hover:border-blue-300 hover:text-blue-700"
              aria-label={`Uredi rezervaciju ${reservation.customerName}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        {table && !reservations.length ? (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 p-5 text-center">
            <Armchair className="mx-auto h-6 w-6 text-emerald-600" />
            <div className="mt-2 text-sm font-bold text-emerald-950">Nema rezervacija</div>
            <p className="mt-1 text-xs text-emerald-700">Stol je cijeli dan slobodan.</p>
          </div>
        ) : null}
        {!table ? <p className="py-8 text-center text-sm text-slate-500">Kliknite stol na tlocrtu.</p> : null}
      </div>
    </section>
  );
}

function DayReservationList({
  reservations,
  onSelectReservation,
  onEditReservation
}: {
  reservations: Reservation[];
  onSelectReservation: (reservation: Reservation) => void;
  onEditReservation: (reservation: Reservation) => void;
}) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 p-4">
        <div>
          <h2 className="font-bold text-slate-950">Sve rezervacije</h2>
          <p className="text-xs text-slate-500">{reservations.length} za odabrani dan</p>
        </div>
        <CalendarDays className="h-4 w-4 text-slate-400" />
      </div>
      <div className="max-h-[430px] divide-y divide-slate-100 overflow-y-auto">
        {reservations.map((reservation) => {
          const meta = statusMeta[reservation.status] || statusMeta.CONFIRMED;
          return (
            <div
              key={reservation.id}
              className="flex w-full items-center gap-3 p-3.5 text-left hover:bg-slate-50"
            >
              <button type="button" onClick={() => onSelectReservation(reservation)} className="w-12 text-left text-sm font-black text-slate-950">
                {reservation.startTime}
              </button>
              <button type="button" onClick={() => onSelectReservation(reservation)} className="min-w-0 flex-1 text-left">
                <div className="truncate text-sm font-semibold text-slate-900">{reservation.customerName}</div>
                <div className="mt-0.5 truncate text-xs text-slate-500">
                  {reservation.partySize} gostiju · {reservation.tableNames.length ? `stol ${reservation.tableNames.join(" + ")}` : "stol nije dodijeljen"}
                </div>
              </button>
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dot}`} title={meta.label} />
              <button
                type="button"
                onClick={() => onEditReservation(reservation)}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-slate-200 bg-white text-slate-500 hover:border-blue-300 hover:text-blue-700"
                aria-label={`Uredi rezervaciju ${reservation.customerName}`}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
        {!reservations.length ? (
          <div className="p-8 text-center">
            <CalendarDays className="mx-auto h-7 w-7 text-slate-300" />
            <p className="mt-2 text-sm text-slate-500">Nema rezervacija za ovaj dan.</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function ReservationFormModal({
  areas,
  initialDate,
  initialTime,
  defaultReservationMinutes,
  reservation,
  onClose,
  onSaved
}: {
  areas: DiningArea[];
  initialDate: string;
  initialTime: string;
  defaultReservationMinutes: number;
  reservation: Reservation | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    date: reservation?.date || initialDate,
    time: reservation?.startTime || initialTime,
    customerName: reservation?.customerName === "Rezervacija" ? "" : reservation?.customerName || "",
    customerPhone: reservation?.customerPhone || "",
    partySize: String(reservation?.partySize || 2),
    areaId: reservation?.areaId || "",
    tableId: reservation?.tableIds[0] || "AUTO",
    notes: reservation?.notes || "",
    status: reservation?.status || "CONFIRMED"
  });

  const visibleAreas = form.areaId ? areas.filter((area) => area.id === form.areaId) : areas;
  const inputClass =
    "h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

  function update(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
    setError("");
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    startTransition(async () => {
      const result = await saveRestaurantReservationAction({
        reservationId: reservation?.id,
        date: form.date,
        time: form.time,
        customerName: form.customerName,
        customerPhone: form.customerPhone,
        partySize: Number(form.partySize),
        areaId: form.areaId || undefined,
        tableId: form.tableId,
        notes: form.notes,
        status: form.status as any
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onSaved();
    });
  }

  function cancelReservation() {
    if (!reservation || !window.confirm("Otkazati ovu rezervaciju? Stol će ponovno postati slobodan.")) return;
    setError("");
    startTransition(async () => {
      const result = await cancelRestaurantReservationAction(reservation.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onSaved();
    });
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/45 p-3 backdrop-blur-[2px]">
      <section className="max-h-[94vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-2xl">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4">
          <div>
            <div className="text-xs font-bold uppercase text-blue-700">
              {reservation ? "Uređivanje rezervacije" : "Nova rezervacija"}
            </div>
            <h2 className="mt-0.5 text-xl font-bold text-slate-950">
              {reservation ? reservation.customerName : "Ručno dodajte gosta"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="grid h-9 w-9 place-items-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50"
            aria-label="Zatvori"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <form onSubmit={submit} className="grid gap-5 p-5">
          {error ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
              {error}
            </div>
          ) : null}

          <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            Rezervacija će trajati <strong className="text-slate-900">{formatDuration(defaultReservationMinutes)}</strong>. Trajanje se mijenja u Postavkama restorana.
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Datum">
              <input className={inputClass} type="date" required value={form.date} onChange={(event) => update("date", event.target.value)} />
            </Field>
            <Field label="Vrijeme">
              <select className={inputClass} required value={form.time} onChange={(event) => update("time", event.target.value)}>
                {quarterHourOptions().map((time) => <option key={time} value={time}>{time}</option>)}
              </select>
            </Field>
            <Field label="Ime i prezime gosta">
              <input className={inputClass} required value={form.customerName} onChange={(event) => update("customerName", event.target.value)} />
            </Field>
            <Field label="Broj telefona">
              <input className={inputClass} inputMode="tel" required value={form.customerPhone} onChange={(event) => update("customerPhone", event.target.value)} />
            </Field>
            <Field label="Broj gostiju">
              <input className={inputClass} type="number" min={1} max={100} required value={form.partySize} onChange={(event) => update("partySize", event.target.value)} />
            </Field>
            <Field label="Status">
              <select className={inputClass} value={form.status} onChange={(event) => update("status", event.target.value)}>
                <option value="PENDING">Na čekanju</option>
                <option value="CONFIRMED">Potvrđeno</option>
                <option value="ARRIVING">Uskoro dolaze</option>
                <option value="SEATED">Za stolom</option>
                <option value="COMPLETED">Završeno</option>
                <option value="NO_SHOW">Nije došao</option>
                <option value="NEEDS_REVIEW">Treba provjeru</option>
              </select>
            </Field>
            <Field label="Prostorija">
              <select
                className={inputClass}
                value={form.areaId}
                onChange={(event) => {
                  setForm((current) => ({ ...current, areaId: event.target.value, tableId: "AUTO" }));
                  setError("");
                }}
              >
                <option value="">Sve prostorije</option>
                {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
              </select>
            </Field>
            <Field label="Stol">
              <select className={inputClass} value={form.tableId} onChange={(event) => update("tableId", event.target.value)}>
                <option value="AUTO">Automatski odaberi najbolji stol</option>
                {visibleAreas.map((area) => (
                  <optgroup key={area.id} label={area.name}>
                    {area.tables.filter((table) => table.isReservable).map((table) => (
                      <option key={table.id} value={table.id}>
                        Stol {table.name} · do {table.capacityMax} gostiju
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Napomena">
            <textarea
              className="min-h-24 w-full resize-y rounded-md border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              value={form.notes}
              onChange={(event) => update("notes", event.target.value)}
              placeholder="Dječja stolica, terasa, alergije..."
            />
          </Field>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <div>
              {reservation && reservation.status !== "CANCELLED" ? (
                <button
                  type="button"
                  onClick={cancelReservation}
                  disabled={isPending}
                  className="h-10 rounded-md px-3 text-sm font-semibold text-red-700 hover:bg-red-50"
                >
                  Otkaži rezervaciju
                </button>
              ) : null}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} disabled={isPending} className="h-10 rounded-md border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                Zatvori
              </button>
              <button type="submit" disabled={isPending} className="flex h-10 items-center gap-2 rounded-md bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {isPending ? "Provjera..." : "Spremi rezervaciju"}
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
      <span>{label}</span>
      {children}
    </label>
  );
}

function Metric({
  label,
  value,
  detail,
  tone
}: {
  label: string;
  value: number;
  detail: string;
  tone: "blue" | "slate" | "emerald" | "red";
}) {
  const tones = {
    blue: "border-blue-200 bg-blue-50/70",
    slate: "border-slate-200 bg-white",
    emerald: "border-emerald-200 bg-emerald-50/70",
    red: "border-red-200 bg-red-50/70"
  };
  return (
    <article className={`rounded-lg border p-3.5 shadow-sm ${tones[tone]}`}>
      <div className="truncate text-[11px] font-bold uppercase text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-black text-slate-950">{value}</div>
      <div className="mt-1 truncate text-[11px] font-medium text-slate-500">{detail}</div>
    </article>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
      {label}
    </span>
  );
}

function buildTimeOptions(date: string, rules: AvailabilityRule[]) {
  const day = isoDayOfWeek(date);
  const dayRules = rules.filter((rule) => rule.dayOfWeek === day);
  const options = new Set<string>();
  for (const rule of dayRules) {
    const start = minutes(rule.startTime);
    const end = minutes(rule.endTime);
    for (let value = start; value < end; value += 30) options.add(clock(value));
  }
  return [...options].sort();
}

function nearestTime(options: string[], target: string) {
  if (!options.length) return target;
  const targetMinutes = minutes(target);
  return options.reduce((best, option) =>
    Math.abs(minutes(option) - targetMinutes) < Math.abs(minutes(best) - targetMinutes) ? option : best
  , options[0]);
}

function currentTime(timezone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(new Date());
}

function localDateValue(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function reservationActiveAt(reservation: Reservation, time: string) {
  if (!reservationBlocksTable(reservation)) return false;
  const selected = minutes(time);
  return selected >= minutes(reservation.startTime) && selected < minutes(reservation.endTime);
}

function reservationBlocksTable(reservation: Reservation) {
  return !["COMPLETED", "CANCELLED", "NO_SHOW"].includes(reservation.status);
}

function minutes(value: string) {
  const [hours, mins] = value.split(":").map(Number);
  return hours * 60 + (mins || 0);
}

function clock(value: number) {
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

function quarterHourOptions() {
  return Array.from({ length: 96 }, (_, index) => clock(index * 15));
}

function isoDayOfWeek(date: string) {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

function sumGuests(reservations: Reservation[]) {
  return reservations.reduce((sum, reservation) => sum + reservation.partySize, 0);
}

function formatDuration(minutes: number) {
  if (minutes < 60) return `${minutes} minuta`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!remainder) return hours === 1 ? "1 sat" : `${hours} sata`;
  return `${hours} ${hours === 1 ? "sat" : "sata"} i ${remainder} minuta`;
}
