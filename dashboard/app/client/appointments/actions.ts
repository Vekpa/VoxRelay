"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";

const allowedStatuses = new Set(["PENDING", "CONFIRMED", "CANCELLED", "COMPLETED", "NO_SHOW", "NEEDS_REVIEW"]);

export async function updateClientAppointmentStatusAction(appointmentId: string, formData: FormData) {
  const session = await getSession();
  if (!session || session.role !== "CLIENT" || !session.clientId) {
    throw new Error("Unauthorized");
  }

  const status = String(formData.get("status") || "");
  if (!allowedStatuses.has(status)) throw new Error("Invalid appointment status");

  await prisma.appointment.updateMany({
    where: {
      id: appointmentId,
      clientId: session.clientId
    },
    data: { status: status as any }
  });

  revalidatePath("/client/appointments");
}
