"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function createClientServiceAction(formData: FormData) {
  const clientId = await requireClientId();
  const durationMinutes = numberValue(formData, "durationMinutes");
  const priceCents = centsValue(formData, "price");

  if (!durationMinutes) redirect("/client/services?error=invalid_duration");
  if (priceCents === false) redirect("/client/services?error=invalid_price");

  await prisma.service.create({
    data: {
      clientId,
      name: requiredString(formData, "name"),
      description: stringValue(formData, "description"),
      durationMinutes,
      priceCents,
      isActive: true
    }
  });

  redirect("/client/services?saved=1");
}

export async function updateClientServiceAction(serviceId: string, formData: FormData) {
  const clientId = await requireClientId();
  const durationMinutes = numberValue(formData, "durationMinutes");
  const priceCents = centsValue(formData, "price");

  if (!durationMinutes) redirect("/client/services?error=invalid_duration");
  if (priceCents === false) redirect("/client/services?error=invalid_price");

  await prisma.service.updateMany({
    where: {
      id: serviceId,
      clientId
    },
    data: {
      name: requiredString(formData, "name"),
      description: stringValue(formData, "description"),
      durationMinutes,
      priceCents,
      isActive: formData.get("isActive") === "on"
    }
  });

  redirect("/client/services?saved=1");
}

export async function deleteClientServiceAction(serviceId: string) {
  const clientId = await requireClientId();

  await prisma.service.deleteMany({
    where: {
      id: serviceId,
      clientId
    }
  });

  redirect("/client/services?deleted=1");
}

async function requireClientId() {
  const session = await getSession();
  if (!session || session.role !== "CLIENT" || !session.clientId) {
    throw new Error("Unauthorized");
  }
  return session.clientId;
}

function requiredString(formData: FormData, key: string) {
  const value = stringValue(formData, key);
  if (!value) throw new Error(`${key} is required`);
  return value;
}

function stringValue(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

function numberValue(formData: FormData, key: string) {
  const value = Number(formData.get(key));
  return Number.isInteger(value) && value > 0 && value <= 600 ? value : null;
}

function centsValue(formData: FormData, key: string) {
  const raw = String(formData.get(key) || "").trim().replace(",", ".");
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > 100000) return false;
  return Math.round(value * 100);
}
