"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { requireAdminPermission } from "@/lib/permissions";

export async function updatePlanAction(planId: string, formData: FormData) {
  const session = await requirePlatformAdmin();
  const plan = await prisma.plan.update({
    where: { id: planId },
    data: {
      name: requiredString(formData, "name"),
      description: stringValue(formData, "description") || null,
      monthlyPriceCents: euroToCents(requiredString(formData, "monthlyPrice")),
      setupFeeCents: euroToCents(requiredString(formData, "setupFee")),
      includedMinutes: positiveInteger(formData, "includedMinutes"),
      overagePriceCentsPerMinute: euroToCents(requiredString(formData, "overagePrice")),
      smsRemindersEnabled: formData.get("smsRemindersEnabled") === "on",
      advancedVoiceEnabled: formData.get("advancedVoiceEnabled") === "on",
      crmEnabled: formData.get("crmEnabled") === "on",
      prioritySupportEnabled: formData.get("prioritySupportEnabled") === "on",
      isActive: formData.get("isActive") === "on",
      sortOrder: integerValue(formData, "sortOrder", 100)
    }
  });

  await writeAuditLog({
    session,
    action: "plan.updated",
    entityType: "Plan",
    entityId: plan.id,
    entityLabel: plan.name,
    details: {
      code: plan.code,
      monthlyPriceCents: plan.monthlyPriceCents,
      includedMinutes: plan.includedMinutes
    }
  });

  revalidatePath("/plans");
  revalidatePath("/overview");
  revalidatePath("/usage");
}

async function requirePlatformAdmin() {
  return requireAdminPermission("PLANS");
}

function requiredString(formData: FormData, key: string) {
  const value = stringValue(formData, key);
  if (!value) throw new Error(`${key} is required`);
  return value;
}

function stringValue(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

function integerValue(formData: FormData, key: string, fallback: number) {
  const value = Number(formData.get(key));
  return Number.isInteger(value) ? value : fallback;
}

function positiveInteger(formData: FormData, key: string) {
  const value = Number(formData.get(key));
  if (!Number.isInteger(value) || value < 0) throw new Error(`${key} is invalid`);
  return value;
}

function euroToCents(value: string) {
  const parsed = Number(value.replace(",", "."));
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error("Invalid price");
  return Math.round(parsed * 100);
}
