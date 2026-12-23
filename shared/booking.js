import { prisma } from "./db.js";

const DEFAULT_SLOT_STEP_MINUTES = 15;
const DEFAULT_TIMEZONE = "Europe/Zagreb";
const MIN_BOOKING_DURATION_MINUTES = 15;

export async function findClientByPhoneNumber(phoneNumber) {
  const normalized = normalizePhoneNumber(phoneNumber);
  if (!normalized) return null;

  return prisma.client.findFirst({
    where: {
      phoneNumber: normalized,
      isActive: true
    },
    include: {
      services: {
        where: { isActive: true },
        orderBy: { name: "asc" }
      },
      availabilityRules: {
        where: { isActive: true },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }]
      }
    }
  });
}

export async function findServiceByName(clientId, serviceName) {
  if (!clientId || !serviceName) return null;
  const normalizedTarget = normalizeText(serviceName);
  const targetTokens = significantTokens(normalizedTarget);

  const services = await prisma.service.findMany({
    where: {
      clientId,
      isActive: true
    },
    orderBy: { name: "asc" }
  });

  const exact =
    services.find((service) => normalizeText(service.name) === normalizedTarget) ||
    services.find((service) => normalizeText(service.name).includes(normalizedTarget)) ||
    services.find((service) => normalizedTarget.includes(normalizeText(service.name)));
  if (exact) return exact;

  const ranked = services
    .map((service) => ({
      service,
      score: serviceMatchScore(service, normalizedTarget, targetTokens)
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  return ranked[0]?.service || null;
}

export async function checkAvailability({
  clientId,
  serviceName,
  serviceId,
  date,
  limit = 8,
  slotStepMinutes = DEFAULT_SLOT_STEP_MINUTES,
  excludeAppointmentId
}) {
  if (!clientId) throw new Error("clientId is required");
  if (!date) throw new Error("date is required");

  const client = await prisma.client.findUnique({
    where: { id: clientId }
  });
  if (!client || !client.isActive) throw new Error("Active client not found");

  const service = serviceId
    ? await prisma.service.findFirst({ where: { id: serviceId, clientId, isActive: true } })
    : await findServiceByName(clientId, serviceName);

  if (!service) throw new Error(`Service not found: ${serviceName || serviceId}`);

  const timezone = client.timezone || DEFAULT_TIMEZONE;
  const targetDate = parseDateOnly(date, timezone);
  const dateOnly = toDateOnly(targetDate, timezone);
  const dayOfWeek = getIsoDayOfWeek(targetDate, timezone);

  const rules = await prisma.availabilityRule.findMany({
    where: {
      clientId,
      dayOfWeek,
      isActive: true
    },
    orderBy: { startTime: "asc" }
  });

  if (!rules.length) {
    return {
      clientId,
      service,
      date: dateOnly,
      workingWindows: [],
      availableSlots: []
    };
  }

  const dayStart = parseZonedDateTime(dateOnly, "00:00", timezone);
  const dayEnd = parseZonedDateTime(addDaysToDateOnly(dateOnly, 1), "00:00", timezone);

  const [appointments, blockedTimes] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        clientId,
        ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
        status: { in: ["PENDING", "CONFIRMED", "NEEDS_REVIEW"] },
        startsAt: { lt: dayEnd },
        endsAt: { gt: dayStart }
      },
      orderBy: { startsAt: "asc" }
    }),
    prisma.blockedTime.findMany({
      where: {
        clientId,
        startsAt: { lt: dayEnd },
        endsAt: { gt: dayStart }
      },
      orderBy: { startsAt: "asc" }
    })
  ]);

  const busyIntervals = [
    ...appointments.map((appointment) => ({
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt
    })),
    ...blockedTimes.map((blockedTime) => ({
      startsAt: blockedTime.startsAt,
      endsAt: blockedTime.endsAt
    }))
  ];

  const availableSlots = [];
  const durationMinutes = normalizedDurationMinutes(service.durationMinutes);
  for (const rule of rules) {
    const windowStart = combineDateAndTime(dateOnly, rule.startTime, timezone);
    const windowEnd = combineDateAndTime(dateOnly, rule.endTime, timezone);

    for (
      let slotStart = new Date(windowStart);
      addMinutes(slotStart, durationMinutes) <= windowEnd;
      slotStart = addMinutes(slotStart, slotStepMinutes)
    ) {
      const slotEnd = addMinutes(slotStart, durationMinutes);
      if (!overlapsAny(slotStart, slotEnd, busyIntervals)) {
        availableSlots.push({
          startsAt: slotStart,
          endsAt: slotEnd,
          label: formatSlotLabel(slotStart, slotEnd, timezone)
        });
        if (availableSlots.length >= limit) break;
      }
    }
    if (availableSlots.length >= limit) break;
  }

  return {
    clientId,
    service,
    date: dateOnly,
    workingWindows: rules.map((rule) => ({
      dayOfWeek: rule.dayOfWeek,
      startTime: rule.startTime,
      endTime: rule.endTime
    })),
    availableSlots
  };
}

