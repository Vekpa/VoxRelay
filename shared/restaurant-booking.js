import { prisma } from "./db.js";
import { addDaysToDateOnly, normalizePhoneNumber, parseZonedDateTime, toDateOnly } from "./booking.js";

const ACTIVE_RESERVATION_STATUSES = ["PENDING", "CONFIRMED", "ARRIVING", "SEATED", "NEEDS_REVIEW"];
const MANAGEABLE_RESERVATION_STATUSES = ["PENDING", "CONFIRMED", "NEEDS_REVIEW"];
const DEFAULT_TIMEZONE = "Europe/Zagreb";
const SLOT_STEP_MINUTES = 15;

export async function checkRestaurantAvailability({
  clientId,
  date,
  partySize,
  preferredTime,
  preferredArea,
  excludeReservationId,
  limit = 8
}) {
  const context = await loadRestaurantContext(prisma, {
    clientId,
    date,
    partySize,
    preferredArea,
    excludeReservationId
  });
  const slots = buildAvailableSlots(context)
    .filter((slot) => matchesPreferredTime(slot.startsAt, preferredTime, context.timezone))
    .slice(0, clampInteger(limit, 1, 50, 8));

  return {
    clientId,
    date: context.dateOnly,
    partySize: context.partySize,
    durationMinutes: context.settings.defaultReservationMinutes,
    requiresManualReview: context.partySize > context.settings.maxAutomaticPartySize,
    workingWindows: context.rules.map((rule) => ({
      startTime: rule.startTime,
      endTime: rule.endTime
    })),
    availableSlots: slots
  };
}

export async function findRestaurantReservations({
  clientId,
  customerPhone,
  customerName,
  date,
  limit = 5,
  requireNameMatch = false
}) {
  if (!clientId) throw new Error("clientId is required");

  const client = await prisma.client.findFirst({
    where: {
      id: clientId,
      isActive: true,
      productType: "RESTAURANT_RECEPTIONIST"
    }
  });
  if (!client) throw new Error("Active restaurant client not found");

  const timezone = client.timezone || DEFAULT_TIMEZONE;
  const normalizedPhone = normalizePhoneNumber(customerPhone);
  const normalizedName = normalizePersonName(customerName);
  if (!isValidPhoneNumber(normalizedPhone) && !(normalizedName && date)) {
    throw new Error("A caller phone or customer name with reservation date is required");
  }

  let startsAt = { gte: new Date(Date.now() - 2 * 60 * 60 * 1000) };
  if (date) {
    const dateOnly = toDateOnly(parseDateOnly(date, timezone), timezone);
    startsAt = {
      gte: parseZonedDateTime(dateOnly, "00:00", timezone),
      lt: parseZonedDateTime(addDaysToDateOnly(dateOnly, 1), "00:00", timezone)
    };
  }

  const candidates = await prisma.restaurantReservation.findMany({
    where: {
      clientId,
      status: { in: MANAGEABLE_RESERVATION_STATUSES },
      startsAt
    },
    include: {
      preferredArea: true,
      tables: {
        include: { table: true }
      }
    },
    orderBy: { startsAt: "asc" },
    take: 100
  });

  return candidates
    .filter((reservation) => {
      const phoneMatches =
        isValidPhoneNumber(normalizedPhone) &&
        phoneNumbersMatch(reservation.customerPhone, normalizedPhone);
      const nameMatches =
        Boolean(normalizedName) &&
        personNamesMatch(reservation.customerName, normalizedName);
      if (requireNameMatch) return phoneMatches && nameMatches;
      return phoneMatches || (Boolean(date) && nameMatches);
    })
    .slice(0, clampInteger(limit, 1, 10, 5));
}

