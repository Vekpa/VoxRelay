"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ContractStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { requireAdminPermission } from "@/lib/permissions";

export async function createContractAction(formData: FormData) {
  const session = await requireAdmin();
  const clientId = requiredString(formData, "clientId");
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    include: { plan: true }
  });
  if (!client) throw new Error("Klijent nije pronađen.");

  const latestVersion = await prisma.contract.aggregate({
    where: { clientId },
    _max: { version: true }
  });

  const contract = await prisma.contract.create({
    data: {
      clientId,
      version: (latestVersion._max.version || 0) + 1,
      contractNumber: generateContractNumber(),
      clientLegalName: requiredString(formData, "clientLegalName"),
      clientOib: optionalString(formData, "clientOib"),
      clientAddress: optionalString(formData, "clientAddress"),
      clientRepresentative: optionalString(formData, "clientRepresentative"),
      clientEmail: optionalString(formData, "clientEmail"),
      clientPhone: optionalString(formData, "clientPhone"),
      serviceName: requiredString(formData, "serviceName"),
      planName: optionalString(formData, "planName"),
      monthlyPriceCents: euroToCents(requiredString(formData, "monthlyPrice")),
      setupFeeCents: euroToCents(requiredString(formData, "setupFee")),
      includedMinutes: optionalInteger(formData, "includedMinutes"),
      overagePriceCentsPerMinute: optionalEuroToCents(formData, "overagePrice"),
      minimumTermMonths: positiveInteger(formData, "minimumTermMonths", 3),
      startsOn: optionalDate(formData, "startsOn"),
      notes: optionalString(formData, "notes"),
      createdByUserId: session.userId,
      createdByName: session.username
    }
  });

  await writeAuditLog({
    session,
    action: "contract.created",
    entityType: "Contract",
    entityId: contract.id,
    entityLabel: contract.contractNumber,
    details: {
      clientId: client.id,
      client: client.businessName,
      plan: contract.planName,
      monthlyPriceCents: contract.monthlyPriceCents,
      minimumTermMonths: contract.minimumTermMonths
    }
  });

  redirect(`/contracts/${contract.id}`);
}

export async function updateContractStatusAction(contractId: string, formData: FormData) {
  const session = await requireAdmin();
  const status = String(formData.get("status") || "") as ContractStatus;
  if (!Object.values(ContractStatus).includes(status)) throw new Error("Neispravan status ugovora.");

  const now = new Date();
  const contract = await prisma.contract.update({
    where: { id: contractId },
    data: {
      status,
      sentAt: status === "SENT" ? now : undefined,
      signedAt: status === "SIGNED" || status === "ACTIVE" ? now : undefined
    }
  });

  await writeAuditLog({
    session,
    action: "contract.status_updated",
    entityType: "Contract",
    entityId: contract.id,
    entityLabel: contract.contractNumber,
    details: { status }
  });

  revalidatePath("/contracts");
  revalidatePath(`/contracts/${contractId}`);
}

export async function deleteContractAction(contractId: string) {
  const session = await requireAdmin();
  const contract = await prisma.contract.findUnique({
    where: { id: contractId },
    select: {
      id: true,
      contractNumber: true,
      clientLegalName: true,
      status: true
    }
  });
  if (!contract) redirect("/contracts");

  await writeAuditLog({
    session,
    action: "contract.deleted",
    entityType: "Contract",
    entityId: contract.id,
    entityLabel: contract.contractNumber,
    details: {
      clientLegalName: contract.clientLegalName,
      status: contract.status
    }
  });

  await prisma.contract.delete({ where: { id: contract.id } });
  revalidatePath("/contracts");
  redirect("/contracts");
}

async function requireAdmin() {
  return requireAdminPermission("CONTRACTS");
}

function generateContractNumber() {
  const now = new Date();
  const date = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("");
  const time = [
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
    String(now.getSeconds()).padStart(2, "0")
  ].join("");
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `UG-${date}-${time}-${suffix}`;
}

function requiredString(formData: FormData, key: string) {
  const value = String(formData.get(key) || "").trim();
  if (!value) throw new Error(`Polje ${key} je obavezno.`);
  return value;
}

function optionalString(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim() || null;
}

function euroToCents(value: string) {
  const parsed = Number(value.replace(",", "."));
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error("Neispravan iznos.");
  return Math.round(parsed * 100);
}

function optionalEuroToCents(formData: FormData, key: string) {
  const value = String(formData.get(key) || "").trim();
  return value ? euroToCents(value) : null;
}

function optionalInteger(formData: FormData, key: string) {
  const value = String(formData.get(key) || "").trim();
  if (!value) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) throw new Error("Neispravan broj.");
  return parsed;
}

function positiveInteger(formData: FormData, key: string, fallback: number) {
  const parsed = Number(formData.get(key));
  if (!Number.isInteger(parsed) || parsed < 1) return fallback;
  return parsed;
}

function optionalDate(formData: FormData, key: string) {
  const value = String(formData.get(key) || "").trim();
  if (!value) return null;
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) throw new Error("Neispravan datum.");
  return date;
}
