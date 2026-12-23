"use server";

import { revalidatePath } from "next/cache";
import { getSession, isPlatformAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";

export async function markSmsReadAction(messageId: string) {
  const session = await getSession();
  if (!session || !isPlatformAdmin(session.role)) throw new Error("Unauthorized");

  const message = await prisma.smsMessage.update({
    where: { id: messageId },
    data: { readAt: new Date() },
    include: { lead: true }
  });

  await writeAuditLog({
    session,
    action: "sms.read",
    entityType: "SmsMessage",
    entityId: message.id,
    entityLabel: message.lead?.company || message.lead?.name || message.from || "SMS",
    details: {
      direction: message.direction,
      from: maskPhone(message.from),
      to: maskPhone(message.to)
    }
  });

  revalidatePath("/sms");
}

export async function markSmsUnreadAction(messageId: string) {
  const session = await getSession();
  if (!session || !isPlatformAdmin(session.role)) throw new Error("Unauthorized");

  await prisma.smsMessage.update({
    where: { id: messageId },
    data: { readAt: null }
  });

  revalidatePath("/sms");
}

function maskPhone(value: string | null) {
  const digits = String(value || "").replace(/[^\d]/g, "");
  if (digits.length <= 4) return "***";
  return `${digits.slice(0, 3)}***${digits.slice(-3)}`;
}