export async function rescheduleRestaurantReservation({
  clientId,
  reservationId,
  startsAt,
  partySize,
  customerPhone,
  customerName,
  originalDate,
  preferredArea,
  callId
}) {
  if (!clientId) throw new Error("clientId is required");
  if (!reservationId) throw new Error("reservationId is required");
  if (!startsAt) throw new Error("startsAt is required");

  const requestedStart = new Date(startsAt);
  if (Number.isNaN(requestedStart.getTime())) throw new Error("Invalid startsAt");

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const reservation = await tx.restaurantReservation.findFirst({
          where: { id: reservationId, clientId },
          include: {
            client: true,
            preferredArea: true,
            tables: {
              include: { table: true }
            }
          }
        });
        if (!reservation) throw new Error("Restaurant reservation not found");
        if (!MANAGEABLE_RESERVATION_STATUSES.includes(reservation.status)) {
          throw new Error("Restaurant reservation can no longer be rescheduled");
        }

        assertReservationIdentity(reservation, {
          customerPhone,
          customerName,
          originalDate
        });

        const timezone = reservation.client.timezone || DEFAULT_TIMEZONE;
        const nextPartySize = clampInteger(partySize, 1, 100, reservation.partySize);
        const context = await loadRestaurantContext(tx, {
          clientId,
          date: toDateOnly(requestedStart, timezone),
          partySize: nextPartySize,
          preferredArea: preferredArea || reservation.preferredArea?.name,
          excludeReservationId: reservation.id
        });
        if (context.partySize > context.settings.maxAutomaticPartySize) {
          throw new Error("Party size requires manual review");
        }
        const matchingSlot = buildAvailableSlots(context).find(
          (slot) => slot.startsAt.getTime() === requestedStart.getTime()
        );
        if (!matchingSlot) {
          throw new Error("Requested restaurant time is not available");
        }

        await tx.restaurantReservationTable.deleteMany({
          where: { reservationId: reservation.id }
        });
        await tx.appointmentReminder.deleteMany({
          where: { restaurantReservationId: reservation.id }
        });

        const updated = await tx.restaurantReservation.update({
          where: { id: reservation.id },
          data: {
            callId: callId || reservation.callId,
            preferredAreaId: matchingSlot.areaId || null,
            partySize: context.partySize,
            startsAt: matchingSlot.startsAt,
            endsAt: matchingSlot.endsAt,
            status: "CONFIRMED",
            tables: {
              create: matchingSlot.tableIds.map((tableId) => ({ tableId }))
            }
          },
          include: {
            preferredArea: true,
            tables: {
              include: { table: true }
            }
          }
        });

        await tx.auditLog.create({
          data: {
            actorName: "AI receptionist",
            action: "RESTAURANT_RESERVATION_RESCHEDULED_BY_PHONE",
            entityType: "RestaurantReservation",
            entityId: reservation.id,
            entityLabel: `${reservation.customerName || "Guest"} - ${context.partySize} guests`,
            details: {
              previousStartsAt: reservation.startsAt.toISOString(),
              startsAt: updated.startsAt.toISOString(),
              previousPartySize: reservation.partySize,
              partySize: updated.partySize,
              callId: callId || null
            }
          }
        });

        return updated;
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (error?.code === "P2034" && attempt < 3) continue;
      throw error;
    }
  }

  throw new Error("Restaurant reservation could not be rescheduled");
}

