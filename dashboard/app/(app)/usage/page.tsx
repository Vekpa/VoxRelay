import Link from "next/link";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdminPermission } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function UsagePage({
  searchParams
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  await requireAdminPermission("USAGE");
  const params = await searchParams;
  const now = new Date();
  const selectedMonth = normalizeMonth(params.month, now);
  const monthStart = monthStartFromValue(selectedMonth);
  const monthEnd = addMonths(monthStart, 1);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [
    clients,
    totalCalls,
    callsLast7Days,
    totalAppointments,
    aiAppointments,
    callsByClient,
    monthlyCallUsageByClient,
    totalCallMinutesByClient,
    monthlyAppointmentsByClient,
    monthlySmsRemindersByClient,
    latestCallByClient,
    latestAppointmentByClient
  ] = await Promise.all([
    prisma.client.findMany({
      orderBy: { businessName: "asc" },
      select: {
        id: true,
        businessName: true,
        phoneNumber: true,
        isActive: true,
        plan: true
      }
    }),
    prisma.call.count(),
    prisma.call.count({ where: { startedAt: { gte: sevenDaysAgo } } }),
    prisma.appointment.count(),
    prisma.appointment.count({ where: { source: "ai_phone" } }),
    prisma.call.groupBy({
      by: ["clientId"],
      _count: { _all: true },
      where: { clientId: { not: null } }
    }),
    prisma.call.groupBy({
      by: ["clientId"],
      _sum: { durationSeconds: true },
      _count: { _all: true },
      where: {
        clientId: { not: null },
        startedAt: { gte: monthStart, lt: monthEnd }
      }
    }),
    prisma.call.groupBy({
      by: ["clientId"],
      _sum: { durationSeconds: true },
      where: { clientId: { not: null } }
    }),
    prisma.appointment.groupBy({
      by: ["clientId"],
      _count: { _all: true },
      where: {
        startsAt: { gte: monthStart, lt: monthEnd }
      }
    }),
    prisma.appointmentReminder.groupBy({
      by: ["clientId"],
      _count: { _all: true },
      where: {
        status: "SENT",
        sentAt: { gte: monthStart, lt: monthEnd }
      }
    }),
    prisma.call.groupBy({
      by: ["clientId"],
      _max: { startedAt: true },
      where: { clientId: { not: null } }
    }),
    prisma.appointment.groupBy({
      by: ["clientId"],
      _max: { startsAt: true }
    })
  ]);

  const totalCallsCount = new Map(callsByClient.map((item) => [item.clientId, item._count._all]));
  const monthlyCalls = new Map(monthlyCallUsageByClient.map((item) => [item.clientId, item._count._all || 0]));
  const monthlySeconds = new Map(monthlyCallUsageByClient.map((item) => [item.clientId, item._sum.durationSeconds || 0]));
  const totalCallSeconds = new Map(totalCallMinutesByClient.map((item) => [item.clientId, item._sum.durationSeconds || 0]));
  const monthlyAppointments = new Map(monthlyAppointmentsByClient.map((item) => [item.clientId, item._count._all || 0]));
  const monthlySmsReminders = new Map(monthlySmsRemindersByClient.map((item) => [item.clientId, item._count._all || 0]));
  const latestCalls = new Map(latestCallByClient.map((item) => [item.clientId, item._max.startedAt]));
  const latestAppointments = new Map(latestAppointmentByClient.map((item) => [item.clientId, item._max.startsAt]));

  const rows = clients.map((client) => {
    const monthSeconds = monthlySeconds.get(client.id) || 0;
    const usage = usageStats(client.plan, monthSeconds);
    const billingTotalCents = (client.plan?.monthlyPriceCents || 0) + usage.overageCents;

    return {
      ...client,
      totalCalls: totalCallsCount.get(client.id) || 0,
      monthlyCalls: monthlyCalls.get(client.id) || 0,
      totalSeconds: totalCallSeconds.get(client.id) || 0,
      monthSeconds,
      usage,
      monthlyAppointments: monthlyAppointments.get(client.id) || 0,
      monthlySmsReminders: monthlySmsReminders.get(client.id) || 0,
      billingTotalCents,
      latestCall: latestCalls.get(client.id) || null,
      latestAppointment: latestAppointments.get(client.id) || null
    };
  });

  const totalSecondsAllTime = rows.reduce((sum, row) => sum + row.totalSeconds, 0);
  const totalMonthlySeconds = rows.reduce((sum, row) => sum + row.monthSeconds, 0);
  const overLimitClients = rows.filter((row) => row.usage.percent >= 100).length;
  const estimatedOverageCents = rows.reduce((sum, row) => sum + row.usage.overageCents, 0);

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">Korištenje i billing</h1>
        <p className="text-sm text-slate-500">
          Mjesečni pregled potrošnje, limita, prekoračenja i iznosa za naplatu.
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-end justify-between gap-3 p-4">
          <form className="flex flex-wrap items-end gap-3">
            <label className="grid gap-2 text-sm font-medium text-slate-700">
              Mjesec
              <input
                name="month"
                type="month"
                defaultValue={selectedMonth}
                className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-slate-300"
              />
            </label>
            <button className="h-10 rounded-md bg-slate-950 px-4 text-sm font-semibold text-white hover:bg-slate-800" type="submit">
              Prikaži
            </button>
          </form>
          <Link
            className="h-10 rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            href={`/api/billing-report?month=${encodeURIComponent(selectedMonth)}`}
          >
            Preuzmi CSV billing report
          </Link>
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-6">
        <Metric label="Ukupno poziva" value={totalCalls} />
        <Metric label="Minute ukupno" value={formatMinutes(totalSecondsAllTime)} />
        <Metric label="Minute mjesec" value={formatMinutes(totalMonthlySeconds)} />
        <Metric label="Pozivi 7 dana" value={callsLast7Days} />
        <Metric label="Preko limita" value={overLimitClients} />
        <Metric label="Prekoračenje" value={`${formatEuro(estimatedOverageCents)} EUR`} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Billing report za {selectedMonth}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[1250px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-3 pr-4">Klijent</th>
                <th className="py-3 pr-4">Paket</th>
                <th className="py-3 pr-4">Status</th>
                <th className="py-3 pr-4">Pozivi mjesec</th>
                <th className="py-3 pr-4">Minute mjesec</th>
                <th className="py-3 pr-4">Limit</th>
                <th className="py-3 pr-4">Prekoračenje</th>
                <th className="py-3 pr-4">Termini</th>
                <th className="py-3 pr-4">SMS</th>
                <th className="py-3 pr-4">Mjesečno</th>
                <th className="py-3 pr-4">Za naplatu</th>
                <th className="py-3 pr-4">Zadnji poziv</th>
                <th className="py-3 pr-4">Akcije</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-slate-950">{row.businessName}</div>
                    <div className="text-xs text-slate-500">{row.phoneNumber}</div>
                  </td>
                  <td className="py-3 pr-4">
                    {row.plan ? (
                      <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">{row.plan.name}</span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-500">Bez paketa</span>
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    <span className={`rounded-full px-2 py-1 text-xs font-semibold ${row.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                      {row.isActive ? "Aktivan" : "Neaktivan"}
                    </span>
                  </td>
                  <td className="py-3 pr-4">{row.monthlyCalls}</td>
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-slate-950">{formatMinutes(row.monthSeconds)}</div>
                    <div className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full ${usageBarClass(row.usage.percent)}`} style={{ width: `${Math.min(row.usage.percent, 100)}%` }} />
                    </div>
                  </td>
                  <td className="py-3 pr-4">
                    {row.plan ? (
                      <div>
                        <div className="font-semibold text-slate-950">{row.usage.percent.toFixed(0)}%</div>
                        <div className="text-xs text-slate-500">{row.plan.includedMinutes} min uključeno</div>
                      </div>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    {row.usage.overageMinutes > 0 ? (
                      <div>
                        <div className="font-semibold text-red-700">+{row.usage.overageMinutes.toFixed(1)} min</div>
                        <div className="text-xs text-slate-500">{formatEuro(row.usage.overageCents)} EUR</div>
                      </div>
                    ) : (
                      <span className="text-slate-500">0</span>
                    )}
                  </td>
                  <td className="py-3 pr-4">{row.monthlyAppointments}</td>
                  <td className="py-3 pr-4">{row.monthlySmsReminders}</td>
                  <td className="py-3 pr-4">{formatEuro(row.plan?.monthlyPriceCents || 0)} EUR</td>
                  <td className="py-3 pr-4 font-semibold text-slate-950">{formatEuro(row.billingTotalCents)} EUR</td>
                  <td className="py-3 pr-4 text-slate-600">{formatDateTime(row.latestCall)}</td>
                  <td className="py-3 pr-4">
                    <div className="flex flex-wrap gap-2">
                      <Link className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50" href={`/appointments?clientId=${row.id}`}>
                        Termini
                      </Link>
                      <Link className="rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50" href={`/clients/${row.id}`}>
                        Klijent
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length ? <p className="py-8 text-center text-sm text-slate-500">Još nema klijenata.</p> : null}
        </CardContent>
      </Card>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-sm text-slate-500">{label}</div>
        <div className="mt-1 text-2xl font-bold text-slate-950">{value}</div>
      </CardContent>
    </Card>
  );
}

function normalizeMonth(value: string | undefined, now: Date) {
  if (value && /^\d{4}-\d{2}$/.test(value)) return value;
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function monthStartFromValue(value: string) {
  const [year, month] = value.split("-").map(Number);
  return new Date(year, month - 1, 1);
}

function addMonths(date: Date, months: number) {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function formatMinutes(seconds: number) {
  return (seconds / 60).toFixed(1);
}

function usageStats(plan: any, seconds: number) {
  if (!plan) {
    return {
      percent: 0,
      overageMinutes: 0,
      overageCents: 0
    };
  }

  const usedMinutes = seconds / 60;
  const includedMinutes = plan.includedMinutes || 0;
  const percent = includedMinutes > 0 ? (usedMinutes / includedMinutes) * 100 : 0;
  const overageMinutes = Math.max(0, usedMinutes - includedMinutes);
  const overageCents = Math.round(overageMinutes * plan.overagePriceCentsPerMinute);

  return {
    percent,
    overageMinutes,
    overageCents
  };
}

function usageBarClass(percent: number) {
  if (percent >= 100) return "bg-red-500";
  if (percent >= 80) return "bg-amber-500";
  return "bg-emerald-500";
}

function formatEuro(cents: number) {
  return (cents / 100).toFixed(2);
}
