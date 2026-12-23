"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { hasAdminPermission } from "@/lib/permissions";

type FloorTableInput = {
  id: string;
  name: string;
  capacityMin: number;
  capacityMax: number;
  shape: "RECTANGLE" | "ROUND";
  positionX: number;
  positionY: number;
  width: number;
  height: number;
  rotation: number;
  isReservable: boolean;
};

type FloorPlanInput = {
  canvasWidth: number;
  canvasHeight: number;
  tables: FloorTableInput[];
  deletedTableIds: string[];
};

type TableCombinationInput = {
  name: string;
  tableIds: string[];
  capacityMin: number;
  capacityMax: number;
};

export async function createDiningAreaAction(clientId: string, name: string) {
  await requireRestaurantAccess(clientId);
  const cleanName = requiredName(name, "Naziv prostorije");

  const existing = await prisma.diningArea.findFirst({
    where: { clientId, name: { equals: cleanName, mode: "insensitive" } }
  });
  if (existing) {
    if (!existing.isActive) {
      const restored = await prisma.diningArea.update({
        where: { id: existing.id },
        data: { isActive: true }
      });
      revalidateFloorPlan(clientId);
      return serializeArea({ ...restored, tables: [] });
    }
    throw new Error("Prostorija s tim nazivom već postoji.");
  }

  const area = await prisma.diningArea.create({
    data: {
      clientId,
      name: cleanName,
      sortOrder: (await prisma.diningArea.count({ where: { clientId } })) * 10 + 10
    },
    include: { tables: { where: { isActive: true } } }
  });

  revalidateFloorPlan(clientId);
  return serializeArea(area);
}

export async function renameDiningAreaAction(clientId: string, areaId: string, name: string) {
  await requireRestaurantAccess(clientId);
  const cleanName = requiredName(name, "Naziv prostorije");

  const duplicate = await prisma.diningArea.findFirst({
    where: {
      clientId,
      id: { not: areaId },
      name: { equals: cleanName, mode: "insensitive" },
      isActive: true
    }
  });
  if (duplicate) throw new Error("Prostorija s tim nazivom već postoji.");

  const result = await prisma.diningArea.updateMany({
    where: { id: areaId, clientId, isActive: true },
    data: { name: cleanName }
  });
  if (!result.count) throw new Error("Prostorija nije pronađena.");

  revalidateFloorPlan(clientId);
  return { ok: true, name: cleanName };
}

export async function archiveDiningAreaAction(clientId: string, areaId: string) {
  await requireRestaurantAccess(clientId);

  const activeAreaCount = await prisma.diningArea.count({
    where: { clientId, isActive: true }
  });
  if (activeAreaCount <= 1) throw new Error("Restoran mora imati barem jednu aktivnu prostoriju.");

  const areaTables = await prisma.restaurantTable.findMany({
    where: { clientId, diningAreaId: areaId },
    select: { id: true }
  });
  const tableIds = areaTables.map((table) => table.id);
  await prisma.$transaction(async (tx) => {
    if (tableIds.length) {
      await tx.restaurantTableCombination.updateMany({
        where: {
          clientId,
          members: { some: { tableId: { in: tableIds } } }
        },
        data: { isActive: false }
      });
    }
    await tx.restaurantTable.updateMany({
      where: { clientId, diningAreaId: areaId },
      data: { isActive: false, isReservable: false }
    });
    await tx.diningArea.updateMany({
      where: { id: areaId, clientId },
      data: { isActive: false }
    });
  });

  revalidateFloorPlan(clientId);
  return { ok: true };
}