export async function cancelRestaurantReservation({
  clientId,
  reservationId,
  customerPhone,
  customerName,
  originalDate,
  callId
}) {
  if (!clientId) throw new Error("clientId is required");
  if (!reservationId) throw new Error("reservationId is required");

  return prisma.$transaction(async (tx) => {
    const reservation = await tx.restaurantReservation.findFirst({
      where: { id: reservationId, clientId },
      include: {
        client: true,
        preferredArea: true,
        tables: {
          include: { table: true }
        }
      }
    });
    if (!reservation) throw new Error("Restaurant reservation not found");
    if (!MANAGEABLE_RESERVATION_STATUSES.includes(reservation.status)) {
      throw new Error("Restaurant reservation can no longer be cancelled");
    }

    assertReservationIdentity(reservation, {
      customerPhone,
      customerName,
      originalDate
    });

    const cancelled = await tx.restaurantReservation.update({
      where: { id: reservation.id },
      data: {
        status: "CANCELLED",
        callId: callId || reservation.callId
      },
      include: {
        preferredArea: true,
        tables: {
          include: { table: true }
        }
      }
    });
    await tx.appointmentReminder.updateMany({
      where: {
        restaurantReservationId: reservation.id,
        status: { not: "SENT" }
      },
      data: {
        status: "SKIPPED",
        error: "restaurant_reservation_cancelled"
      }
    });

    await tx.auditLog.create({
      data: {
        actorName: "AI receptionist",
        action: "RESTAURANT_RESERVATION_CANCELLED_BY_PHONE",
        entityType: "RestaurantReservation",
        entityId: reservation.id,
        entityLabel: `${reservation.customerName || "Guest"} - ${reservation.partySize} guests`,
        details: {
          previousStatus: reservation.status,
          startsAt: reservation.startsAt.toISOString(),
          partySize: reservation.partySize,
          callId: callId || null
        }
      }
    });

    return cancelled;
  }, { isolationLevel: "Serializable" });
}

export async function markRestaurantLateArrival({
  clientId,
  reservationId,
  estimatedDelayMinutes,
  customerPhone,
  customerName,
  originalDate,
  callId
}) {
  if (!clientId) throw new Error("clientId is required");
  if (!reservationId) throw new Error("reservationId is required");
  const delayMinutes = clampInteger(estimatedDelayMinutes, 1, 180, 15);

  return prisma.$transaction(async (tx) => {
    const reservation = await tx.restaurantReservation.findFirst({
      where: { id: reservationId, clientId },
      include: { client: true }
    });
    if (!reservation) throw new Error("Restaurant reservation not found");
    if (!MANAGEABLE_RESERVATION_STATUSES.includes(reservation.status)) {
      throw new Error("Restaurant reservation can no longer be updated");
    }

    assertReservationIdentity(reservation, {
      customerPhone,
      customerName,
      originalDate
    });

    const lateNote = `Gost javlja kašnjenje oko ${delayMinutes} min.`;
    const updated = await tx.restaurantReservation.update({
      where: { id: reservation.id },
      data: {
        status: "ARRIVING",
        callId: callId || reservation.callId,
        notes: reservation.notes
          ? `${reservation.notes}\n${lateNote}`
          : lateNote
      }
    });

    await tx.auditLog.create({
      data: {
        actorName: "AI receptionist",
        action: "RESTAURANT_GUEST_LATE_ARRIVAL_REPORTED",
        entityType: "RestaurantReservation",
        entityId: reservation.id,
        entityLabel: `${reservation.customerName || "Guest"} - ${reservation.partySize} guests`,
        details: {
          previousStatus: reservation.status,
          estimatedDelayMinutes: delayMinutes,
          startsAt: reservation.startsAt.toISOString(),
          callId: callId || null
        }
      }
    });

    return { ...updated, estimatedDelayMinutes: delayMinutes };
  }, { isolationLevel: "Serializable" });
}

