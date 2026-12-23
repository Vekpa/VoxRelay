"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";

export async function updateClientSettingsAction(formData: FormData) {
  const session = await getSession();
  if (!session || session.role !== "CLIENT" || !session.clientId) {
    throw new Error("Unauthorized");
  }

  const client = await prisma.client.findUnique({
    where: { id: session.clientId },
    select: { productType: true }
  });
  if (!client) throw new Error("Client not found");

  if (String(formData.get("settingsSection") || "") === "restaurant") {
    if (client.productType !== "RESTAURANT_RECEPTIONIST") throw new Error("Restaurant settings are not available");
    const settings = {
      defaultReservationMinutes: integerValue(formData, "defaultReservationMinutes", 30, 360, 90),
      tableTurnBufferMinutes: integerValue(formData, "tableTurnBufferMinutes", 0, 120, 15),
      lateArrivalGraceMinutes: integerValue(formData, "lateArrivalGraceMinutes", 0, 120, 15),
      maxAutomaticPartySize: integerValue(formData, "maxAutomaticPartySize", 1, 100, 8),
      minAdvanceMinutes: integerValue(formData, "minAdvanceMinutes", 0, 10080, 60),
      maxAdvanceDays: integerValue(formData, "maxAdvanceDays", 1, 365, 90),
      allowTableCombinations: formData.get("allowTableCombinations") === "on"
    };
    await prisma.restaurantSettings.upsert({
      where: { clientId: session.clientId },
      create: { clientId: session.clientId, ...settings },
      update: settings
    });
    await writeAuditLog({
      session,
      action: "restaurant_settings.updated",
      entityType: "RestaurantSettings",
      entityId: session.clientId,
      details: settings
    });
    revalidatePath("/client");
    revalidatePath("/client/settings");
    return;
  }

  await prisma.client.update({
    where: { id: session.clientId },
    data: {
      greetingMessage: stringValue(formData, "greetingMessage"),
      businessDescription: stringValue(formData, "businessDescription")
    }
  });

  revalidatePath("/client/settings");
}

function stringValue(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

function integerValue(formData: FormData, key: string, min: number, max: number, fallback: number) {
  const parsed = Math.round(Number(formData.get(key)));
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}