export async function saveFloorPlanAction(clientId: string, areaId: string, input: FloorPlanInput) {
  await requireRestaurantAccess(clientId);
  const canvasWidth = boundedInteger(input.canvasWidth, 600, 2000, 1000);
  const canvasHeight = boundedInteger(input.canvasHeight, 400, 1400, 700);

  const area = await prisma.diningArea.findFirst({
    where: { id: areaId, clientId, isActive: true }
  });
  if (!area) throw new Error("Prostorija nije pronađena.");

  const tables = input.tables.map((table) => normalizeTable(table, canvasWidth, canvasHeight));
  const names = tables.map((table) => table.name.toLocaleLowerCase("hr"));
  if (new Set(names).size !== names.length) throw new Error("Svaki stol mora imati jedinstvenu oznaku.");

  const persistedIds = tables.filter((table) => !table.id.startsWith("new-")).map((table) => table.id);
  const ownedTables = await prisma.restaurantTable.findMany({
    where: { id: { in: persistedIds }, clientId, diningAreaId: areaId },
    select: { id: true }
  });
  if (ownedTables.length !== persistedIds.length) throw new Error("Jedan ili više stolova nije valjano.");

  await prisma.$transaction(async (tx) => {
    await tx.diningArea.update({
      where: { id: areaId },
      data: { canvasWidth, canvasHeight }
    });

    if (input.deletedTableIds.length) {
      await tx.restaurantTableCombination.updateMany({
        where: {
          clientId,
          members: { some: { tableId: { in: input.deletedTableIds } } }
        },
        data: { isActive: false }
      });
      await tx.restaurantTable.updateMany({
        where: {
          id: { in: input.deletedTableIds },
          clientId,
          diningAreaId: areaId
        },
        data: { isActive: false, isReservable: false }
      });
    }

    for (const table of tables) {
      const data = {
        name: table.name,
        capacityMin: table.capacityMin,
        capacityMax: table.capacityMax,
        shape: table.shape,
        positionX: table.positionX,
        positionY: table.positionY,
        width: table.width,
        height: table.height,
        rotation: table.rotation,
        isActive: true,
        isReservable: table.isReservable
      };

      if (table.id.startsWith("new-")) {
        const previouslyArchived = await tx.restaurantTable.findUnique({
          where: {
            diningAreaId_name: {
              diningAreaId: areaId,
              name: table.name
            }
          }
        });

        if (previouslyArchived) {
          if (previouslyArchived.isActive) {
            throw new Error(`Stol s oznakom "${table.name}" već postoji u ovoj prostoriji.`);
          }
          await tx.restaurantTable.update({
            where: { id: previouslyArchived.id },
            data
          });
        } else {
          await tx.restaurantTable.create({
            data: { ...data, clientId, diningAreaId: areaId }
          });
        }
      } else {
        try {
          await tx.restaurantTable.update({
            where: { id: table.id },
            data
          });
        } catch (error: any) {
          if (error?.code === "P2002") {
            throw new Error(`Oznaka stola "${table.name}" već je korištena u ovoj prostoriji. Odaberite drugu oznaku.`);
          }
          throw error;
        }
      }
    }

  });

  const savedArea = await prisma.diningArea.findUniqueOrThrow({
    where: { id: areaId },
    include: {
      tables: {
        where: { isActive: true },
        orderBy: [{ name: "asc" }]
      }
    }
  });

  revalidateFloorPlan(clientId);
  return serializeArea(savedArea);
}

export async function createTableCombinationAction(clientId: string, input: TableCombinationInput) {
  await requireRestaurantAccess(clientId);
  const tableIds = [...new Set((input.tableIds || []).map(String).filter(Boolean))];
  if (tableIds.length < 2) throw new Error("Odaberite najmanje dva stola koja se mogu spojiti.");

  const tables = await prisma.restaurantTable.findMany({
    where: {
      id: { in: tableIds },
      clientId,
      isActive: true,
      isReservable: true
    },
    include: { diningArea: true },
    orderBy: { name: "asc" }
  });
  if (tables.length !== tableIds.length) throw new Error("Jedan ili više stolova nije aktivan.");
  if (new Set(tables.map((table) => table.diningAreaId)).size !== 1) {
    throw new Error("Spojiti se mogu samo stolovi iz iste prostorije.");
  }

  const sortedIds = tables.map((table) => table.id).sort();
  const existing = await prisma.restaurantTableCombination.findMany({
    where: { clientId, isActive: true },
    include: { members: true }
  });
  const duplicate = existing.some((combination) => {
    const memberIds = combination.members.map((member) => member.tableId).sort();
    return memberIds.length === sortedIds.length && memberIds.every((id, index) => id === sortedIds[index]);
  });
  if (duplicate) throw new Error("Ova kombinacija stolova već postoji.");

  const totalCapacity = tables.reduce((sum, table) => sum + table.capacityMax, 0);
  const capacityMax = boundedInteger(input.capacityMax, 2, totalCapacity, totalCapacity);
  const capacityMin = boundedInteger(input.capacityMin, 2, capacityMax, Math.max(2, capacityMax - 2));
  const name = requiredName(input.name || tables.map((table) => table.name).join(" + "), "Naziv kombinacije").slice(0, 80);

  const combination = await prisma.restaurantTableCombination.create({
    data: {
      clientId,
      name,
      capacityMin,
      capacityMax,
      members: {
        create: tables.map((table) => ({ tableId: table.id }))
      }
    },
    include: {
      members: {
        include: { table: true }
      }
    }
  });
  revalidateFloorPlan(clientId);
  return serializeCombination(combination);
}