export async function bookRestaurantReservation({
  clientId,
  startsAt,
  partySize,
  customerName,
  customerPhone,
  customerEmail,
  preferredArea,
  notes,
  callId,
  source = "ai_phone"
}) {
  if (!String(customerName || "").trim()) throw new Error("customerName is required");
  const normalizedPhone = normalizePhoneNumber(customerPhone);
  if (normalizedPhone.replace(/\D/g, "").length < 6) throw new Error("customerPhone is required");

  const requestedStart = new Date(startsAt);
  if (Number.isNaN(requestedStart.getTime())) throw new Error("Invalid startsAt");

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const client = await tx.client.findUnique({
          where: { id: clientId },
          select: { timezone: true }
        });
        if (!client) throw new Error("Restaurant client not found");
        const date = toDateOnly(requestedStart, client.timezone || DEFAULT_TIMEZONE);
        const context = await loadRestaurantContext(tx, {
          clientId,
          date,
          partySize,
          preferredArea
        });
        if (context.partySize > context.settings.maxAutomaticPartySize) {
          throw new Error("Party size requires manual review");
        }
        const matchingSlot = buildAvailableSlots(context).find(
          (slot) => slot.startsAt.getTime() === requestedStart.getTime()
        );
        if (!matchingSlot) throw new Error("Requested restaurant time is not available");

        return tx.restaurantReservation.create({
          data: {
            clientId,
            callId: callId || null,
            preferredAreaId: matchingSlot.areaId || null,
            customerName: String(customerName).trim(),
            customerPhone: normalizedPhone,
            customerEmail: customerEmail || null,
            partySize: context.partySize,
            startsAt: matchingSlot.startsAt,
            endsAt: matchingSlot.endsAt,
            status: "CONFIRMED",
            notes: notes || null,
            source,
            tables: {
              create: matchingSlot.tableIds.map((tableId) => ({ tableId }))
            }
          },
          include: {
            preferredArea: true,
            tables: {
              include: { table: true }
            }
          }
        });
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (error?.code === "P2034" && attempt < 3) continue;
      throw error;
    }
  }

  throw new Error("Reservation could not be completed");
}

export async function createRestaurantReservationRequest({
  clientId,
  startsAt,
  partySize,
  customerName,
  customerPhone,
  preferredArea,
  notes,
  callId,
  source = "ai_phone"
}) {
  if (!clientId) throw new Error("clientId is required");
  if (!String(customerName || "").trim()) throw new Error("customerName is required");
  const normalizedPhone = normalizePhoneNumber(customerPhone);
  if (!isValidPhoneNumber(normalizedPhone)) throw new Error("customerPhone is required");
  const requestedStart = new Date(startsAt);
  if (Number.isNaN(requestedStart.getTime())) throw new Error("Invalid startsAt");
  const normalizedPartySize = clampInteger(partySize, 1, 100, 2);

  const client = await prisma.client.findFirst({
    where: {
      id: clientId,
      isActive: true,
      productType: "RESTAURANT_RECEPTIONIST"
    },
    include: { restaurantSettings: true }
  });
  if (!client?.restaurantSettings) throw new Error("Restaurant settings not found");

  const area = preferredArea
    ? await prisma.diningArea.findFirst({
        where: {
          clientId,
          isActive: true,
          name: { equals: String(preferredArea).trim(), mode: "insensitive" }
        }
      })
    : null;
  const requestedEnd = addMinutes(
    requestedStart,
    client.restaurantSettings.defaultReservationMinutes
  );

  return prisma.restaurantReservation.create({
    data: {
      clientId,
      callId: callId || null,
      preferredAreaId: area?.id || null,
      customerName: String(customerName).trim(),
      customerPhone: normalizedPhone,
      partySize: normalizedPartySize,
      startsAt: requestedStart,
      endsAt: requestedEnd,
      status: "NEEDS_REVIEW",
      notes: notes || "Zahtjev gosta zahtijeva ručnu potvrdu osoblja.",
      source
    },
    include: {
      preferredArea: true,
      tables: {
        include: { table: true }
      }
    }
  });
}

