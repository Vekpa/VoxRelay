"use server";

import { revalidatePath } from "next/cache";
import type { RestaurantReservationStatus } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { dateTimePartsInTimezone, parseZonedDateTime } from "@/lib/timezones";

const ACTIVE_STATUSES: RestaurantReservationStatus[] = [
  "PENDING",
  "CONFIRMED",
  "ARRIVING",
  "SEATED",
  "NEEDS_REVIEW"
];

const ALLOWED_STATUSES: RestaurantReservationStatus[] = [
  ...ACTIVE_STATUSES,
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW"
];

export type RestaurantReservationInput = {
  reservationId?: string;
  date: string;
  time: string;
  customerName: string;
  customerPhone: string;
  partySize: number;
  tableId: string;
  areaId?: string;
  notes?: string;
  status?: RestaurantReservationStatus;
};

export type RestaurantReservationActionResult =
  | { ok: true; reservationId: string }
  | { ok: false; error: string };

export async function saveRestaurantReservationAction(
  input: RestaurantReservationInput
): Promise<RestaurantReservationActionResult> {
  const access = await requireRestaurantClient();
  let normalized: ReturnType<typeof normalizeInput>;
  try {
    normalized = normalizeInput(input);
  } catch (error) {
    return { ok: false, error: friendlyError(error) };
  }

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const reservation = await prisma.$transaction(async (tx) => {
        const settings = await tx.restaurantSettings.findUnique({
          where: { clientId: access.clientId }
        });
        if (!settings) throw new ReservationError("Postavke restorana nisu pronađene.");

        const startsAt = parseZonedDateTime(normalized.date, normalized.time, access.timezone);
        const endsAt = new Date(startsAt.getTime() + settings.defaultReservationMinutes * 60 * 1000);
        const status = normalized.status || "CONFIRMED";

        if (normalized.reservationId) {
          const existing = await tx.restaurantReservation.findFirst({
            where: { id: normalized.reservationId, clientId: access.clientId }
          });
          if (!existing) throw new ReservationError("Rezervacija više ne postoji.");
        }

        let assignment: { tableIds: string[]; areaId: string | null } | null = null;
        if (ACTIVE_STATUSES.includes(status)) {
          await validateRestaurantWindow(tx, {
            clientId: access.clientId,
            date: normalized.date,
            startsAt,
            endsAt,
            timezone: access.timezone
          });
          assignment = await resolveTableAssignment(tx, {
            clientId: access.clientId,
            reservationId: normalized.reservationId,
            startsAt,
            endsAt,
            partySize: normalized.partySize,
            requestedTableId: normalized.tableId,
            requestedAreaId: normalized.areaId,
            bufferMinutes: settings.tableTurnBufferMinutes,
            allowCombinations: settings.allowTableCombinations
          });
        }

        if (normalized.reservationId) {
          await tx.appointmentReminder.deleteMany({
            where: { restaurantReservationId: normalized.reservationId }
          });
          return tx.restaurantReservation.update({
            where: { id: normalized.reservationId },
            data: {
              preferredAreaId: assignment?.areaId || normalized.areaId || null,
              customerName: normalized.customerName,
              customerPhone: normalized.customerPhone,
              partySize: normalized.partySize,
              startsAt,
              endsAt,
              status,
              notes: normalized.notes || null,
              tables: assignment
                ? {
                    deleteMany: {},
                    create: assignment.tableIds.map((tableId) => ({ tableId }))
                  }
                : undefined
            }
          });
        }

        if (!assignment) throw new ReservationError("Aktivna rezervacija mora imati dodijeljen stol.");
        return tx.restaurantReservation.create({
          data: {
            clientId: access.clientId,
            preferredAreaId: assignment.areaId,
            customerName: normalized.customerName,
            customerPhone: normalized.customerPhone,
            partySize: normalized.partySize,
            startsAt,
            endsAt,
            status,
            notes: normalized.notes || null,
            source: "manual",
            tables: {
              create: assignment.tableIds.map((tableId) => ({ tableId }))
            }
          }
        });
      }, { isolationLevel: "Serializable" });

      revalidatePath("/client");
      await writeAuditLog({
        session: access.session,
        action: normalized.reservationId ? "restaurant_reservation.updated" : "restaurant_reservation.created",
        entityType: "RestaurantReservation",
        entityId: reservation.id,
        entityLabel: normalized.customerName,
        details: {
          clientId: access.clientId,
          date: normalized.date,
          time: normalized.time,
          partySize: normalized.partySize,
          status: normalized.status || "CONFIRMED"
        }
      });
      return { ok: true, reservationId: reservation.id };
    } catch (error: any) {
      if (error?.code === "P2034" && attempt < 3) continue;
      console.warn("Restaurant reservation save failed", {
        clientId: access.clientId,
        reservationId: normalized.reservationId || null,
        message: error?.message
      });
      return { ok: false, error: friendlyError(error) };
    }
  }

  return { ok: false, error: "Rezervaciju trenutno nije moguće spremiti. Pokušajte ponovno." };
}

