import Link from "next/link";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  updateAppointmentStatusAction,
  updateRestaurantReservationStatusAction
} from "./actions";
import { requireAdminPermission } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function AppointmentsPage({
  searchParams
}: {
  searchParams: Promise<{ clientId?: string }>;
}) {
  await requireAdminPermission("APPOINTMENTS");
  const params = await searchParams;
  const selectedClientId = params.clientId || "";

  const [clients, appointments, restaurantReservations] = await Promise.all([
    prisma.client.findMany({
      orderBy: { businessName: "asc" },
      select: {
        id: true,
        businessName: true
      }
    }),
    prisma.appointment.findMany({
      where: selectedClientId ? { clientId: selectedClientId } : undefined,
      take: 100,
      orderBy: { startsAt: "asc" },
      include: {
        client: true,
        service: true,
        call: true
      }
    }),
    prisma.restaurantReservation.findMany({
      where: selectedClientId ? { clientId: selectedClientId } : undefined,
      take: 100,
      orderBy: { startsAt: "asc" },
      include: {
        client: true,
        preferredArea: true,
        tables: {
          include: { table: true }
        },
        call: true
      }
    })
  ]);

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">Termini</h1>
        <p className="text-sm text-slate-500">Rezervacije koje je AI dogovorio ili zabilježio.</p>
      </div>

      <Card>
        <CardContent className="p-4">
          <form className="flex flex-wrap items-end gap-3">
            <label className="grid min-w-[260px] gap-2 text-sm font-medium text-slate-700">
              Filtriraj po klijentu
              <select
                key={selectedClientId || "all-clients"}
                name="clientId"
                defaultValue={selectedClientId}
                className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-slate-300"
              >
                <option value="">Svi klijenti</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.businessName}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit">Prikaži</Button>
            {selectedClientId ? (
              <Link className="rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" href="/appointments">
                Resetiraj
              </Link>
            ) : null}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            {selectedClientId ? "Rezervacije restorana odabranog klijenta" : "Rezervacije restorana"}
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-3 pr-4">Vrijeme</th>
                <th className="py-3 pr-4">Klijent</th>
                <th className="py-3 pr-4">Gost</th>
                <th className="py-3 pr-4">Telefon</th>
                <th className="py-3 pr-4">Osobe</th>
                <th className="py-3 pr-4">Stol</th>
                <th className="py-3 pr-4">Status</th>
                <th className="py-3 pr-4">Akcije</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {restaurantReservations.map((reservation) => (
                <tr key={reservation.id}>
                  <td className="py-3 pr-4 font-medium text-slate-950">
                    {formatDateTime(reservation.startsAt)}
                  </td>
                  <td className="py-3 pr-4">{reservation.client.businessName}</td>
                  <td className="py-3 pr-4">{reservation.customerName || "-"}</td>
                  <td className="py-3 pr-4">{reservation.customerPhone || "-"}</td>
                  <td className="py-3 pr-4">{reservation.partySize}</td>
                  <td className="py-3 pr-4">
                    {reservation.tables.length
                      ? reservation.tables.map((item) => item.table.name).join(" + ")
                      : reservation.preferredArea?.name || "-"}
                  </td>
                  <td className="py-3 pr-4">
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
                      {restaurantStatusLabel(reservation.status)}
                    </span>
                  </td>
                  <td className="py-3 pr-4">
                    <div className="flex flex-wrap gap-2">
                      <RestaurantStatusButton id={reservation.id} status="CONFIRMED" label="Potvrdi" />
                      <RestaurantStatusButton id={reservation.id} status="ARRIVING" label="Dolaze" />
                      <RestaurantStatusButton id={reservation.id} status="SEATED" label="Za stolom" />
                      <RestaurantStatusButton id={reservation.id} status="COMPLETED" label="Završeno" />
                      <RestaurantStatusButton id={reservation.id} status="CANCELLED" label="Otkaži" />
                      <RestaurantStatusButton id={reservation.id} status="NO_SHOW" label="Nisu došli" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!restaurantReservations.length ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Još nema restoranskih rezervacija.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{selectedClientId ? "Termini odabranog klijenta" : "Najnoviji termini"}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-3 pr-4">Vrijeme</th>
                <th className="py-3 pr-4">Klijent</th>
                <th className="py-3 pr-4">Usluga</th>
                <th className="py-3 pr-4">Ime</th>
                <th className="py-3 pr-4">Telefon</th>
                <th className="py-3 pr-4">Status</th>
                <th className="py-3 pr-4">Napomena</th>
                <th className="py-3 pr-4">Akcije</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {appointments.map((appointment) => (
                <tr key={appointment.id}>
                  <td className="py-3 pr-4 font-medium text-slate-950">{formatDateTime(appointment.startsAt)}</td>
                  <td className="py-3 pr-4">{appointment.client.businessName}</td>
                  <td className="py-3 pr-4">{appointment.service?.name || "-"}</td>
                  <td className="py-3 pr-4">{appointment.customerName || "-"}</td>
                  <td className="py-3 pr-4">{appointment.customerPhone || "-"}</td>
                  <td className="py-3 pr-4">
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
                      {statusLabel(appointment.status)}
                    </span>
                  </td>
                  <td className="max-w-xs truncate py-3 pr-4 text-slate-500">{appointment.notes || "-"}</td>
                  <td className="py-3 pr-4">
                    <div className="flex flex-wrap gap-2">
                      <StatusButton id={appointment.id} status="CONFIRMED" label="Potvrdi" />
                      <StatusButton id={appointment.id} status="CANCELLED" label="Otkaži" />
                      <StatusButton id={appointment.id} status="COMPLETED" label="Odrađeno" />
                      <StatusButton id={appointment.id} status="NO_SHOW" label="Nije došao" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!appointments.length ? <p className="py-8 text-center text-sm text-slate-500">Još nema termina.</p> : null}
        </CardContent>
      </Card>
    </div>
  );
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

function StatusButton({ id, status, label }: { id: string; status: string; label: string }) {
  const action = updateAppointmentStatusAction.bind(null, id);
  return (
    <form action={action}>
      <input type="hidden" name="status" value={status} />
      <Button type="submit" variant="outline" className="h-8 px-2 text-xs">
        {label}
      </Button>
    </form>
  );
}

function RestaurantStatusButton({ id, status, label }: { id: string; status: string; label: string }) {
  const action = updateRestaurantReservationStatusAction.bind(null, id);
  return (
    <form action={action}>
      <input type="hidden" name="status" value={status} />
      <Button type="submit" variant="outline" className="h-8 px-2 text-xs">
        {label}
      </Button>
    </form>
  );
}
