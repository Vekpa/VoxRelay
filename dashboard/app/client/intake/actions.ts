"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function markIntakeReviewedAction(callId: string) {
  const session = await requireClientSession();
  await prisma.call.updateMany({
    where: {
      id: callId,
      clientId: session.clientId
    },
    data: {
      reviewedAt: new Date()
    }
  });

  revalidatePath("/client");
  revalidatePath("/client/intake");
  revalidatePath("/client/calls");
}

export async function markIntakeUnreviewedAction(callId: string) {
  const session = await requireClientSession();
  await prisma.call.updateMany({
    where: {
      id: callId,
      clientId: session.clientId
    },
    data: {
      reviewedAt: null
    }
  });

  revalidatePath("/client");
  revalidatePath("/client/intake");
  revalidatePath("/client/calls");
}

async function requireClientSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "CLIENT") redirect("/overview");
  if (!session.clientId) redirect("/login");
  return session as typeof session & { clientId: string };
}