export async function cancelRestaurantReservationAction(
  reservationId: string
): Promise<RestaurantReservationActionResult> {
  const access = await requireRestaurantClient();
  const reservation = await prisma.restaurantReservation.findFirst({
    where: { id: reservationId, clientId: access.clientId }
  });
  if (!reservation) return { ok: false, error: "Rezervacija više ne postoji." };

  await prisma.$transaction(async (tx) => {
    await tx.restaurantReservation.update({
      where: { id: reservation.id },
      data: { status: "CANCELLED" }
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
  });
  revalidatePath("/client");
  await writeAuditLog({
    session: access.session,
    action: "restaurant_reservation.cancelled",
    entityType: "RestaurantReservation",
    entityId: reservation.id,
    entityLabel: reservation.customerName,
    details: { clientId: access.clientId }
  });
  return { ok: true, reservationId: reservation.id };
}

async function requireRestaurantClient() {
  const session = await getSession();
  if (!session || session.role !== "CLIENT" || !session.clientId) throw new Error("Unauthorized");
  const client = await prisma.client.findFirst({
    where: {
      id: session.clientId,
      isActive: true,
      productType: "RESTAURANT_RECEPTIONIST"
    },
    select: { id: true, timezone: true }
  });
  if (!client) throw new Error("Unauthorized");
  return { clientId: client.id, timezone: client.timezone, session };
}

async function validateRestaurantWindow(
  tx: any,
  {
    clientId,
    date,
    startsAt,
    endsAt,
    timezone
  }: {
    clientId: string;
    date: string;
    startsAt: Date;
    endsAt: Date;
    timezone: string;
  }
) {
  const dayOfWeek = isoDayOfWeek(date);
  const [rules, blockedTime] = await Promise.all([
    tx.availabilityRule.findMany({
      where: { clientId, dayOfWeek, isActive: true }
    }),
    tx.blockedTime.findFirst({
      where: {
        clientId,
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt }
      }
    })
  ]);

  const startParts = dateTimePartsInTimezone(startsAt, timezone);
  const endParts = dateTimePartsInTimezone(endsAt, timezone);
  const startMinutes = Number(startParts.hour) * 60 + Number(startParts.minute);
  let endMinutes = Number(endParts.hour) * 60 + Number(endParts.minute);
  if (`${endParts.year}-${endParts.month}-${endParts.day}` !== date) endMinutes += 24 * 60;
  const insideWorkingHours = rules.some((rule: any) => {
    const ruleStart = clockMinutes(rule.startTime);
    const ruleEnd = clockMinutes(rule.endTime);
    return startMinutes >= ruleStart && endMinutes <= ruleEnd;
  });

  if (!insideWorkingHours) {
    throw new ReservationError("Odabrano vrijeme je izvan radnog vremena ili rezervacija završava nakon zatvaranja.");
  }
  if (blockedTime) {
    throw new ReservationError(`Odabrano vrijeme je blokirano${blockedTime.reason ? `: ${blockedTime.reason}` : "."}`);
  }
}

async function resolveTableAssignment(
  tx: any,
  {
    clientId,
    reservationId,
    startsAt,
    endsAt,
    partySize,
    requestedTableId,
    requestedAreaId,
    bufferMinutes,
    allowCombinations
  }: {
    clientId: string;
    reservationId?: string;
    startsAt: Date;
    endsAt: Date;
    partySize: number;
    requestedTableId: string;
    requestedAreaId?: string;
    bufferMinutes: number;
    allowCombinations: boolean;
  }
) {
  const [areas, combinations, reservations] = await Promise.all([
    tx.diningArea.findMany({
      where: {
        clientId,
        isActive: true,
        ...(requestedAreaId ? { id: requestedAreaId } : {})
      },
      include: {
        tables: {
          where: { isActive: true, isReservable: true },
          orderBy: [{ capacityMax: "asc" }, { name: "asc" }]
        }
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }]
    }),
    allowCombinations
      ? tx.restaurantTableCombination.findMany({
          where: { clientId, isActive: true },
          include: { members: { include: { table: true } } }
        })
      : Promise.resolve([]),
    tx.restaurantReservation.findMany({
      where: {
        clientId,
        id: reservationId ? { not: reservationId } : undefined,
        status: { in: ACTIVE_STATUSES },
        startsAt: { lt: new Date(endsAt.getTime() + bufferMinutes * 60 * 1000) },
        endsAt: { gt: new Date(startsAt.getTime() - bufferMinutes * 60 * 1000) }
      },
      include: { tables: true }
    })
  ]);

  const occupiedIds = new Set(
    reservations.flatMap((reservation: any) => reservation.tables.map((assignment: any) => assignment.tableId))
  );
  const allTables = areas.flatMap((area: any) => area.tables.map((table: any) => ({ table, area })));

  if (requestedTableId && requestedTableId !== "AUTO") {
    const selected = allTables.find(({ table }: any) => table.id === requestedTableId);
    if (!selected) throw new ReservationError("Odabrani stol nije aktivan ili ne pripada ovom restoranu.");
    if (selected.table.capacityMax < partySize) {
      throw new ReservationError(`Stol ${selected.table.name} prima najviše ${selected.table.capacityMax} gostiju.`);
    }
    if (selected.table.capacityMin > partySize) {
      throw new ReservationError(`Stol ${selected.table.name} namijenjen je za najmanje ${selected.table.capacityMin} gostiju.`);
    }
    if (occupiedIds.has(selected.table.id)) {
      throw new ReservationError(`Stol ${selected.table.name} već je zauzet u odabranom terminu.`);
    }
    return { tableIds: [selected.table.id], areaId: selected.area.id };
  }

  const single = allTables
    .filter(({ table }: any) =>
      table.capacityMin <= partySize &&
      table.capacityMax >= partySize &&
      !occupiedIds.has(table.id)
    )
    .sort((left: any, right: any) =>
      left.table.capacityMax - partySize - (right.table.capacityMax - partySize) ||
      left.table.capacityMax - right.table.capacityMax
    )[0];
  if (single) return { tableIds: [single.table.id], areaId: single.area.id };

  const allowedAreaIds = new Set(areas.map((area: any) => area.id));
  const combination = combinations
    .filter((item: any) =>
      item.capacityMin <= partySize &&
      item.capacityMax >= partySize &&
      item.members.length > 1 &&
      item.members.every(({ table }: any) =>
        table.isActive &&
        table.isReservable &&
        allowedAreaIds.has(table.diningAreaId) &&
        !occupiedIds.has(table.id)
      )
    )
    .sort((left: any, right: any) =>
      left.capacityMax - partySize - (right.capacityMax - partySize) ||
      left.members.length - right.members.length
    )[0];
  if (combination) {
    return {
      tableIds: combination.members.map(({ table }: any) => table.id),
      areaId: combination.members[0]?.table.diningAreaId || null
    };
  }

  throw new ReservationError("Nema slobodnog stola dovoljnog kapaciteta u odabranom terminu.");
}

