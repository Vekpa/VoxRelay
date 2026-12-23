import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { updateClientAppointmentStatusAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function ClientAppointmentsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "CLIENT") redirect("/overview");
  if (!session.clientId) redirect("/login");

  const [appointments, counts] = await Promise.all([
    prisma.appointment.findMany({
      where: { clientId: session.clientId },
      take: 100,
      orderBy: { startsAt: "asc" },
      include: {
        service: true,
        call: true
      }
    }),
    prisma.appointment.groupBy({
      by: ["status"],
      where: { clientId: session.clientId },
      _count: { status: true }
    })
  ]);

  const statusCounts = Object.fromEntries(counts.map((item) => [item.status, item._count.status]));

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Kalendar"
        title="Termini"
        description="Svi termini koje je AI rezervirao ili koje ste ručno dodali u sustav."
      />

      <div className="grid gap-3 md:grid-cols-4">
        <MetricCard label="Ukupno" value={appointments.length} tone="blue" />
        <MetricCard label="Potvrđeno" value={statusCounts.CONFIRMED || 0} tone="green" />
        <MetricCard label="Za pregled" value={statusCounts.NEEDS_REVIEW || 0} tone={(statusCounts.NEEDS_REVIEW || 0) ? "amber" : "default"} />
        <MetricCard label="Otkazano" value={statusCounts.CANCELLED || 0} tone={(statusCounts.CANCELLED || 0) ? "red" : "default"} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Svi termini</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-3 pr-4">Vrijeme</th>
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
                <tr key={appointment.id} className="transition hover:bg-slate-50/70">
                  <td className="py-3 pr-4 font-medium text-slate-950">{formatDateTime(appointment.startsAt)}</td>
                  <td className="py-3 pr-4">{appointment.service?.name || "-"}</td>
                  <td className="py-3 pr-4">{appointment.customerName || "-"}</td>
                  <td className="py-3 pr-4">{appointment.customerPhone || "-"}</td>
                  <td className="py-3 pr-4">
                    <StatusBadge tone={statusTone(appointment.status)}>{statusLabel(appointment.status)}</StatusBadge>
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
          {!appointments.length ? (
            <EmptyState title="Još nema termina" description="Kad AI ili djelatnik doda termin, prikazat će se ovdje." />
          ) : null}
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

function statusTone(status: string): "slate" | "green" | "amber" | "red" {
  if (status === "CONFIRMED" || status === "COMPLETED") return "green";
  if (status === "CANCELLED" || status === "NO_SHOW") return "red";
  if (status === "NEEDS_REVIEW" || status === "PENDING") return "amber";
  return "slate";
}

function StatusButton({ id, status, label }: { id: string; status: string; label: string }) {
  const action = updateClientAppointmentStatusAction.bind(null, id);
  return (
    <form action={action}>
      <input type="hidden" name="status" value={status} />
      <Button type="submit" variant="outline" className="h-8 px-2 text-xs">
        {label}
      </Button>
    </form>
  );
}
