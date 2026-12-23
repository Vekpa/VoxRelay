"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { generatePassword, generateUsername, hashPassword } from "@/lib/password";
import { DEFAULT_TIMEZONE, normalizeTimezone, parseZonedDateTime } from "@/lib/timezones";
import { requireAdminPermission } from "@/lib/permissions";
import { findClientPreset } from "@/lib/client-presets";

const DEFAULT_SMS_REMINDER_TEMPLATE = [
  "Podsjetnik za termin",
  "{businessName}",
  "Sutra u {time}",
  "{serviceLine}",
  "{customerLine}",
  "Ako ne mozete doci, molimo javite se na vrijeme.",
  "Vidimo se!"
].join("\n");

export async function createClientAction(formData: FormData) {
  const session = await requirePlatformAdmin();
  const preset = findClientPreset(formData.get("presetId"));
  const businessName = requiredString(formData, "businessName");
  const phoneNumber = normalizePhoneNumber(requiredString(formData, "phoneNumber"));
  const productType = requiredClientProductType(formData);
  const voice = stringValue(formData, "voice") || preset?.voice || "cedar";
  const greetingMessage = stringValue(formData, "greetingMessage") || preset?.greetingMessage || `Dobar dan, ${businessName}, izvolite.`;
  const businessDescription = stringValue(formData, "businessDescription") || preset?.businessDescription || "";
  const systemPrompt = stringValue(formData, "systemPrompt") || preset?.systemPrompt || defaultPrompt(businessName, productType);
  const timezone = normalizeTimezone(formData.get("timezone"));
  const smsRemindersEnabled = formData.get("smsRemindersEnabled") === "on";
  const smsReminderSender = stringValue(formData, "smsReminderSender") || defaultSmsSender(businessName);
  const smsReminderMessageTemplate = stringValue(formData, "smsReminderMessageTemplate") || DEFAULT_SMS_REMINDER_TEMPLATE;
  const plan = await validPlan(formData, productType);

  const existingClient = await prisma.client.findUnique({
    where: { phoneNumber }
  });
  if (existingClient) {
    redirect(`/clients/new?error=phone_exists&phone=${encodeURIComponent(phoneNumber)}`);
  }

  const client = await prisma.client.create({
    data: {
      businessName,
      productType,
      planId: plan?.id || null,
      phoneNumber,
      infobipWebsocketEndpointConfigId: stringValue(formData, "infobipWebsocketEndpointConfigId") || null,
      voice,
      greetingMessage,
      businessDescription,
      systemPrompt,
      timezone,
      status: "SETUP",
      isActive: true,
      smsRemindersEnabled: planAllowsSms(plan) && smsRemindersEnabled,
      smsReminderSender,
      smsReminderMessageTemplate,
      restaurantSettings: productType === "RESTAURANT_RECEPTIONIST" ? { create: {} } : undefined,
      diningAreas: productType === "RESTAURANT_RECEPTIONIST"
        ? { create: { name: "Glavna sala", sortOrder: 10 } }
        : undefined
    }
  });

  if (preset && preset.productType === productType) {
    await seedClientPreset(client.id, preset);
  }

  const username = await uniqueUsername(generateUsername(businessName));
  const password = generatePassword();
  await prisma.user.create({
    data: {
      username,
      passwordHash: hashPassword(password),
      role: "CLIENT",
      clientId: client.id,
      mustChangePassword: true
    }
  });

  await writeAuditLog({
    session,
    action: "client.created",
    entityType: "Client",
    entityId: client.id,
    entityLabel: client.businessName,
    details: { phoneNumber: client.phoneNumber, productType: client.productType }
  });

  revalidatePath("/clients");
  redirect(`/clients/${client.id}?newUsername=${encodeURIComponent(username)}&newPassword=${encodeURIComponent(password)}`);
}

async function seedClientPreset(clientId: string, preset: NonNullable<ReturnType<typeof findClientPreset>>) {
  if (preset.productType !== "WHATSAPP_SUPPORT" && preset.categories.length) {
    await prisma.service.createMany({
      data: preset.categories.map((category) => ({
        clientId,
        name: category.name,
        description: category.description,
        durationMinutes: category.durationMinutes,
        isActive: true
      })),
      skipDuplicates: true
    });
  }

  if (preset.productType !== "WHATSAPP_SUPPORT" && preset.availabilityRules.length) {
    await prisma.availabilityRule.createMany({
      data: preset.availabilityRules.map((rule) => ({
        clientId,
        dayOfWeek: rule.dayOfWeek,
        startTime: rule.startTime,
        endTime: rule.endTime,
        isActive: true
      })),
      skipDuplicates: true
    });
  }

  if (preset.knowledgeItems?.length) {
    await prisma.guestKnowledgeItem.createMany({
      data: preset.knowledgeItems.map((item) => ({
        clientId,
        title: item.title,
        category: item.category,
        content: item.content,
        exampleQuestion: item.exampleQuestion || null,
        exampleAnswer: item.exampleAnswer || null,
        isActive: true
      }))
    });
  }
}