export async function findAppointments({
  clientId,
  customerPhone,
  customerName,
  date,
  limit = 5,
  requireNameMatch = false
}) {
  if (!clientId) throw new Error("clientId is required");

  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client || !client.isActive) throw new Error("Active client not found");

  const timezone = client.timezone || DEFAULT_TIMEZONE;
  const normalizedPhone = normalizePhoneNumber(customerPhone);
  const normalizedName = normalizePersonName(customerName);
  if (!isValidPhoneNumber(normalizedPhone) && !(normalizedName && date)) {
    throw new Error("A caller phone or customer name with appointment date is required");
  }

  let startsAt = { gte: new Date(Date.now() - 2 * 60 * 60 * 1000) };
  if (date) {
    const dateOnly = toDateOnly(parseDateOnly(date, timezone), timezone);
    startsAt = {
      gte: parseZonedDateTime(dateOnly, "00:00", timezone),
      lt: parseZonedDateTime(addDaysToDateOnly(dateOnly, 1), "00:00", timezone)
    };
  }

  const candidates = await prisma.appointment.findMany({
    where: {
      clientId,
      status: { in: ["PENDING", "CONFIRMED", "NEEDS_REVIEW"] },
      startsAt
    },
    include: {
      service: true
    },
    orderBy: { startsAt: "asc" },
    take: 100
  });

  return candidates
    .filter((appointment) => {
      const phoneMatches =
        isValidPhoneNumber(normalizedPhone) &&
        phoneNumbersMatch(appointment.customerPhone, normalizedPhone);
      const nameMatches =
        Boolean(normalizedName) &&
        personNamesMatch(appointment.customerName, normalizedName);
      if (requireNameMatch) return phoneMatches && nameMatches;
      return phoneMatches || (Boolean(date) && nameMatches);
    })
    .slice(0, Math.max(1, Math.min(Number(limit) || 5, 10)));
}

