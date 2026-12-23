"use client";

import {
  Armchair,
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleUserRound,
  Clock3,
  Grid2X2,
  LayoutDashboard,
  ListFilter,
  Map,
  Menu,
  MessageSquareText,
  MoreHorizontal,
  Phone,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Users,
  UtensilsCrossed,
  X
} from "lucide-react";
import { useMemo, useState } from "react";

type ReservationStatus = "seated" | "confirmed" | "arriving" | "review";
type Zone = "Glavna sala" | "Terasa" | "VIP";

type Reservation = {
  id: string;
  time: string;
  endTime: string;
  guest: string;
  phone: string;
  partySize: number;
  tableIds: string[];
  zone: Zone;
  status: ReservationStatus;
  source: "AI poziv" | "Ručno";
  note?: string;
};

type RestaurantTable = {
  id: string;
  number: string;
  seats: number;
  zone: Zone;
  x: number;
  y: number;
  width: number;
  height: number;
  shape: "round" | "rectangle";
  rotation?: number;
  disabled?: boolean;
};

const days = [
  { day: "Pon", date: "8", label: "8. lipnja" },
  { day: "Uto", date: "9", label: "9. lipnja" },
  { day: "Sri", date: "10", label: "10. lipnja" },
  { day: "Čet", date: "11", label: "11. lipnja" },
  { day: "Pet", date: "12", label: "12. lipnja" },
  { day: "Sub", date: "13", label: "13. lipnja" },
  { day: "Ned", date: "14", label: "14. lipnja" }
];

const tables: RestaurantTable[] = [
  { id: "t1", number: "01", seats: 2, zone: "Glavna sala", x: 8, y: 11, width: 13, height: 19, shape: "rectangle" },
  { id: "t2", number: "02", seats: 4, zone: "Glavna sala", x: 28, y: 10, width: 17, height: 20, shape: "rectangle" },
  { id: "t3", number: "03", seats: 4, zone: "Glavna sala", x: 53, y: 10, width: 17, height: 20, shape: "rectangle" },
  { id: "t4", number: "04", seats: 6, zone: "Glavna sala", x: 76, y: 9, width: 16, height: 22, shape: "rectangle" },
  { id: "t5", number: "05", seats: 2, zone: "Glavna sala", x: 9, y: 48, width: 13, height: 19, shape: "round" },
  { id: "t6", number: "06", seats: 4, zone: "Glavna sala", x: 31, y: 45, width: 17, height: 22, shape: "round" },
  { id: "t7", number: "07", seats: 8, zone: "Glavna sala", x: 58, y: 44, width: 31, height: 23, shape: "rectangle" },
  { id: "t8", number: "T1", seats: 2, zone: "Terasa", x: 9, y: 78, width: 13, height: 16, shape: "round" },
  { id: "t9", number: "T2", seats: 4, zone: "Terasa", x: 31, y: 76, width: 17, height: 18, shape: "round" },
  { id: "t10", number: "T3", seats: 4, zone: "Terasa", x: 57, y: 76, width: 17, height: 18, shape: "round" },
  { id: "t11", number: "T4", seats: 6, zone: "Terasa", x: 79, y: 75, width: 15, height: 19, shape: "rectangle" }
];

const reservations: Reservation[] = [
  {
    id: "r1",
    time: "18:00",
    endTime: "19:30",
    guest: "Gost 1",
    phone: "+1 202 555 0140",
    partySize: 2,
    tableIds: ["t1"],
    zone: "Glavna sala",
    status: "seated",
    source: "AI poziv",
    note: "Bez glutena"
  },
  {
    id: "r2",
    time: "18:30",
    endTime: "20:00",
    guest: "Gost 2",
    phone: "+1 202 555 0141",
    partySize: 4,
    tableIds: ["t3"],
    zone: "Glavna sala",
    status: "seated",
    source: "Ručno"
  },
  {
    id: "r3",
    time: "19:00",
    endTime: "20:30",
    guest: "Gost 3",
    phone: "+1 202 555 0142",
    partySize: 6,
    tableIds: ["t4"],
    zone: "Glavna sala",
    status: "arriving",
    source: "AI poziv",
    note: "Rođendan, dječja stolica"
  },
  {
    id: "r4",
    time: "19:15",
    endTime: "20:45",
    guest: "Gost 4",
    phone: "+1 202 555 0143",
    partySize: 4,
    tableIds: ["t9"],
    zone: "Terasa",
    status: "confirmed",
    source: "AI poziv"
  },
  {
    id: "r5",
    time: "19:30",
    endTime: "21:30",
    guest: "Gost 5",
    phone: "+1 202 555 0144",
    partySize: 8,
    tableIds: ["t7"],
    zone: "Glavna sala",
    status: "confirmed",
    source: "AI poziv",
    note: "Godišnjica"
  },
  {
    id: "r6",
    time: "20:00",
    endTime: "21:30",
    guest: "Gost 6",
    phone: "+1 202 555 0145",
    partySize: 5,
    tableIds: ["t11"],
    zone: "Terasa",
    status: "review",
    source: "AI poziv",
    note: "Gost traži stol uz rub terase"
  }
];