export async function deleteTableCombinationAction(clientId: string, combinationId: string) {
  await requireRestaurantAccess(clientId);
  const result = await prisma.restaurantTableCombination.updateMany({
    where: { id: combinationId, clientId },
    data: { isActive: false }
  });
  if (!result.count) throw new Error("Kombinacija nije pronađena.");
  revalidateFloorPlan(clientId);
  return { ok: true };
}

async function requireRestaurantAccess(clientId: string) {
  const session = await getSession();
  if (!session) throw new Error("Unauthorized");
  const allowed =
    hasAdminPermission(session, "CLIENTS") ||
    (session.role === "CLIENT" && session.clientId === clientId);
  if (!allowed) throw new Error("Unauthorized");

  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { productType: true, isActive: true }
  });
  if (!client?.isActive || client.productType !== "RESTAURANT_RECEPTIONIST") {
    throw new Error("Klijent nema aktiviran restoranski proizvod.");
  }
}

function normalizeTable(table: FloorTableInput, canvasWidth: number, canvasHeight: number) {
  const width = boundedNumber(table.width, 60, 400, 120);
  const height = boundedNumber(table.height, 60, 300, 80);
  const capacityMax = boundedInteger(table.capacityMax, 1, 50, 2);
  const capacityMin = boundedInteger(table.capacityMin, 1, capacityMax, 1);
  return {
    id: String(table.id || `new-${crypto.randomUUID()}`),
    name: requiredName(table.name, "Oznaka stola").slice(0, 20),
    capacityMin,
    capacityMax,
    shape: table.shape === "ROUND" ? "ROUND" as const : "RECTANGLE" as const,
    positionX: boundedNumber(table.positionX, 0, Math.max(0, canvasWidth - width), 20),
    positionY: boundedNumber(table.positionY, 0, Math.max(0, canvasHeight - height), 20),
    width,
    height,
    rotation: boundedNumber(table.rotation, -180, 180, 0),
    isReservable: Boolean(table.isReservable)
  };
}

function serializeArea(area: any) {
  return {
    id: area.id,
    name: area.name,
    canvasWidth: area.canvasWidth,
    canvasHeight: area.canvasHeight,
    tables: (area.tables || []).map((table: any) => ({
      id: table.id,
      name: table.name,
      capacityMin: table.capacityMin,
      capacityMax: table.capacityMax,
      shape: table.shape,
      positionX: table.positionX,
      positionY: table.positionY,
      width: table.width,
      height: table.height,
      rotation: table.rotation,
      isReservable: table.isReservable
    }))
  };
}

function serializeCombination(combination: any) {
  return {
    id: combination.id,
    name: combination.name,
    capacityMin: combination.capacityMin,
    capacityMax: combination.capacityMax,
    areaId: combination.members[0]?.table?.diningAreaId || "",
    areaName: combination.members[0]?.table?.diningArea?.name || "",
    tables: combination.members.map((member: any) => ({
      id: member.table.id,
      name: member.table.name
    }))
  };
}

function requiredName(value: string, label: string) {
  const clean = String(value || "").trim();
  if (!clean) throw new Error(`${label} je obavezan.`);
  return clean;
}

function boundedInteger(value: number, min: number, max: number, fallback: number) {
  const parsed = Math.round(Number(value));
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function boundedNumber(value: number, min: number, max: number, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function revalidateFloorPlan(clientId: string) {
  revalidatePath("/client");
  revalidatePath("/client/floor-plan");
  revalidatePath(`/clients/${clientId}`);
  revalidatePath(`/clients/${clientId}/floor-plan`);
}