export async function rescheduleAppointment({
  clientId,
  appointmentId,
  startsAt,
  customerPhone,
  customerName,
  originalDate,
  callId
}) {
  if (!clientId) throw new Error("clientId is required");
  if (!appointmentId) throw new Error("appointmentId is required");
  if (!startsAt) throw new Error("startsAt is required");

  const appointment = await prisma.appointment.findFirst({
    where: { id: appointmentId, clientId },
    include: {
      client: true,
      service: true
    }
  });
  if (!appointment) throw new Error("Appointment not found");
  if (!["PENDING", "CONFIRMED", "NEEDS_REVIEW"].includes(appointment.status)) {
    throw new Error("Appointment can no longer be rescheduled");
  }
  if (!appointment.serviceId || !appointment.service) {
    throw new Error("Appointment service is missing");
  }

  const timezone = appointment.client.timezone || DEFAULT_TIMEZONE;
  const phoneMatches =
    isValidPhoneNumber(customerPhone) &&
    phoneNumbersMatch(appointment.customerPhone, customerPhone);
  const nameAndDateMatch =
    Boolean(originalDate) &&
    personNamesMatch(appointment.customerName, customerName) &&
    toDateOnly(appointment.startsAt, timezone) ===
      toDateOnly(parseDateOnly(originalDate, timezone), timezone);
  if (!phoneMatches && !nameAndDateMatch) {
    throw new Error("Appointment identity could not be verified");
  }

  const newStart = new Date(startsAt);
  if (Number.isNaN(newStart.getTime())) throw new Error("Invalid startsAt");
  if (newStart.getTime() === appointment.startsAt.getTime()) return appointment;

  const availability = await checkAvailability({
    clientId,
    serviceId: appointment.serviceId,
    date: toDateOnly(newStart, timezone),
    limit: 200,
    excludeAppointmentId: appointment.id
  });
  const matchingSlot = availability.availableSlots.find(
    (slot) => slot.startsAt.getTime() === newStart.getTime()
  );
  if (!matchingSlot) throw new Error("Requested appointment time is not available");

  const newEnd = addMinutes(
    newStart,
    normalizedDurationMinutes(appointment.service.durationMinutes)
  );

  return prisma.$transaction(async (tx) => {
    await tx.appointmentReminder.deleteMany({
      where: { appointmentId: appointment.id }
    });

    return tx.appointment.update({
      where: { id: appointment.id },
      data: {
        startsAt: newStart,
        endsAt: newEnd,
        status: "CONFIRMED",
        ...(callId ? { callId } : {})
      },
      include: {
        client: true,
        service: true
      }
    });
  });
}

export async function cancelAppointment({
  clientId,
  appointmentId,
  customerPhone,
  customerName,
  originalDate,
  callId
}) {
  if (!clientId) throw new Error("clientId is required");
  if (!appointmentId) throw new Error("appointmentId is required");

  const appointment = await prisma.appointment.findFirst({
    where: { id: appointmentId, clientId },
    include: {
      client: true,
      service: true
    }
  });
  if (!appointment) throw new Error("Appointment not found");
  if (!["PENDING", "CONFIRMED", "NEEDS_REVIEW"].includes(appointment.status)) {
    throw new Error("Appointment can no longer be cancelled");
  }

  const timezone = appointment.client.timezone || DEFAULT_TIMEZONE;
  const phoneMatches =
    isValidPhoneNumber(customerPhone) &&
    phoneNumbersMatch(appointment.customerPhone, customerPhone);
  const nameAndDateMatch =
    Boolean(originalDate) &&
    personNamesMatch(appointment.customerName, customerName) &&
    toDateOnly(appointment.startsAt, timezone) ===
      toDateOnly(parseDateOnly(originalDate, timezone), timezone);
  if (!phoneMatches && !nameAndDateMatch) {
    throw new Error("Appointment identity could not be verified");
  }

  return prisma.$transaction(async (tx) => {
    await tx.appointmentReminder.updateMany({
      where: {
        appointmentId: appointment.id,
        status: { not: "SENT" }
      },
      data: {
        status: "SKIPPED",
        error: "appointment_cancelled"
      }
    });

    const cancelled = await tx.appointment.update({
      where: { id: appointment.id },
      data: { status: "CANCELLED" },
      include: {
        client: true,
        service: true
      }
    });

    await tx.auditLog.create({
      data: {
        actorName: "AI receptionist",
        action: "APPOINTMENT_CANCELLED_BY_PHONE",
        entityType: "Appointment",
        entityId: appointment.id,
        entityLabel: `${appointment.customerName || "Customer"} - ${appointment.service?.name || "Appointment"}`,
        details: {
          previousStatus: appointment.status,
          startsAt: appointment.startsAt.toISOString(),
          callId: callId || null
        }
      }
    });

    return cancelled;
  });
}