const timeOptions = ["18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00"];

const statusMeta = {
  seated: { label: "Za stolom", dot: "bg-blue-500", badge: "border-blue-200 bg-blue-50 text-blue-700" },
  arriving: { label: "Uskoro dolaze", dot: "bg-amber-500", badge: "border-amber-200 bg-amber-50 text-amber-700" },
  confirmed: { label: "Potvrđeno", dot: "bg-emerald-500", badge: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  review: { label: "Treba provjeru", dot: "bg-violet-500", badge: "border-violet-200 bg-violet-50 text-violet-700" }
};

export function RestaurantDashboardPreview() {
  const [selectedDay, setSelectedDay] = useState(2);
  const [selectedTime, setSelectedTime] = useState("19:00");
  const [selectedZone, setSelectedZone] = useState<"Sve zone" | Zone>("Sve zone");
  const [selectedTableId, setSelectedTableId] = useState("t4");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [view, setView] = useState<"floor" | "list">("floor");

  const selectedTable = tables.find((table) => table.id === selectedTableId) || tables[0];
  const selectedReservation = reservationForTable(selectedTable.id, selectedTime);
  const visibleReservations = useMemo(
    () =>
      reservations.filter(
        (reservation) =>
          (selectedZone === "Sve zone" || reservation.zone === selectedZone) &&
          timeToMinutes(reservation.endTime) > timeToMinutes(selectedTime)
      ),
    [selectedTime, selectedZone]
  );

  const occupiedAtTime = tables.filter((table) => reservationForTable(table.id, selectedTime)).length;
  const seatedGuests = reservations
    .filter((reservation) => reservation.status === "seated")
    .reduce((sum, reservation) => sum + reservation.partySize, 0);

  return (
    <div className="min-h-screen bg-[#f4f6f8] text-slate-950">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="flex h-16 items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen((open) => !open)}
              className="grid h-9 w-9 place-items-center rounded-md border border-slate-200 text-slate-600 lg:hidden"
              aria-label="Otvori navigaciju"
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div className="grid h-9 w-9 place-items-center rounded-md bg-slate-950 text-white">
              <UtensilsCrossed className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-bold">Restoran Lumina</div>
              <div className="text-xs text-slate-500">Zagreb · Restaurant Pro</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 sm:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              AI prima pozive
            </div>
            <button className="relative grid h-9 w-9 place-items-center rounded-md border border-slate-200 bg-white text-slate-600" type="button" aria-label="Obavijesti">
              <Bell className="h-4 w-4" />
              <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-red-500" />
            </button>
            <button className="flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 text-sm font-semibold" type="button">
              <CircleUserRound className="h-4 w-4 text-slate-500" />
              <span className="hidden sm:inline">Marina</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>
          </div>
        </div>
      </header>

      <div className="flex">
        <aside className={`${mobileNavOpen ? "fixed inset-x-0 top-16 z-30 block border-b shadow-lg" : "hidden"} min-h-[calc(100vh-64px)] w-full border-r border-slate-200 bg-white p-3 lg:sticky lg:top-16 lg:block lg:w-56 lg:self-start lg:shadow-none`}>
          <nav className="grid gap-1">
            <NavButton icon={LayoutDashboard} label="Pregled smjene" />
            <NavButton icon={Map} label="Tlocrt i stolovi" active />
            <NavButton icon={CalendarDays} label="Rezervacije" />
            <NavButton icon={Users} label="Gosti" />
            <NavButton icon={Phone} label="Pozivi" badge="2" />
            <NavButton icon={MessageSquareText} label="Poruke" />
          </nav>
          <div className="my-4 border-t border-slate-100" />
          <nav className="grid gap-1">
            <NavButton icon={Clock3} label="Radno vrijeme" />
            <NavButton icon={SlidersHorizontal} label="Pravila rezervacija" />
            <NavButton icon={Grid2X2} label="Editor tlocrta" />
            <NavButton icon={Settings} label="Postavke" />
          </nav>
          <div className="mt-6 rounded-md border border-blue-100 bg-blue-50 p-3">
            <div className="flex items-center gap-2 text-xs font-bold text-blue-800">
              <Sparkles className="h-3.5 w-3.5" />
              AI danas
            </div>
            <div className="mt-2 text-2xl font-bold text-blue-950">17</div>
            <p className="text-xs leading-5 text-blue-700">obrađenih poziva i 9 novih rezervacija</p>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8">
          <div className="mx-auto grid max-w-[1540px] gap-5">
            <section className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase text-slate-500">
                  <span>Operativni prikaz</span>
                  <span className="h-1 w-1 rounded-full bg-slate-300" />
                  <span>{days[selectedDay].label} 2026.</span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Večernja smjena</h1>
                <p className="mt-1 text-sm text-slate-500">Stolovi, dolasci i rezervacije na jednom mjestu.</p>
              </div>
              <div className="flex gap-2">
                <button className="flex h-10 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 shadow-sm" type="button">
                  <ListFilter className="h-4 w-4" />
                  Filteri
                </button>
                <button className="flex h-10 items-center gap-2 rounded-md bg-slate-950 px-4 text-sm font-semibold text-white shadow-sm" type="button">
                  <Plus className="h-4 w-4" />
                  Nova rezervacija
                </button>
              </div>
            </section>

            <section className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
              <Metric label="Rezervacija danas" value="28" detail="+9 preko AI-ja" tone="blue" />
              <Metric label="Najavljenih gostiju" value="94" detail="73% kapaciteta" tone="slate" />
              <Metric label="Trenutno za stolom" value={String(seatedGuests)} detail="6 aktivnih stolova" tone="slate" />
              <Metric label="Dolaze u 30 min" value="18" detail="4 rezervacije" tone="amber" />
              <Metric label="Slobodni stolovi" value={String(tables.length - occupiedAtTime)} detail={`u ${selectedTime}`} tone="emerald" />
              <Metric label="Treba provjeru" value="2" detail="veće grupe" tone="violet" />
            </section>

            <section className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
              <div className="flex w-full min-w-0 items-center gap-2 overflow-x-auto">
                <button className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-slate-200 text-slate-500" type="button" aria-label="Prethodni tjedan">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                {days.map((day, index) => (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setSelectedDay(index)}
                    className={`min-w-[82px] flex-1 rounded-md border px-3 py-2 text-center transition-colors ${
                      selectedDay === index
                        ? "border-slate-950 bg-slate-950 text-white"
                        : "border-transparent bg-slate-50 text-slate-600 hover:border-slate-200 hover:bg-white"
                    }`}
                  >
                    <span className="block text-[11px] font-semibold uppercase">{day.day}</span>
                    <span className="mt-0.5 block text-base font-bold">{day.date}</span>
                  </button>
                ))}
                <button className="grid h-10 w-10 shrink-0 place-items-center rounded-md border border-slate-200 text-slate-500" type="button" aria-label="Sljedeći tjedan">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </section>

            <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
              <section className="min-w-0 rounded-lg border border-slate-200 bg-white shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
                  <div>
                    <h2 className="font-bold">Tlocrt restorana</h2>
                    <p className="text-xs text-slate-500">Kliknite stol za detalje rezervacije.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
                      <button
                        type="button"
                        onClick={() => setView("floor")}
                        className={`rounded px-3 py-1.5 text-xs font-semibold ${view === "floor" ? "bg-white text-slate-950 shadow-sm" : "text-slate-500"}`}
                      >
                        Tlocrt
                      </button>
                      <button
                        type="button"
                        onClick={() => setView("list")}
                        className={`rounded px-3 py-1.5 text-xs font-semibold ${view === "list" ? "bg-white text-slate-950 shadow-sm" : "text-slate-500"}`}
                      >
                        Lista
                      </button>
                    </div>
                    <select
                      value={selectedZone}
                      onChange={(event) => setSelectedZone(event.target.value as "Sve zone" | Zone)}
                      className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold outline-none"
                    >
                      <option>Sve zone</option>
                      <option>Glavna sala</option>
                      <option>Terasa</option>
                      <option>VIP</option>
                    </select>
                  </div>
                </div>

                <div className="border-b border-slate-100 px-4 py-3">
                  <div className="flex items-center gap-3 overflow-x-auto">
                    <span className="shrink-0 text-xs font-semibold text-slate-500">Vrijeme</span>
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
                    <span className="ml-auto hidden shrink-0 items-center gap-1.5 text-xs font-medium text-slate-500 sm:flex">
                      <span className="h-2 w-2 rounded-full bg-red-500" />
                      Sada 19:07
                    </span>
                  </div>
                </div>

                {view === "floor" ? (
                  <FloorPlan
                    selectedZone={selectedZone}
                    selectedTime={selectedTime}
                    selectedTableId={selectedTableId}
                    onSelectTable={setSelectedTableId}
                  />
                ) : (
                  <ReservationTableList reservations={visibleReservations} onSelect={(tableId) => {
                    setSelectedTableId(tableId);
                    setView("floor");
                  }} />
                )}

                <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
                  <Legend color="bg-emerald-500" label="Slobodno" />
                  <Legend color="bg-blue-500" label="Za stolom" />
                  <Legend color="bg-amber-500" label="Uskoro dolaze" />
                  <Legend color="bg-violet-500" label="Treba provjeru" />
                  <Legend color="bg-slate-400" label="Blokirano" />
                </div>
              </section>

              <aside className="grid content-start gap-5">
                <ReservationDetails table={selectedTable} reservation={selectedReservation} selectedTime={selectedTime} />
                <UpcomingList />
              </aside>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

