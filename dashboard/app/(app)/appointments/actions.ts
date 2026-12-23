"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdminPermission } from "@/lib/permissions";

const allowedStatuses = new Set(["PENDING", "CONFIRMED", "CANCELLED", "COMPLETED", "NO_SHOW", "NEEDS_REVIEW"]);
const allowedRestaurantStatuses = new Set([
  "PENDING",
  "CONFIRMED",
  "ARRIVING",
  "SEATED",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
  "NEEDS_REVIEW"
]);

export async function updateAppointmentStatusAction(appointmentId: string, formData: FormData) {
  await requireAdmin();
  const status = String(formData.get("status") || "");
  if (!allowedStatuses.has(status)) throw new Error("Invalid appointment status");

  await prisma.appointment.update({
    where: { id: appointmentId },
    data: { status: status as any }
  });

  revalidatePath("/appointments");
}

export async function updateRestaurantReservationStatusAction(
  reservationId: string,
  formData: FormData
) {
  await requireAdmin();
  const status = String(formData.get("status") || "");
  if (!allowedRestaurantStatuses.has(status)) {
    throw new Error("Invalid restaurant reservation status");
  }

  await prisma.$transaction(async (tx) => {
    await tx.restaurantReservation.update({
      where: { id: reservationId },
      data: { status: status as any }
    });
    if (status === "CANCELLED") {
      await tx.appointmentReminder.updateMany({
        where: {
          restaurantReservationId: reservationId,
          status: { not: "SENT" }
        },
        data: {
          status: "SKIPPED",
          error: "restaurant_reservation_cancelled"
        }
      });
    }
  });

  revalidatePath("/appointments");
}

async function requireAdmin() {
  await requireAdminPermission("APPOINTMENTS");
}
