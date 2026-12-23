"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import {
  addAppointmentFromCallAction,
  type AddAppointmentFromCallState
} from "./actions";

type ServiceOption = {
  id: string;
  name: string;
  durationMinutes: number;
};

type Props = {
  callId: string;
  services: ServiceOption[];
  defaultName: string;
  defaultPhone: string;
  defaultNotes: string;
};

const initialState: AddAppointmentFromCallState = {
  ok: false,
  message: ""
};

export function AddAppointmentFromCallForm({
  callId,
  services,
  defaultName,
  defaultPhone,
  defaultNotes
}: Props) {
  const action = addAppointmentFromCallAction.bind(null, callId);
  const [state, formAction, pending] = useActionState(action, initialState);

  if (!services.length) {
    return (
      <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        Klijent nema aktivnih usluga, pa se termin ne može dodati iz poziva.
      </div>
    );
  }

  return (
    <div className="rounded-md border border-blue-200 bg-blue-50 p-4">
      <div className="text-sm font-semibold text-blue-950">Dodaj termin iz ovog poziva</div>
      <p className="mt-1 text-xs text-blue-700">
        Koristi ovo kada je osoba tražila termin, ali ga AI nije sigurno upisao. Sustav odmah provjerava radno vrijeme, blokade i preklapanja.
      </p>

      <form action={formAction} className="mt-3 grid gap-3">
        <div className="grid gap-3 md:grid-cols-[1fr_150px_120px]">
          <label className="grid gap-1 text-xs font-semibold text-blue-950">
            Usluga
            <select
              name="serviceId"
              className="h-10 rounded-md border border-blue-200 bg-white px-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-blue-200"
              required
            >
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name} ({service.durationMinutes} min)
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-blue-950">
            Datum
            <input
              name="date"
              type="date"
              className="h-10 rounded-md border border-blue-200 bg-white px-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-blue-200"
              required
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-blue-950">
            Vrijeme
            <select
              name="time"
              defaultValue="09:00"
              className="h-10 rounded-md border border-blue-200 bg-white px-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-blue-200"
              required
            >
              {timeOptions().map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <label className="grid gap-1 text-xs font-semibold text-blue-950">
            Ime osobe
            <input
              name="customerName"
              defaultValue={defaultName}
              className="h-10 rounded-md border border-blue-200 bg-white px-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-blue-200"
              placeholder="Ime i prezime"
              required
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-blue-950">
            Telefon
            <input
              name="customerPhone"
              defaultValue={defaultPhone}
              className="h-10 rounded-md border border-blue-200 bg-white px-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-blue-200"
              placeholder="091..."
              required
            />
          </label>
        </div>

        <label className="grid gap-1 text-xs font-semibold text-blue-950">
          Napomena
          <textarea
            name="notes"
            defaultValue={defaultNotes}
            rows={2}
            className="rounded-md border border-blue-200 bg-white px-2 py-2 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-blue-200"
            placeholder="Kratka napomena iz poziva"
          />
        </label>

        {state.message ? (
          <div
            className={`rounded-md border px-3 py-2 text-sm font-medium ${
              state.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {state.message}
          </div>
        ) : null}

        <Button type="submit" disabled={pending} className="w-fit">
          {pending ? "Provjeravam..." : "Dodaj termin i označi pregledano"}
        </Button>
      </form>
    </div>
  );
}

function timeOptions() {
  const options = [];
  for (let minutes = 0; minutes < 24 * 60; minutes += 15) {
    options.push(`${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`);
  }
  return options;
}