async function loadRestaurantContext(
  db,
  { clientId, date, partySize, preferredArea, excludeReservationId }
) {
  if (!clientId) throw new Error("clientId is required");
  if (!date) throw new Error("date is required");
  const normalizedPartySize = clampInteger(partySize, 1, 100, 2);

  const client = await db.client.findFirst({
    where: {
      id: clientId,
      isActive: true,
      productType: "RESTAURANT_RECEPTIONIST"
    },
    include: {
      restaurantSettings: true
    }
  });
  if (!client?.restaurantSettings) throw new Error("Restaurant settings not found");

  const timezone = client.timezone || DEFAULT_TIMEZONE;
  const dateOnly = toDateOnly(parseDateOnly(date, timezone), timezone);
  const dayStart = parseZonedDateTime(dateOnly, "00:00", timezone);
  const dayEnd = parseZonedDateTime(addDaysToDateOnly(dateOnly, 1), "00:00", timezone);
  const dayOfWeek = isoDayOfWeek(dayStart, timezone);

  const [rules, blockedTimes, areas, combinations, reservations] = await Promise.all([
    db.availabilityRule.findMany({
      where: { clientId, dayOfWeek, isActive: true },
      orderBy: { startTime: "asc" }
    }),
    db.blockedTime.findMany({
      where: {
        clientId,
        startsAt: { lt: dayEnd },
        endsAt: { gt: dayStart }
      }
    }),
    db.diningArea.findMany({
      where: { clientId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        tables: {
          where: { isActive: true, isReservable: true },
          orderBy: [{ capacityMax: "asc" }, { name: "asc" }]
        }
      }
    }),
    db.restaurantTableCombination.findMany({
      where: { clientId, isActive: true },
      include: {
        members: {
          include: { table: true }
        }
      }
    }),
    db.restaurantReservation.findMany({
      where: {
        clientId,
        ...(excludeReservationId ? { id: { not: excludeReservationId } } : {}),
        status: { in: ACTIVE_RESERVATION_STATUSES },
        startsAt: { lt: dayEnd },
        endsAt: { gt: dayStart }
      },
      include: {
        tables: true
      },
      orderBy: { startsAt: "asc" }
    })
  ]);

  const requestedArea = preferredArea
    ? areas.find((area) => normalizeText(area.name) === normalizeText(preferredArea))
    : null;

  return {
    client,
    settings: client.restaurantSettings,
    timezone,
    dateOnly,
    partySize: normalizedPartySize,
    rules,
    blockedTimes,
    areas,
    combinations,
    reservations,
    requestedAreaId: requestedArea?.id || null,
    outsideAdvanceWindow:
      dayStart.getTime() >
      Date.now() + client.restaurantSettings.maxAdvanceDays * 24 * 60 * 60 * 1000
  };
}

function buildAvailableSlots(context) {
  if (!context.rules.length || !context.areas.length) return [];
  if (context.partySize > context.settings.maxAutomaticPartySize) return [];
  if (context.outsideAdvanceWindow) return [];
  const slots = [];
  const duration = context.settings.defaultReservationMinutes;

  for (const rule of context.rules) {
    const windowStart = parseZonedDateTime(context.dateOnly, rule.startTime, context.timezone);
    const windowEnd = parseZonedDateTime(context.dateOnly, rule.endTime, context.timezone);

    for (
      let startsAt = new Date(windowStart);
      addMinutes(startsAt, duration) <= windowEnd;
      startsAt = addMinutes(startsAt, SLOT_STEP_MINUTES)
    ) {
      const endsAt = addMinutes(startsAt, duration);
      if (startsAt < new Date(Date.now() + context.settings.minAdvanceMinutes * 60 * 1000)) continue;
      if (overlapsAny(startsAt, endsAt, context.blockedTimes)) continue;

      const assignment = findBestAssignment(context, startsAt, endsAt);
      if (!assignment) continue;
      slots.push({
        startsAt,
        endsAt,
        tableIds: assignment.tableIds,
        tableNames: assignment.tableNames,
        areaId: assignment.areaId,
        areaName: assignment.areaName,
        capacity: assignment.capacity,
        assignmentType: assignment.assignmentType
      });
    }
  }

  return slots;
}

