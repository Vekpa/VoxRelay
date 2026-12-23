"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { DEFAULT_TIMEZONE, formatDateOnlyInTimezone, normalizeTimezone, parseZonedDateTime } from "@/lib/timezones";

const busyStatuses = ["PENDING", "CONFIRMED", "NEEDS_REVIEW"] as const;
const appointmentStatuses = ["PENDING", "CONFIRMED", "CANCELLED", "COMPLETED", "NO_SHOW", "NEEDS_REVIEW"] as const;

export async function createManualAppointmentAction(formData: FormData) {
  const session = await getSession();
  if (!session || session.role !== "CLIENT" || !session.clientId) {
    throw new Error("Unauthorized");
  }

  const serviceId = requiredString(formData, "serviceId");
  const date = requiredString(formData, "date");
  const time = requiredString(formData, "time");
  const customerName = stringValue(formData, "customerName");
  const customerPhone = phoneValue(formData, "customerPhone");
  const notes = stringValue(formData, "notes");
  const month = stringValue(formData, "month");
  const timezone = await clientTimezone(session.clientId);

  if (!customerName) {
    redirect(`/client/calendar?month=${encodeURIComponent(month)}&date=${encodeURIComponent(date)}&error=missing_customer_name&scroll=manual`);
  }

  if (!isValidPhoneNumber(customerPhone)) {
    redirect(`/client/calendar?month=${encodeURIComponent(month)}&date=${encodeURIComponent(date)}&error=invalid_phone&scroll=manual`);
  }

  const service = await prisma.service.findFirst({
    where: {
      id: serviceId,
      clientId: session.clientId,
      isActive: true
    }
  });
  if (!service) throw new Error("Service not found");

  const startsAt = parseZonedDateTime(date, time, timezone);
  const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60 * 1000);
  const dayOfWeek = isoDayOfWeek(date);

  const [availabilityRules, overlappingAppointment, overlappingBlock] = await Promise.all([
    prisma.availabilityRule.findMany({
      where: {
        clientId: session.clientId,
        dayOfWeek,
        isActive: true
      }
    }),
    prisma.appointment.findFirst({
      where: {
        clientId: session.clientId,
        status: { in: busyStatuses as any },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt }
      }
    }),
    prisma.blockedTime.findFirst({
      where: {
        clientId: session.clientId,
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt }
      }
    })
  ]);

  const insideWorkingHours = availabilityRules.some((rule) =>
    isInsideWorkingWindow(date, time, service.durationMinutes, rule.startTime, rule.endTime, timezone)
  );

  if (!insideWorkingHours) {
    redirect(`/client/calendar?month=${encodeURIComponent(month)}&date=${encodeURIComponent(date)}&error=outside_hours`);
  }

  if (overlappingAppointment || overlappingBlock) {
    redirect(`/client/calendar?month=${encodeURIComponent(month)}&date=${encodeURIComponent(date)}&error=slot_busy`);
  }

  const appointment = await prisma.appointment.create({
    data: {
      clientId: session.clientId,
      serviceId: service.id,
      customerName: customerName || "Ručno uneseno",
      customerPhone: customerPhone || null,
      startsAt,
      endsAt,
      status: "CONFIRMED",
      notes: notes || null,
      source: "manual"
    }
  });

  console.info("Manual appointment created", {
    clientId: session.clientId,
    customerName: customerName || null,
    customerPhone: customerPhone || null,
    startsAt: startsAt.toISOString()
  });

  await writeAuditLog({
    session,
    action: "appointment.created",
    entityType: "Appointment",
    entityId: appointment.id,
    entityLabel: customerName || "Ručno uneseno",
    details: { clientId: session.clientId, startsAt }
  });

  redirect(`/client/calendar?month=${encodeURIComponent(month)}&date=${encodeURIComponent(date)}&created=1&scroll=manual`);
}