export async function bookAppointment({
  clientId,
  serviceName,
  serviceId,
  startsAt,
  customerName,
  customerPhone,
  customerEmail,
  notes,
  callId,
  status = "CONFIRMED"
}) {
  if (!clientId) throw new Error("clientId is required");
  if (!startsAt) throw new Error("startsAt is required");
  if (!serviceName && !serviceId) throw new Error("serviceName or serviceId is required");
  if (!String(customerName || "").trim()) throw new Error("customerName is required");
  if (!isValidPhoneNumber(customerPhone)) throw new Error("customerPhone is required");

  const service = serviceId
    ? await prisma.service.findFirst({ where: { id: serviceId, clientId, isActive: true } })
    : await findServiceByName(clientId, serviceName);

  if (!service) throw new Error(`Service not found: ${serviceName || serviceId}`);

  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) throw new Error("Invalid startsAt");
  const durationMinutes = normalizedDurationMinutes(service.durationMinutes);
  const end = addMinutes(start, durationMinutes);
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  const timezone = client?.timezone || DEFAULT_TIMEZONE;

  const availability = await checkAvailability({
    clientId,
    serviceId: service.id,
    date: toDateOnly(start, timezone),
    limit: 96
  });

  const matchingSlot = availability.availableSlots.find(
    (slot) => slot.startsAt.getTime() === start.getTime()
  );
  if (!matchingSlot) {
    throw new Error("Requested appointment time is not available");
  }

  return prisma.appointment.create({
    data: {
      clientId,
      serviceId: service.id,
      callId: callId || null,
      customerName: customerName || null,
      customerPhone: customerPhone ? normalizePhoneNumber(customerPhone) : null,
      customerEmail: customerEmail || null,
      startsAt: start,
      endsAt: end,
      status,
      notes: notes || null
    },
    include: {
      service: true,
      client: true
    }
  });
}

export function normalizePhoneNumber(value) {
  const compact = String(value || "").replace(/[^\d+]/g, "");
  if (!compact) return "";
  if (compact.startsWith("+")) return `+${compact.slice(1).replace(/[^\d]/g, "")}`;
  return compact.replace(/[^\d]/g, "");
}

function isValidPhoneNumber(value) {
  return normalizePhoneNumber(value).replace(/[^\d]/g, "").length >= 6;
}

function phoneNumbersMatch(left, right) {
  const leftDigits = normalizePhoneNumber(left).replace(/\D/g, "");
  const rightDigits = normalizePhoneNumber(right).replace(/\D/g, "");
  if (leftDigits.length < 6 || rightDigits.length < 6) return false;
  if (leftDigits === rightDigits) return true;
  const comparableLength = Math.min(9, leftDigits.length, rightDigits.length);
  return leftDigits.slice(-comparableLength) === rightDigits.slice(-comparableLength);
}

function normalizePersonName(value) {
  return normalizeText(value)
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function personNamesMatch(left, right) {
  const leftName = normalizePersonName(left);
  const rightName = normalizePersonName(right);
  if (!leftName || !rightName) return false;
  if (leftName === rightName) return true;
  if (editDistance(leftName, rightName) <= 2) return true;

  const leftParts = leftName.split(" ");
  const rightParts = rightName.split(" ");
  if (leftParts.length < 2 || rightParts.length < 2) return false;
  return (
    editDistance(leftParts[0], rightParts[0]) <= 1 &&
    editDistance(leftParts.at(-1), rightParts.at(-1)) <= 2
  );
}

function editDistance(left, right) {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex];
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      current[rightIndex] = Math.min(
        current[rightIndex - 1] + 1,
        previous[rightIndex] + 1,
        previous[rightIndex - 1] +
          (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1)
      );
    }
    previous.splice(0, previous.length, ...current);
  }
  return previous[right.length];
}

