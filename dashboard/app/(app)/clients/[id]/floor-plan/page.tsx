import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { FloorPlanEditor } from "@/app/restaurant-floor-plan/FloorPlanEditor";
import { requireAdminPermission } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function AdminFloorPlanPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPermission("CLIENTS");

  const { id } = await params;
  const client = await prisma.client.findUnique({
    where: { id },
    select: {
      id: true,
      businessName: true,
      productType: true,
      tableCombinations: {
        where: { isActive: true },
        orderBy: { name: "asc" },
        include: {
          members: {
            include: {
              table: {
                include: { diningArea: true }
              }
            }
          }
        }
      },
      diningAreas: {
        where: { isActive: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: {
          tables: {
            where: { isActive: true },
            orderBy: { name: "asc" }
          }
        }
      }
    }
  });

  if (!client || client.productType !== "RESTAURANT_RECEPTIONIST") notFound();

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">
            {client.businessName}: prostor i stolovi
          </h1>
          <p className="text-sm text-slate-500">
            Administratorski editor rasporeda koji koristi restoranski booking engine.
          </p>
        </div>
        <Link href={`/clients/${client.id}`} className="text-sm font-semibold text-slate-600 hover:text-slate-950">
          Natrag na klijenta
        </Link>
      </div>
      <FloorPlanEditor
        clientId={client.id}
        initialAreas={client.diningAreas.map(serializeArea)}
        initialCombinations={client.tableCombinations.map(serializeCombination)}
      />
    </div>
  );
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

function serializeArea(area: any) {
  return {
    id: area.id,
    name: area.name,
    canvasWidth: area.canvasWidth,
    canvasHeight: area.canvasHeight,
    tables: area.tables.map((table: any) => ({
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