export async function updateCalendarAppointmentAction(appointmentId: string, formData: FormData) {
  const session = await getSession();
  if (!session || session.role !== "CLIENT" || !session.clientId) {
    throw new Error("Unauthorized");
  }

  const existing = await prisma.appointment.findFirst({
    where: {
      id: appointmentId,
      clientId: session.clientId
    }
  });
  if (!existing) throw new Error("Appointment not found");

  const serviceId = requiredString(formData, "serviceId");
  const date = requiredString(formData, "date");
  const time = requiredString(formData, "time");
  const status = requiredStatus(formData);
  const customerName = stringValue(formData, "customerName");
  const customerPhone = phoneValue(formData, "customerPhone");
  const notes = stringValue(formData, "notes");
  const month = stringValue(formData, "month");
  const timezone = await clientTimezone(session.clientId);

  if (!customerName) {
    redirect(`/client/calendar?month=${encodeURIComponent(month)}&date=${encodeURIComponent(date)}&error=missing_customer_name&scroll=manual`);
  }

  if (!isValidPhoneNumber(customerPhone)) {
    redirect(`/client/calendar?month=${encodeURIComponent(month)}&date=${encodeURIComponent(date)}&error=invalid_phone&scroll=manual`);
  }

  const service = await prisma.service.findFirst({
    where: {
      id: serviceId,
      clientId: session.clientId
    }
  });
  if (!service) throw new Error("Service not found");

  const startsAt = parseZonedDateTime(date, time, timezone);
  const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60 * 1000);
  const dayOfWeek = isoDayOfWeek(date);

  if ((busyStatuses as readonly string[]).includes(status)) {
    const [availabilityRules, overlappingAppointment, overlappingBlock] = await Promise.all([
      prisma.availabilityRule.findMany({
        where: {
          clientId: session.clientId,
          dayOfWeek,
          isActive: true
        }
      }),
      prisma.appointment.findFirst({
        where: {
          clientId: session.clientId,
          id: { not: appointmentId },
          status: { in: busyStatuses as any },
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt }
        }
      }),
      prisma.blockedTime.findFirst({
        where: {
          clientId: session.clientId,
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt }
        }
      })
    ]);

    const insideWorkingHours = availabilityRules.some((rule) =>
      isInsideWorkingWindow(date, time, service.durationMinutes, rule.startTime, rule.endTime, timezone)
    );

    if (!insideWorkingHours) {
      redirect(`/client/calendar?month=${encodeURIComponent(month)}&date=${encodeURIComponent(date)}&error=outside_hours&scroll=manual`);
    }

    if (overlappingAppointment || overlappingBlock) {
      redirect(`/client/calendar?month=${encodeURIComponent(month)}&date=${encodeURIComponent(date)}&error=slot_busy&scroll=manual`);
    }
  }

  await prisma.appointment.updateMany({
    where: {
      id: appointmentId,
      clientId: session.clientId
    },
    data: {
      serviceId: service.id,
      customerName: customerName || null,
      customerPhone: customerPhone || null,
      startsAt,
      endsAt,
      status: status as any,
      notes: notes || null
    }
  });

  console.info("Manual appointment updated", {
    appointmentId,
    clientId: session.clientId,
    customerName: customerName || null,
    customerPhone: customerPhone || null,
    startsAt: startsAt.toISOString()
  });

  await writeAuditLog({
    session,
    action: "appointment.updated",
    entityType: "Appointment",
    entityId: appointmentId,
    entityLabel: customerName || null,
    details: { clientId: session.clientId, startsAt, status }
  });

  redirect(`/client/calendar?month=${encodeURIComponent(month)}&date=${encodeURIComponent(date)}&updated=1&scroll=manual`);
}

export async function deleteCalendarAppointmentAction(appointmentId: string, formData: FormData) {
  const session = await getSession();
  if (!session || session.role !== "CLIENT" || !session.clientId) {
    throw new Error("Unauthorized");
  }

  const month = stringValue(formData, "month");
  const date = stringValue(formData, "date");

  const appointment = await prisma.appointment.findFirst({
    where: {
      id: appointmentId,
      clientId: session.clientId
    }
  });

  await prisma.appointment.deleteMany({
    where: {
      id: appointmentId,
      clientId: session.clientId
    }
  });

  await writeAuditLog({
    session,
    action: "appointment.deleted",
    entityType: "Appointment",
    entityId: appointmentId,
    entityLabel: appointment?.customerName || null,
    details: { clientId: session.clientId }
  });

  redirect(`/client/calendar?month=${encodeURIComponent(month)}&date=${encodeURIComponent(date)}&deleted=1&scroll=manual`);
}

function requiredString(formData: FormData, key: string) {
  const value = stringValue(formData, key);
  if (!value) throw new Error(`${key} is required`);
  return value;
}

function stringValue(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

function phoneValue(formData: FormData, key: string) {
  const rawValue = formData
    .getAll(key)
    .map((value) => String(value || "").trim())
    .reverse()
    .find(Boolean) || "";

  return normalizePhoneNumber(rawValue);
}

function requiredStatus(formData: FormData) {
  const value = requiredString(formData, "status");
  if (!(appointmentStatuses as readonly string[]).includes(value)) {
    throw new Error("Invalid appointment status");
  }
  return value;
}

function normalizePhoneNumber(value: string) {
  const compact = value.replace(/[^\d+]/g, "");
  if (!compact) return "";
  if (compact.startsWith("+")) return `+${compact.slice(1).replace(/[^\d]/g, "")}`;
  return compact.replace(/[^\d]/g, "");
}

function isValidPhoneNumber(value: string) {
  return value.replace(/[^\d]/g, "").length >= 6;
}

function isoDayOfWeek(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  const weekDay = parsed.getDay();
  return weekDay === 0 ? 7 : weekDay;
}

function isInsideWorkingWindow(
  date: string,
  startTime: string,
  durationMinutes: number,
  ruleStartTime: string,
  ruleEndTime: string,
  timezone = DEFAULT_TIMEZONE
) {
  const appointmentStart = minutesFromTime(startTime);
  const appointmentEnd = appointmentStart + durationMinutes;
  const ruleStart = minutesFromTime(ruleStartTime);
  const ruleEnd = minutesFromTime(ruleEndTime);

  // Manual appointments must fit fully inside one active working-hours rule.
  if (appointmentStart < ruleStart || appointmentEnd > ruleEnd) return false;

  const startsAt = parseZonedDateTime(date, startTime, timezone);
  const endsAt = new Date(startsAt.getTime() + durationMinutes * 60 * 1000);
  return formatDateOnlyInTimezone(startsAt, timezone) === date && formatDateOnlyInTimezone(endsAt, timezone) === date;
}

function minutesFromTime(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + (minutes || 0);
}

async function clientTimezone(clientId: string) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { timezone: true }
  });
  return normalizeTimezone(client?.timezone);
}
