"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireAdminPermission } from "@/lib/permissions";

const allowedStatuses = new Set(["NEW", "CONTACTED", "QUALIFIED", "LOST"]);

export async function updateContactMessageAction(messageId: string, formData: FormData) {
  await requireAdminPermission("LEADS");

  const status = String(formData.get("status") || "NEW");
  const note = String(formData.get("note") || "").trim();
  const followUpValue = String(formData.get("followUpAt") || "").trim();

  await prisma.lead.update({
    where: { id: messageId },
    data: {
      status: allowedStatuses.has(status) ? (status as any) : "NEW",
      note: note || null,
      followUpAt: followUpValue ? new Date(`${followUpValue}T12:00:00`) : null,
      contactedAt: status === "CONTACTED" || status === "QUALIFIED" ? new Date() : undefined
    }
  });

  revalidatePath("/messages");
  redirect("/messages?saved=1");
}

export async function deleteContactMessageAction(messageId: string) {
  await requireAdminPermission("LEADS");

  await prisma.lead.delete({
    where: { id: messageId }
  });

  revalidatePath("/messages");
  redirect("/messages?deleted=1");
}