export async function updateClientAction(clientId: string, formData: FormData) {
  const session = await requirePlatformAdmin();
  const businessName = requiredString(formData, "businessName");
  const productType = requiredClientProductType(formData);
  const existingClient = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      planId: true,
      plan: true
    }
  });
  const plan = await validPlan(formData, productType, existingClient?.plan || null);
  const planIdForUpdate = formData.has("planId") ? plan?.id || null : existingClient?.planId || null;
  const client = await prisma.client.update({
    where: { id: clientId },
    data: {
      businessName,
      productType,
      planId: planIdForUpdate,
      phoneNumber: normalizePhoneNumber(requiredString(formData, "phoneNumber")),
      infobipWebsocketEndpointConfigId: stringValue(formData, "infobipWebsocketEndpointConfigId") || null,
      voice: stringValue(formData, "voice") || "cedar",
      greetingMessage: stringValue(formData, "greetingMessage"),
      businessDescription: stringValue(formData, "businessDescription"),
      systemPrompt: requiredString(formData, "systemPrompt"),
      timezone: normalizeTimezone(formData.get("timezone")),
      status: requiredClientStatus(formData),
      isActive: formData.get("isActive") === "on",
      smsRemindersEnabled: planAllowsSms(plan) && formData.get("smsRemindersEnabled") === "on",
      smsReminderSender: stringValue(formData, "smsReminderSender") || defaultSmsSender(businessName),
      smsReminderMessageTemplate: stringValue(formData, "smsReminderMessageTemplate") || DEFAULT_SMS_REMINDER_TEMPLATE
    }
  });

  if (productType === "RESTAURANT_RECEPTIONIST") {
    await prisma.restaurantSettings.upsert({
      where: { clientId },
      create: { clientId },
      update: {}
    });

    const diningAreaCount = await prisma.diningArea.count({ where: { clientId } });
    if (diningAreaCount === 0) {
      await prisma.diningArea.create({
        data: { clientId, name: "Glavna sala", sortOrder: 10 }
      });
    }
  }

  await writeAuditLog({
    session,
    action: "client.updated",
    entityType: "Client",
    entityId: client.id,
    entityLabel: client.businessName,
    details: {
      status: client.status,
      productType: client.productType,
      isActive: client.isActive,
      smsRemindersEnabled: client.smsRemindersEnabled
    }
  });

  revalidatePath("/clients");
  revalidatePath(`/clients/${clientId}`);
  redirect(`/clients/${clientId}?saved=client`);
}

export async function updateClientStatusAction(clientId: string, formData: FormData) {
  const session = await requirePlatformAdmin();
  const status = requiredClientStatus(formData);

  const client = await prisma.client.update({
    where: { id: clientId },
    data: { status }
  });

  await writeAuditLog({
    session,
    action: "client.status_updated",
    entityType: "Client",
    entityId: client.id,
    entityLabel: client.businessName,
    details: { status: client.status }
  });

  revalidatePath("/clients");
  revalidatePath(`/clients/${clientId}`);
}

export async function deleteClientAction(clientId: string) {
  const session = await requirePlatformAdmin();
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  await prisma.client.delete({
    where: { id: clientId }
  });

  await writeAuditLog({
    session,
    action: "client.deleted",
    entityType: "Client",
    entityId: clientId,
    entityLabel: client?.businessName || null
  });

  revalidatePath("/clients");
  redirect("/clients");
}