function FloorPlan({
  selectedZone,
  selectedTime,
  selectedTableId,
  onSelectTable
}: {
  selectedZone: "Sve zone" | Zone;
  selectedTime: string;
  selectedTableId: string;
  onSelectTable: (id: string) => void;
}) {
  return (
    <div className="p-3 sm:p-5">
      <div className="relative mx-auto h-[520px] w-full max-w-[920px] overflow-hidden rounded-md border border-slate-200 bg-[#f8fafb] sm:h-auto sm:aspect-[1.58/1]">
        <div className="absolute inset-x-0 top-[72%] border-t-2 border-dashed border-emerald-200" />
        <div className="absolute left-4 top-3 rounded bg-white/90 px-2 py-1 text-[10px] font-bold uppercase text-slate-400">Glavna sala</div>
        <div className="absolute bottom-3 left-4 rounded bg-emerald-50 px-2 py-1 text-[10px] font-bold uppercase text-emerald-700">Terasa</div>

        <div className="absolute left-[47%] top-0 h-[7%] w-[10%] rounded-b-md border-x border-b border-slate-300 bg-white text-center text-[9px] font-semibold leading-[24px] text-slate-400">ULAZ</div>
        <div className="absolute bottom-[30%] left-0 h-[16%] w-[5%] rounded-r-md border-y border-r border-slate-200 bg-slate-100" />
        <div className="absolute right-0 top-[38%] h-[20%] w-[6%] rounded-l-md border-y border-l border-slate-200 bg-slate-100">
          <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-90 text-[8px] font-bold text-slate-400">ŠANK</span>
        </div>

        {tables.map((table) => {
          const reservation = reservationForTable(table.id, selectedTime);
          const hidden = selectedZone !== "Sve zone" && table.zone !== selectedZone;
          const selected = selectedTableId === table.id;
          const status = table.disabled ? "disabled" : reservation?.status || "free";
          return (
            <button
              key={table.id}
              type="button"
              onClick={() => onSelectTable(table.id)}
              className={`absolute flex flex-col items-center justify-center border-2 transition-all ${
                table.shape === "round" ? "rounded-full" : "rounded-md"
              } ${tableStatusClass(status)} ${
                selected ? "z-10 ring-4 ring-blue-200 ring-offset-2" : "hover:z-10 hover:-translate-y-0.5 hover:shadow-lg"
              } ${hidden ? "pointer-events-none opacity-15" : ""}`}
              style={{
                left: `${table.x}%`,
                top: `${table.y}%`,
                width: `${table.width}%`,
                height: `${table.height}%`,
                transform: table.rotation ? `rotate(${table.rotation}deg)` : undefined
              }}
              aria-label={`Stol ${table.number}, ${table.seats} mjesta`}
            >
              <span className="text-xs font-black sm:text-sm">{table.number}</span>
              <span className="mt-0.5 flex items-center gap-0.5 text-[9px] font-semibold opacity-70 sm:text-[10px]">
                <Users className="h-2.5 w-2.5" />
                {reservation?.partySize || table.seats}
              </span>
              {reservation ? <span className="mt-0.5 hidden max-w-[90%] truncate text-[8px] font-bold sm:block">{reservation.time}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ReservationDetails({
  table,
  reservation,
  selectedTime
}: {
  table: RestaurantTable;
  reservation?: Reservation;
  selectedTime: string;
}) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 p-4">
        <div>
          <div className="text-xs font-semibold uppercase text-slate-400">{table.zone}</div>
          <h2 className="mt-0.5 text-lg font-bold">Stol {table.number}</h2>
        </div>
        <button className="grid h-8 w-8 place-items-center rounded-md border border-slate-200 text-slate-500" type="button" aria-label="Više opcija">
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </div>

      {reservation ? (
        <div className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-base font-bold">{reservation.guest}</div>
              <div className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
                <Phone className="h-3.5 w-3.5" />
                {reservation.phone}
              </div>
            </div>
            <span className={`rounded-full border px-2 py-1 text-[10px] font-bold ${statusMeta[reservation.status].badge}`}>
              {statusMeta[reservation.status].label}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <Detail icon={Clock3} label="Vrijeme" value={`${reservation.time} – ${reservation.endTime}`} />
            <Detail icon={Users} label="Gosti" value={`${reservation.partySize} osobe`} />
            <Detail icon={Armchair} label="Stol" value={reservation.tableIds.map(tableNumber).join(" + ")} />
            <Detail icon={Sparkles} label="Izvor" value={reservation.source} />
          </div>

          {reservation.note ? (
            <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3">
              <div className="text-[10px] font-bold uppercase text-amber-700">Napomena</div>
              <p className="mt-1 text-xs leading-5 text-amber-900">{reservation.note}</p>
            </div>
          ) : null}

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button className="rounded-md border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700" type="button">
              Uredi
            </button>
            <button className="rounded-md bg-slate-950 px-3 py-2 text-xs font-bold text-white" type="button">
              Označi dolazak
            </button>
          </div>
        </div>
      ) : (
        <div className="p-4">
          <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-center">
            <div className="mx-auto grid h-9 w-9 place-items-center rounded-full bg-emerald-100 text-emerald-700">
              <Armchair className="h-4 w-4" />
            </div>
            <div className="mt-2 text-sm font-bold text-emerald-950">Stol je slobodan u {selectedTime}</div>
            <p className="mt-1 text-xs text-emerald-700">Kapacitet: {table.seats} gostiju</p>
          </div>
          <button className="mt-3 w-full rounded-md bg-slate-950 px-3 py-2.5 text-xs font-bold text-white" type="button">
            Dodaj rezervaciju na ovaj stol
          </button>
        </div>
      )}
    </section>
  );
}

function UpcomingList() {
  const upcoming = reservations.filter((reservation) => ["arriving", "confirmed", "review"].includes(reservation.status)).slice(0, 4);
  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 p-4">
        <div>
          <h2 className="font-bold">Sljedeći dolasci</h2>
          <p className="text-xs text-slate-500">Večeras</p>
        </div>
        <Search className="h-4 w-4 text-slate-400" />
      </div>
      <div className="divide-y divide-slate-100">
        {upcoming.map((reservation) => (
          <div key={reservation.id} className="flex items-center gap-3 p-3.5">
            <div className="w-11 text-sm font-black text-slate-950">{reservation.time}</div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{reservation.guest}</div>
              <div className="mt-0.5 text-xs text-slate-500">{reservation.partySize} gosta · stol {reservation.tableIds.map(tableNumber).join(" + ")}</div>
            </div>
            <span className={`h-2.5 w-2.5 rounded-full ${statusMeta[reservation.status].dot}`} title={statusMeta[reservation.status].label} />
          </div>
        ))}
      </div>
      <button className="w-full border-t border-slate-100 px-4 py-3 text-xs font-bold text-blue-700" type="button">
        Prikaži sve rezervacije
      </button>
    </section>
  );
}

function ReservationTableList({ reservations: items, onSelect }: { reservations: Reservation[]; onSelect: (tableId: string) => void }) {
  return (
    <div className="overflow-x-auto p-4">
      <table className="w-full min-w-[620px] border-separate border-spacing-0 text-left text-sm">
        <thead>
          <tr className="text-xs uppercase text-slate-400">
            <th className="border-b border-slate-200 px-3 py-2">Vrijeme</th>
            <th className="border-b border-slate-200 px-3 py-2">Gost</th>
            <th className="border-b border-slate-200 px-3 py-2">Broj osoba</th>
            <th className="border-b border-slate-200 px-3 py-2">Stol</th>
            <th className="border-b border-slate-200 px-3 py-2">Status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((reservation) => (
            <tr key={reservation.id} className="hover:bg-slate-50">
              <td className="border-b border-slate-100 px-3 py-3 font-bold">{reservation.time}</td>
              <td className="border-b border-slate-100 px-3 py-3">
                <button type="button" onClick={() => onSelect(reservation.tableIds[0])} className="font-semibold hover:text-blue-700">
                  {reservation.guest}
                </button>
              </td>
              <td className="border-b border-slate-100 px-3 py-3">{reservation.partySize}</td>
              <td className="border-b border-slate-100 px-3 py-3">{reservation.tableIds.map(tableNumber).join(" + ")}</td>
              <td className="border-b border-slate-100 px-3 py-3">
                <span className={`rounded-full border px-2 py-1 text-[10px] font-bold ${statusMeta[reservation.status].badge}`}>
                  {statusMeta[reservation.status].label}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NavButton({
  icon: Icon,
  label,
  active,
  badge
}: {
  icon: typeof LayoutDashboard;
  label: string;
  active?: boolean;
  badge?: string;
}) {
  return (
    <button
      type="button"
      className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-semibold ${
        active ? "bg-slate-950 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
      }`}
    >
      <Icon className="h-4 w-4" />
      <span className="flex-1">{label}</span>
      {badge ? <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${active ? "bg-white/15" : "bg-red-50 text-red-700"}`}>{badge}</span> : null}
    </button>
  );
}

function Metric({
  label,
  value,
  detail,
  tone
}: {
  label: string;
  value: string;
  detail: string;
  tone: "blue" | "slate" | "amber" | "emerald" | "violet";
}) {
  const tones = {
    blue: "border-blue-200 bg-blue-50/70 text-blue-950",
    slate: "border-slate-200 bg-white text-slate-950",
    amber: "border-amber-200 bg-amber-50/70 text-amber-950",
    emerald: "border-emerald-200 bg-emerald-50/70 text-emerald-950",
    violet: "border-violet-200 bg-violet-50/70 text-violet-950"
  };
  return (
    <article className={`min-w-0 rounded-lg border p-3.5 shadow-sm ${tones[tone]}`}>
      <div className="truncate text-[11px] font-bold uppercase opacity-60">{label}</div>
      <div className="mt-1 text-2xl font-black">{value}</div>
      <div className="mt-1 truncate text-[11px] font-medium opacity-65">{detail}</div>
    </article>
  );
}

function Detail({ icon: Icon, label, value }: { icon: typeof Clock3; label: string; value: string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-slate-400">
        <Icon className="h-3 w-3" />
        {label}
      </div>
      <div className="mt-1 truncate text-xs font-bold text-slate-800">{value}</div>
    </div>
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

function reservationForTable(tableId: string, time: string) {
  const minute = timeToMinutes(time);
  return reservations.find(
    (reservation) =>
      reservation.tableIds.includes(tableId) &&
      timeToMinutes(reservation.time) <= minute &&
      timeToMinutes(reservation.endTime) > minute
  );
}

function timeToMinutes(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function tableNumber(id: string) {
  return tables.find((table) => table.id === id)?.number || id;
}

function tableStatusClass(status: ReservationStatus | "free" | "disabled") {
  const classes = {
    free: "border-emerald-300 bg-emerald-50 text-emerald-800",
    seated: "border-blue-500 bg-blue-100 text-blue-900",
    arriving: "border-amber-400 bg-amber-100 text-amber-900",
    confirmed: "border-emerald-500 bg-white text-emerald-900",
    review: "border-violet-400 bg-violet-100 text-violet-900",
    disabled: "border-slate-300 bg-slate-200 text-slate-500"
  };
  return classes[status];
}