function normalizeText(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function serviceMatchScore(service, normalizedTarget, targetTokens) {
  const normalizedName = normalizeText(service.name);
  const normalizedDescription = normalizeText(service.description || "");
  const searchableText = `${normalizedName} ${normalizedDescription}`.trim();
  const serviceTokens = significantTokens(searchableText);
  let score = 0;

  for (const token of targetTokens) {
    if (serviceTokens.has(token)) score += 3;
    if (normalizedName.includes(token)) score += 2;
    if (normalizedDescription.includes(token)) score += 1;
  }

  if (normalizedDescription && normalizedTarget.includes(normalizedName)) score += 4;
  if (normalizedDescription && normalizedDescription.includes(normalizedTarget)) score += 4;

  return score;
}

function significantTokens(value) {
  const stopWords = new Set([
    "me",
    "mi",
    "je",
    "sam",
    "imam",
    "trebam",
    "treba",
    "zelim",
    "zbog",
    "kod",
    "za",
    "na",
    "u",
    "i",
    "ili",
    "da",
    "se",
    "to",
    "ne",
    "znam"
  ]);

  return new Set(
    String(value || "")
      .split(/[^a-z0-9]+/i)
      .map((token) => token.trim())
      .filter((token) => token.length >= 3 && !stopWords.has(token))
  );
}

function parseDateOnly(value, timezone = DEFAULT_TIMEZONE) {
  if (value instanceof Date) return value;
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) throw new Error(`Invalid date: ${value}`);
    return parsed;
  }
  return parseZonedDateTime(`${match[1]}-${match[2]}-${match[3]}`, "00:00", timezone);
}

export function toDateOnly(date, timezone = DEFAULT_TIMEZONE) {
  const parts = datePartsInTimezone(date, timezone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function getIsoDayOfWeek(date, timezone = DEFAULT_TIMEZONE) {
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

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

function normalizedDurationMinutes(value) {
  const duration = Number(value);
  if (!Number.isFinite(duration) || duration < MIN_BOOKING_DURATION_MINUTES) {
    return MIN_BOOKING_DURATION_MINUTES;
  }
  return Math.round(duration);
}

function combineDateAndTime(dateOnly, time, timezone = DEFAULT_TIMEZONE) {
  return parseZonedDateTime(dateOnly, time, timezone);
}

function overlapsAny(startsAt, endsAt, intervals) {
  return intervals.some((interval) => startsAt < interval.endsAt && endsAt > interval.startsAt);
}

function formatSlotLabel(startsAt, endsAt, timezone = DEFAULT_TIMEZONE) {
  return `${formatTime(startsAt, timezone)}-${formatTime(endsAt, timezone)}`;
}

function formatTime(date, timezone = DEFAULT_TIMEZONE) {
  const parts = datePartsInTimezone(date, timezone);
  return `${parts.hour}:${parts.minute}`;
}

export function parseZonedDateTime(dateOnly, time, timezone = DEFAULT_TIMEZONE) {
  const [year, month, day] = String(dateOnly).split("-").map(Number);
  const [hour, minute] = String(time).split(":").map(Number);
  if (![year, month, day, hour].every(Number.isFinite)) {
    throw new Error(`Invalid datetime: ${dateOnly} ${time}`);
  }

  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute || 0, 0, 0));
  const offset = timezoneOffsetMinutes(utcGuess, timezone);
  const firstPass = new Date(utcGuess.getTime() - offset * 60 * 1000);
  const correctedOffset = timezoneOffsetMinutes(firstPass, timezone);
  return new Date(utcGuess.getTime() - correctedOffset * 60 * 1000);
}

function timezoneOffsetMinutes(date, timezone = DEFAULT_TIMEZONE) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    timeZoneName: "shortOffset"
  }).formatToParts(date);
  const value = parts.find((part) => part.type === "timeZoneName")?.value || "GMT+1";
  const match = value.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!match) return 60;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3] || 0));
}

function datePartsInTimezone(date, timezone = DEFAULT_TIMEZONE) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

export function addDaysToDateOnly(dateOnly, days) {
  const [year, month, day] = String(dateOnly).split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days, 12, 0, 0));
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0")
  ].join("-");
}