function normalizeInput(input: RestaurantReservationInput) {
  const customerName = String(input.customerName || "").trim();
  const customerPhone = String(input.customerPhone || "").trim();
  const date = String(input.date || "").trim();
  const time = String(input.time || "").trim();
  const partySize = Math.round(Number(input.partySize));
  const status = input.status || "CONFIRMED";

  if (!customerName) throw new Error("Ime gosta je obavezno.");
  if (customerPhone.replace(/\D/g, "").length < 6) throw new Error("Unesite valjan broj telefona.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Odaberite datum.");
  if (!/^\d{2}:\d{2}$/.test(time)) throw new Error("Odaberite vrijeme.");
  if (!Number.isFinite(partySize) || partySize < 1 || partySize > 100) {
    throw new Error("Broj gostiju mora biti između 1 i 100.");
  }
  if (!ALLOWED_STATUSES.includes(status)) throw new Error("Status rezervacije nije valjan.");

  return {
    reservationId: input.reservationId || undefined,
    date,
    time,
    customerName,
    customerPhone,
    partySize,
    tableId: String(input.tableId || "AUTO"),
    areaId: input.areaId || undefined,
    notes: String(input.notes || "").trim(),
    status
  };
}

function isoDayOfWeek(date: string) {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

function clockMinutes(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + (minutes || 0);
}

function friendlyError(error: any) {
  if (error instanceof ReservationError) return error.message;
  if (typeof error?.message === "string" && !/prisma|invocation|transaction/i.test(error.message)) {
    return error.message;
  }
  return "Rezervaciju trenutno nije moguće spremiti. Pokušajte ponovno.";
}

class ReservationError extends Error {}