export async function updateClientUserAction(clientId: string, formData: FormData) {
  const session = await requirePlatformAdmin();
  const username = normalizeUsername(requiredString(formData, "username"));
  const newPassword = stringValue(formData, "newPassword");

  const existing = await prisma.user.findFirst({
    where: {
      clientId,
      role: "CLIENT"
    },
    orderBy: { createdAt: "asc" }
  });

  if (existing) {
    const data: {
      username: string;
      passwordHash?: string;
      mustChangePassword?: boolean;
      portalPassword?: null;
    } = {
      username,
      portalPassword: null
    };

    if (newPassword) {
      data.passwordHash = hashPassword(newPassword);
      data.mustChangePassword = true;
    }

    await prisma.user.update({
      where: { id: existing.id },
      data
    });
  } else {
    const generatedPassword = newPassword || generatePassword();
    await prisma.user.create({
      data: {
        username,
        passwordHash: hashPassword(generatedPassword),
        role: "CLIENT",
        clientId,
        mustChangePassword: true
      }
    });

    await writeAuditLog({
      session,
      action: "client_user.updated",
      entityType: "Client",
      entityId: clientId,
      details: { username }
    });

    revalidatePath(`/clients/${clientId}`);
    redirect(`/clients/${clientId}?newUsername=${encodeURIComponent(username)}&newPassword=${encodeURIComponent(generatedPassword)}`);
  }

  await writeAuditLog({
    session,
    action: "client_user.updated",
    entityType: "Client",
    entityId: clientId,
    details: { username }
  });

  revalidatePath(`/clients/${clientId}`);
  if (newPassword) {
    redirect(`/clients/${clientId}?newUsername=${encodeURIComponent(username)}&newPassword=${encodeURIComponent(newPassword)}`);
  }
  redirect(`/clients/${clientId}?saved=access`);
}

export async function createServiceAction(clientId: string, formData: FormData) {
  const session = await requirePlatformAdmin();
  const service = await prisma.service.create({
    data: {
      clientId,
      name: requiredString(formData, "name"),
      description: stringValue(formData, "description"),
      durationMinutes: numberValue(formData, "durationMinutes", 30),
      priceCents: centsValue(formData, "price"),
      isActive: true
    }
  });

  await writeAuditLog({
    session,
    action: "service.created",
    entityType: "Service",
    entityId: service.id,
    entityLabel: service.name,
    details: { clientId }
  });

  revalidatePath(`/clients/${clientId}`);
}

export async function updateServiceAction(serviceId: string, clientId: string, formData: FormData) {
  const session = await requirePlatformAdmin();
  const service = await prisma.service.update({
    where: { id: serviceId },
    data: {
      name: requiredString(formData, "name"),
      description: stringValue(formData, "description"),
      durationMinutes: numberValue(formData, "durationMinutes", 30),
      priceCents: centsValue(formData, "price"),
      isActive: formData.get("isActive") === "on"
    }
  });

  await writeAuditLog({
    session,
    action: "service.updated",
    entityType: "Service",
    entityId: service.id,
    entityLabel: service.name,
    details: { clientId, isActive: service.isActive }
  });

  revalidatePath(`/clients/${clientId}`);
}

export async function deleteServiceAction(serviceId: string, clientId: string) {
  const session = await requirePlatformAdmin();
  const service = await prisma.service.findFirst({ where: { id: serviceId, clientId } });
  await prisma.service.deleteMany({
    where: {
      id: serviceId,
      clientId
    }
  });

  await writeAuditLog({
    session,
    action: "service.deleted",
    entityType: "Service",
    entityId: serviceId,
    entityLabel: service?.name || null,
    details: { clientId }
  });

  revalidatePath(`/clients/${clientId}`);
}

export async function createAvailabilityRuleAction(clientId: string, formData: FormData) {
  const session = await requirePlatformAdmin();
  const rule = await prisma.availabilityRule.create({
    data: {
      clientId,
      dayOfWeek: numberValue(formData, "dayOfWeek", 1),
      startTime: requiredString(formData, "startTime"),
      endTime: requiredString(formData, "endTime"),
      isActive: true
    }
  });

  await writeAuditLog({
    session,
    action: "availability.created",
    entityType: "AvailabilityRule",
    entityId: rule.id,
    details: { clientId, dayOfWeek: rule.dayOfWeek, startTime: rule.startTime, endTime: rule.endTime }
  });

  revalidatePath(`/clients/${clientId}`);
}

export async function updateAvailabilityRuleAction(ruleId: string, clientId: string, formData: FormData) {
  const session = await requirePlatformAdmin();
  const rule = await prisma.availabilityRule.update({
    where: { id: ruleId },
    data: {
      dayOfWeek: numberValue(formData, "dayOfWeek", 1),
      startTime: requiredString(formData, "startTime"),
      endTime: requiredString(formData, "endTime"),
      isActive: formData.get("isActive") === "on"
    }
  });

  await writeAuditLog({
    session,
    action: "availability.updated",
    entityType: "AvailabilityRule",
    entityId: rule.id,
    details: { clientId, dayOfWeek: rule.dayOfWeek, startTime: rule.startTime, endTime: rule.endTime, isActive: rule.isActive }
  });

  revalidatePath(`/clients/${clientId}`);
}