function findBestAssignment(context, startsAt, endsAt) {
  const occupiedTableIds = occupiedTablesAt(context, startsAt, endsAt);
  const allowedAreas = context.requestedAreaId
    ? context.areas.filter((area) => area.id === context.requestedAreaId)
    : context.areas;

  const singleCandidates = allowedAreas
    .flatMap((area) => area.tables.map((table) => ({ area, table })))
    .filter(({ table }) =>
      table.capacityMin <= context.partySize &&
      table.capacityMax >= context.partySize &&
      !occupiedTableIds.has(table.id)
    )
    .map(({ area, table }) => ({
      tableIds: [table.id],
      tableNames: [table.name],
      areaId: area.id,
      areaName: area.name,
      capacity: table.capacityMax,
      assignmentType: "SINGLE",
      waste: table.capacityMax - context.partySize
    }))
    .sort((left, right) => left.waste - right.waste || left.capacity - right.capacity);

  if (singleCandidates.length) return singleCandidates[0];
  if (!context.settings.allowTableCombinations) return null;

  const allowedAreaIds = new Set(allowedAreas.map((area) => area.id));
  const combinationCandidates = context.combinations
    .filter((combination) =>
      combination.capacityMin <= context.partySize &&
      combination.capacityMax >= context.partySize &&
      combination.members.length > 1 &&
      combination.members.every(({ table }) =>
        table.isActive &&
        table.isReservable &&
        allowedAreaIds.has(table.diningAreaId) &&
        !occupiedTableIds.has(table.id)
      )
    )
    .map((combination) => {
      const area = allowedAreas.find((item) => item.id === combination.members[0]?.table.diningAreaId);
      return {
        tableIds: combination.members.map(({ table }) => table.id),
        tableNames: combination.members.map(({ table }) => table.name),
        areaId: area?.id || null,
        areaName: area?.name || "",
        capacity: combination.capacityMax,
        assignmentType: "COMBINATION",
        waste: combination.capacityMax - context.partySize
      };
    })
    .sort((left, right) => left.waste - right.waste || left.tableIds.length - right.tableIds.length);

  return combinationCandidates[0] || null;
}

function occupiedTablesAt(context, startsAt, endsAt) {
  const bufferMs = context.settings.tableTurnBufferMinutes * 60 * 1000;
  const occupied = new Set();

  for (const reservation of context.reservations) {
    const busyStart = new Date(reservation.startsAt.getTime() - bufferMs);
    const busyEnd = new Date(reservation.endsAt.getTime() + bufferMs);
    if (startsAt < busyEnd && endsAt > busyStart) {
      for (const assignment of reservation.tables) occupied.add(assignment.tableId);
    }
  }

  return occupied;
}

function matchesPreferredTime(startsAt, preferredTime, timezone) {
  if (!preferredTime) return true;
  const preferredMinutes = clockMinutes(preferredTime);
  if (preferredMinutes === null) return true;
  const slotMinutes = clockMinutes(formatTime(startsAt, timezone));
  return slotMinutes !== null && Math.abs(slotMinutes - preferredMinutes) <= 120;
}

function parseDateOnly(value, timezone) {
  if (value instanceof Date) return value;
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) throw new Error(`Invalid date: ${value}`);
    return parsed;
  }
  return parseZonedDateTime(`${match[1]}-${match[2]}-${match[3]}`, "00:00", timezone);
}

function isoDayOfWeek(date, timezone) {
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "long" }).format(date);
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

function formatTime(date, timezone) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date);
}

function clockMinutes(value) {
  const match = String(value || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function overlapsAny(startsAt, endsAt, intervals) {
  return intervals.some((interval) => startsAt < interval.endsAt && endsAt > interval.startsAt);
}

function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

function clampInteger(value, min, max, fallback) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function assertReservationIdentity(
  reservation,
  { customerPhone, customerName, originalDate }
) {
  const timezone = reservation.client.timezone || DEFAULT_TIMEZONE;
  const phoneMatches =
    isValidPhoneNumber(customerPhone) &&
    phoneNumbersMatch(reservation.customerPhone, customerPhone);
  const nameAndDateMatch =
    Boolean(originalDate) &&
    personNamesMatch(reservation.customerName, customerName) &&
    toDateOnly(reservation.startsAt, timezone) ===
      toDateOnly(parseDateOnly(originalDate, timezone), timezone);
  if (!phoneMatches && !nameAndDateMatch) {
    throw new Error("Restaurant reservation identity could not be verified");
  }
}

function isValidPhoneNumber(value) {
  return normalizePhoneNumber(value).replace(/\D/g, "").length >= 6;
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
