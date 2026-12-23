"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { requireAdminPermission } from "@/lib/permissions";
import { parseZonedDateTime } from "@/lib/timezones";

export type AddAppointmentFromCallState = {
  ok: boolean;
  message: string;
  appointmentId?: string;
};

export async function markCallReviewedAction(callId: string) {
  const session = await requireAdminPermission("CALLS");

  await prisma.call.update({
    where: { id: callId },
    data: { reviewedAt: new Date() }
  });

  await writeAuditLog({ session, action: "call.reviewed", entityType: "Call", entityId: callId });

  revalidatePath("/calls");
}

export async function markCallUnreviewedAction(callId: string) {
  const session = await requireAdminPermission("CALLS");

  await prisma.call.update({
    where: { id: callId },
    data: { reviewedAt: null }
  });

  await writeAuditLog({ session, action: "call.unreviewed", entityType: "Call", entityId: callId });

  revalidatePath("/calls");
}

export async function updateCallReviewAction(callId: string, formData: FormData) {
  const session = await requireAdminPermission("CALLS");

  const priority = String(formData.get("reviewPriority") || "NORMAL");
  const allowed = ["LOW", "NORMAL", "HIGH"];
  if (!allowed.includes(priority)) throw new Error("Invalid priority");

  const reviewNote = String(formData.get("reviewNote") || "").trim();

  await prisma.call.update({
    where: { id: callId },
    data: {
      reviewPriority: priority as any,
      reviewNote: reviewNote || null
    }
  });

  await writeAuditLog({
    session,
    action: "call_review.updated",
    entityType: "Call",
    entityId: callId,
    details: { priority, hasNote: Boolean(reviewNote) }
  });

  revalidatePath("/calls");
}

export async function addAppointmentFromCallAction(
  callId: string,
  _previousState: AddAppointmentFromCallState,
  formData: FormData
): Promise<AddAppointmentFromCallState> {
  const session = await requireAdminPermission("APPOINTMENTS");

  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: {
      client: true
    }
  });
  if (!call || !call.clientId || !call.client) {
    return { ok: false, message: "Poziv nije povezan s aktivnim klijentom." };
  }
  if (call.client.productType !== "APPOINTMENT_RECEPTIONIST") {
    return { ok: false, message: "Ovaj brzi unos trenutno je namijenjen terminima, ne restoranskim rezervacijama." };
  }

  const serviceId = stringValue(formData, "serviceId");
  const customerName = stringValue(formData, "customerName");
  const customerPhone = normalizePhoneNumber(stringValue(formData, "customerPhone") || call.callerPhone || "");
  const date = stringValue(formData, "date");
  const time = stringValue(formData, "time");
  const notes = stringValue(formData, "notes");

  if (!serviceId) return { ok: false, message: "Odaberi uslugu." };
  if (!customerName) return { ok: false, message: "Upiši ime osobe." };
  if (customerPhone.replace(/\D/g, "").length < 6) return { ok: false, message: "Upiši ispravan broj telefona." };
  if (!date || !time) return { ok: false, message: "Odaberi datum i vrijeme termina." };

  const service = await prisma.service.findFirst({
    where: {
      id: serviceId,
      clientId: call.clientId,
      isActive: true
    }
  });
  if (!service) return { ok: false, message: "Usluga nije pronađena ili nije aktivna." };

  const startsAt = parseZonedDateTime(date, time, call.client.timezone);
  const endsAt = addMinutes(startsAt, service.durationMinutes);
  const availability = await appointmentAvailabilityReason({
    clientId: call.clientId,
    startsAt,
    endsAt,
    timezone: call.client.timezone
  });
  if (!availability.ok) return availability;

  const appointment = await prisma.appointment.create({
    data: {
      clientId: call.clientId,
      serviceId: service.id,
      callId: call.id,
      customerName,
      customerPhone,
      startsAt,
      endsAt,
      status: "CONFIRMED",
      source: "admin_call_review",
      notes: notes || `Dodano iz pregleda poziva ${call.id}`
    }
  });

  await prisma.call.update({
    where: { id: call.id },
    data: {
      reviewedAt: new Date(),
      reviewNote: "Termin ručno dodan iz pregleda poziva."
    }
  });

  await writeAuditLog({
    session,
    action: "appointment.created_from_call_review",
    entityType: "Appointment",
    entityId: appointment.id,
    entityLabel: `${customerName} - ${service.name}`,
    details: {
      callId: call.id,
      clientId: call.clientId,
      startsAt: appointment.startsAt.toISOString(),
      serviceName: service.name
    }
  });

  revalidatePath("/calls");
  revalidatePath("/appointments");
  revalidatePath("/client/calendar");

  return {
    ok: true,
    message: "Termin je dodan i poziv je označen kao pregledan.",
    appointmentId: appointment.id
  };
}

async function appointmentAvailabilityReason({
  clientId,
  startsAt,
  endsAt,
  timezone
}: {
  clientId: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
}): Promise<AddAppointmentFromCallState> {
  const dayOfWeek = isoDayOfWeek(startsAt, timezone);
  const time = timeInTimezone(startsAt, timezone);
  const endTime = timeInTimezone(endsAt, timezone);

  const rules = await prisma.availabilityRule.findMany({
    where: {
      clientId,
      dayOfWeek,
      isActive: true
    }
  });
  const withinWorkingHours = rules.some((rule) => rule.startTime <= time && rule.endTime >= endTime);
  if (!withinWorkingHours) {
    return { ok: false, message: "Termin je izvan radnog vremena klijenta." };
  }

  const [appointmentOverlap, blockedOverlap] = await Promise.all([
    prisma.appointment.findFirst({
      where: {
        clientId,
        status: { in: ["PENDING", "CONFIRMED", "NEEDS_REVIEW"] },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt }
      },
      select: { id: true, customerName: true, startsAt: true }
    }),
    prisma.blockedTime.findFirst({
      where: {
        clientId,
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt }
      },
      select: { reason: true }
    })
  ]);

  if (appointmentOverlap) {
    return {
      ok: false,
      message: `Taj termin se preklapa s postojećim terminom${appointmentOverlap.customerName ? ` za ${appointmentOverlap.customerName}` : ""}.`
    };
  }
  if (blockedOverlap) {
    return {
      ok: false,
      message: blockedOverlap.reason
        ? `Taj termin je blokiran: ${blockedOverlap.reason}.`
        : "Taj termin je blokiran u kalendaru."
    };
  }

  return { ok: true, message: "" };
}

function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + Math.max(15, Number(minutes) || 15) * 60 * 1000);
}

function isoDayOfWeek(date: Date, timezone: string) {
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "long"
  }).format(date);
  return {
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
    Sunday: 7
  }[weekday] || 1;
}

function timeInTimezone(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.hour}:${map.minute}`;
}

function stringValue(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

function normalizePhoneNumber(value: string) {
  const compact = String(value || "").replace(/[^\d+]/g, "");
  if (!compact) return "";
  if (compact.startsWith("+")) return `+${compact.slice(1).replace(/[^\d]/g, "")}`;
  return compact.replace(/[^\d]/g, "");
}