export async function deleteAvailabilityRuleAction(ruleId: string, clientId: string) {
  const session = await requirePlatformAdmin();
  await prisma.availabilityRule.deleteMany({
    where: {
      id: ruleId,
      clientId
    }
  });

  await writeAuditLog({
    session,
    action: "availability.deleted",
    entityType: "AvailabilityRule",
    entityId: ruleId,
    details: { clientId }
  });

  revalidatePath(`/clients/${clientId}`);
}

export async function createBlockedTimeAction(clientId: string, formData: FormData) {
  const session = await requirePlatformAdmin();
  const timezone = await clientTimezone(clientId);
  const blockedTime = await prisma.blockedTime.create({
    data: {
      clientId,
      startsAt: dateTimeValue(formData, "startsAt", timezone),
      endsAt: dateTimeValue(formData, "endsAt", timezone),
      reason: stringValue(formData, "reason")
    }
  });

  await writeAuditLog({
    session,
    action: "blocked_time.created",
    entityType: "BlockedTime",
    entityId: blockedTime.id,
    entityLabel: blockedTime.reason || null,
    details: { clientId, startsAt: blockedTime.startsAt, endsAt: blockedTime.endsAt }
  });

  revalidatePath(`/clients/${clientId}`);
}

export async function updateBlockedTimeAction(blockedTimeId: string, clientId: string, formData: FormData) {
  const session = await requirePlatformAdmin();
  const timezone = await clientTimezone(clientId);
  const blockedTime = await prisma.blockedTime.update({
    where: { id: blockedTimeId },
    data: {
      startsAt: dateTimeValue(formData, "startsAt", timezone),
      endsAt: dateTimeValue(formData, "endsAt", timezone),
      reason: stringValue(formData, "reason")
    }
  });

  await writeAuditLog({
    session,
    action: "blocked_time.updated",
    entityType: "BlockedTime",
    entityId: blockedTime.id,
    entityLabel: blockedTime.reason || null,
    details: { clientId, startsAt: blockedTime.startsAt, endsAt: blockedTime.endsAt }
  });

  revalidatePath(`/clients/${clientId}`);
}

export async function deleteBlockedTimeAction(blockedTimeId: string, clientId: string) {
  const session = await requirePlatformAdmin();
  await prisma.blockedTime.deleteMany({
    where: {
      id: blockedTimeId,
      clientId
    }
  });

  await writeAuditLog({
    session,
    action: "blocked_time.deleted",
    entityType: "BlockedTime",
    entityId: blockedTimeId,
    details: { clientId }
  });

  revalidatePath(`/clients/${clientId}`);
}

function requiredString(formData: FormData, key: string) {
  const value = stringValue(formData, key);
  if (!value) throw new Error(`${key} is required`);
  return value;
}

async function requirePlatformAdmin() {
  return requireAdminPermission("CLIENTS");
}

function requiredClientStatus(formData: FormData) {
  const value = requiredString(formData, "status");
  const allowed = ["SETUP", "READY_FOR_TEST", "PILOT_ACTIVE", "ACTIVE", "PAUSED"];
  if (!allowed.includes(value)) throw new Error("Invalid client status");
  return value as any;
}

function requiredClientProductType(formData: FormData) {
  const value = stringValue(formData, "productType") || "APPOINTMENT_RECEPTIONIST";
  const allowed = ["APPOINTMENT_RECEPTIONIST", "RESTAURANT_RECEPTIONIST", "INTAKE_RECEPTIONIST", "WHATSAPP_SUPPORT"];
  if (!allowed.includes(value)) throw new Error("Invalid client product type");
  return value as ClientProductType;
}

function stringValue(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

function numberValue(formData: FormData, key: string, fallback: number) {
  const value = Number(formData.get(key));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function centsValue(formData: FormData, key: string) {
  const raw = String(formData.get(key) || "").trim().replace(",", ".");
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.round(value * 100) : null;
}

function dateTimeValue(formData: FormData, key: string, timezone = DEFAULT_TIMEZONE) {
  const datePart = stringValue(formData, `${key}Date`);
  const timePart = stringValue(formData, `${key}Time`);
  if (datePart && timePart) return parseZonedDateTime(datePart, timePart, timezone);

  const value = requiredString(formData, key);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`${key} is invalid`);
  return date;
}

async function clientTimezone(clientId: string) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { timezone: true }
  });
  return normalizeTimezone(client?.timezone);
}

