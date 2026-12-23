import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { hasAdminPermission } from "@/lib/permissions";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!hasAdminPermission(session, "USAGE")) {
    return new Response("Unauthorized", { status: 401 });
  }

  const now = new Date();
  const selectedMonth = normalizeMonth(request.nextUrl.searchParams.get("month") || undefined, now);
  const monthStart = monthStartFromValue(selectedMonth);
  const monthEnd = addMonths(monthStart, 1);

  const [clients, monthlyCallUsageByClient, monthlyAppointmentsByClient, monthlySmsRemindersByClient] = await Promise.all([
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
    prisma.call.groupBy({
      by: ["clientId"],
      _sum: { durationSeconds: true },
      _count: { _all: true },
      where: {
        clientId: { not: null },
        startedAt: { gte: monthStart, lt: monthEnd }
      }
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
    })
  ]);

  const monthlyCalls = new Map(monthlyCallUsageByClient.map((item) => [item.clientId, item._count._all || 0]));
  const monthlySeconds = new Map(monthlyCallUsageByClient.map((item) => [item.clientId, item._sum.durationSeconds || 0]));
  const monthlyAppointments = new Map(monthlyAppointmentsByClient.map((item) => [item.clientId, item._count._all || 0]));
  const monthlySmsReminders = new Map(monthlySmsRemindersByClient.map((item) => [item.clientId, item._count._all || 0]));

  const rows = [
    [
      "Mjesec",
      "Klijent",
      "Telefon",
      "Status",
      "Paket",
      "Mjesečna cijena EUR",
      "Uključene minute",
      "Pozivi",
      "Potrošene minute",
      "Prekoračenje min",
      "Prekoračenje EUR",
      "Termini",
      "SMS podsjetnici",
      "Ukupno za naplatu EUR"
    ],
    ...clients.map((client) => {
      const seconds = monthlySeconds.get(client.id) || 0;
      const usage = usageStats(client.plan, seconds);
      const monthlyPriceCents = client.plan?.monthlyPriceCents || 0;
      const totalCents = monthlyPriceCents + usage.overageCents;

      return [
        selectedMonth,
        client.businessName,
        client.phoneNumber,
        client.isActive ? "Aktivan" : "Neaktivan",
        client.plan?.name || "Bez paketa",
        formatEuro(monthlyPriceCents),
        String(client.plan?.includedMinutes || 0),
        String(monthlyCalls.get(client.id) || 0),
        formatMinutes(seconds),
        usage.overageMinutes.toFixed(1),
        formatEuro(usage.overageCents),
        String(monthlyAppointments.get(client.id) || 0),
        String(monthlySmsReminders.get(client.id) || 0),
        formatEuro(totalCents)
      ];
    })
  ];

  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\n");

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="voxrelay-billing-${selectedMonth}.csv"`
    }
  });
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

function usageStats(plan: any, seconds: number) {
  if (!plan) {
    return {
      overageMinutes: 0,
      overageCents: 0
    };
  }

  const usedMinutes = seconds / 60;
  const overageMinutes = Math.max(0, usedMinutes - (plan.includedMinutes || 0));
  const overageCents = Math.round(overageMinutes * plan.overagePriceCentsPerMinute);

  return {
    overageMinutes,
    overageCents
  };
}

function formatMinutes(seconds: number) {
  return (seconds / 60).toFixed(1);
}

function formatEuro(cents: number) {
  return (cents / 100).toFixed(2);
}

function csvCell(value: string) {
  return `"${String(value).replace(/"/g, '""')}"`;
}