function normalizePhoneNumber(value: string) {
  return value.replace(/[^\d]/g, "");
}

function normalizeUsername(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, ".");
}

async function validPlan(
  formData: FormData,
  productType: ClientProductType,
  fallbackPlan: {
    id: string;
    smsRemindersEnabled: boolean;
    productType: ClientProductType;
  } | null = null
) {
  if (!formData.has("planId")) return fallbackPlan;

  const planId = stringValue(formData, "planId");
  if (!planId || planId === "__none") return null;

  const plan = await prisma.plan.findFirst({
    where: { id: planId, productType, isActive: true }
  });
  if (!plan) throw new Error("Odabrani paket ne pripada odabranom proizvodu.");
  return plan;
}

function planAllowsSms(plan: { smsRemindersEnabled: boolean } | null) {
  return Boolean(plan?.smsRemindersEnabled);
}

function defaultSmsSender(businessName: string) {
  const normalized = businessName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/gi, "");

  return (normalized || "VoxRelay").slice(0, 11);
}

async function uniqueUsername(base: string) {
  const normalizedBase = normalizeUsername(base) || "client";
  let candidate = normalizedBase;
  let suffix = 2;

  while (await prisma.user.findUnique({ where: { username: candidate } })) {
    candidate = `${normalizedBase}.${suffix}`;
    suffix += 1;
  }

  return candidate;
}

function defaultPrompt(
  businessName: string,
  productType: ClientProductType
) {
  if (productType === "RESTAURANT_RECEPTIONIST") {
    return [
      `Ti si profesionalni telefonski recepcioner restorana ${businessName}.`,
      "Govori isključivo hrvatski, kratko, prirodno i smireno.",
      "Za rezervaciju prikupi datum, vrijeme, broj osoba i ime gosta.",
      "Uvijek provjeri stvarnu dostupnost stolova prije potvrde rezervacije.",
      "Nemoj izmišljati slobodne termine ni raspoložive stolove."
    ].join("\n");
  }

  if (productType === "INTAKE_RECEPTIONIST") {
    return [
      `Ti si profesionalni telefonski recepcioner tvrtke ${businessName}.`,
      "Tvoj zadatak je zaprimiti usmenu poruku kada je linija zauzeta ili se osoblje ne stigne javiti.",
      "Ne potvrđuješ termine i ne donosiš stručne odluke.",
      "Prikupi ime i prezime, razlog poziva, uslugu ili temu upita i kontakt ako ga osoba želi ostaviti.",
      "Na kraju kratko reci da je poruka zapisana i da će osoblje vidjeti upit.",
      "Govori isključivo hrvatski, kratko, prirodno i smireno."
    ].join("\n");
  }

  if (productType === "WHATSAPP_SUPPORT") {
    return [
      `Ti si profesionalni WhatsApp support asistent tvrtke ${businessName}.`,
      "Odgovaraš kratko, prirodno i korisno, kao osoba iz korisničke podrške.",
      "Ne govori da si AI osim ako korisnik izravno pita.",
      "Koristi samo podatke iz baze znanja, povijesti razgovora i pravila klijenta.",
      "Ako nemaš sigurnu informaciju, potvrdi primitak poruke i ostavi razgovor za ljudsku provjeru.",
      "Ne izmišljaj kodove, cijene, lozinke, dostupnost, rokove ni obećanja.",
      "Kod hitnih, osjetljivih ili nejasnih poruka nemoj slati konačan odgovor bez čovjeka."
    ].join("\n");
  }

  return [
    `Ti si profesionalni telefonski recepcioner tvrtke ${businessName}.`,
    "Govori isključivo hrvatski, kratko, prirodno i smireno.",
    "Ako osoba traži termin, prikupi ime, broj telefona, uslugu i željeni termin.",
    "Uvijek koristi booking alate za provjeru i rezervaciju termina.",
    "Nemoj izmišljati slobodne termine."
  ].join("\n");
}

type ClientProductType = "APPOINTMENT_RECEPTIONIST" | "RESTAURANT_RECEPTIONIST" | "INTAKE_RECEPTIONIST" | "WHATSAPP_SUPPORT";

