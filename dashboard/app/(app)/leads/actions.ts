"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { researchBusinessLeads } from "@/lib/lead-research";
import type { ResearchLead } from "@/lib/lead-research";
import { normalizeSmsPhone, normalizeSmsSender, sendSmsMessage } from "@/lib/sms";
import { requireAdminPermission } from "@/lib/permissions";

export async function runLeadResearchAction(formData: FormData) {
  const session = await requireAdminPermission("LEADS");

  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) {
    redirect("/leads?error=missing-google-places-key");
  }

  const niche = String(formData.get("niche") || "dental").trim();
  const city = String(formData.get("city") || "Zagreb").trim();
  const query = String(formData.get("query") || "").trim();
  const maxLeads = Math.min(Math.max(Number(formData.get("maxLeads") || 10), 1), 30);

  let researchedLeads: ResearchLead[] = [];
  try {
    researchedLeads = await researchBusinessLeads({
      niche,
      city,
      query,
      maxLeads,
      apiKey
    });
  } catch (error) {
    await writeAuditLog({
      session,
      action: "lead.research.failed",
      entityType: "Lead",
      entityLabel: `${city} / ${niche}`,
      details: {
        city,
        niche,
        query: query || null,
        maxLeads,
        error: error instanceof Error ? error.message.slice(0, 1000) : "unknown_error"
      }
    });
    redirect("/leads?error=google-places-failed");
  }

  let created = 0;
  let skippedExisting = 0;

  for (const lead of researchedLeads) {
    const existing = await findExistingLead({
      googlePlaceId: lead.googlePlaceId,
      email: lead.email,
      website: lead.website,
      company: lead.company
    });

    if (existing) {
      skippedExisting += 1;
      continue;
    }

    const data = {
      name: lead.name,
      company: lead.company,
      email: lead.email || null,
      phone: lead.phone || null,
      emailSubject: lead.emailSubject,
      message: lead.message,
      smsMessage: lead.smsMessage,
      source: lead.source,
      note: lead.note || null,
      niche: lead.niche,
      city: lead.city,
      website: lead.website || null,
      address: lead.address || null,
      emailSource: lead.emailSource || null,
      googlePlaceId: lead.googlePlaceId || null,
      leadScore: lead.leadScore,
      scoreReason: lead.scoreReason
    };

    await prisma.lead.create({ data });
    created += 1;
  }

  await writeAuditLog({
    session,
    action: "lead.research.run",
    entityType: "Lead",
    entityLabel: `${city} / ${niche}`,
    details: {
      city,
      niche,
      query: query || null,
      maxLeads,
      found: researchedLeads.length,
      created,
      skippedExisting
    }
  });

  revalidatePath("/leads");
  redirect(`/leads?result=research-complete&created=${created}&skipped=${skippedExisting}`);
}

export async function updateLeadAction(leadId: string, formData: FormData) {
  const session = await requireAdminPermission("LEADS");

  const status = String(formData.get("status") || "NEW");
  const allowed = ["NEW", "CONTACTED", "QUALIFIED", "WON", "LOST"];
  if (!allowed.includes(status)) throw new Error("Invalid lead status");

  const note = String(formData.get("note") || "").trim();
  const doNotContact = formData.get("doNotContact") === "on";
  const followUpRaw = String(formData.get("followUpAt") || "").trim();
  const followUpAt = followUpRaw ? new Date(`${followUpRaw}T09:00:00`) : null;

  const lead = await prisma.lead.update({
    where: { id: leadId },
    data: {
      status: status as any,
      note: note || null,
      doNotContact,
      followUpAt,
      contactedAt: status === "CONTACTED" ? new Date() : undefined
    }
  });

  await writeAuditLog({
    session,
    action: "lead.updated",
    entityType: "Lead",
    entityId: lead.id,
    entityLabel: lead.company || lead.name,
    details: { status, hasNote: Boolean(note), doNotContact }
  });

  revalidatePath("/leads");
}

export async function sendLeadSmsAction(leadId: string, formData: FormData) {
  const session = await requireAdminPermission("LEADS");

  const phone = normalizeSmsPhone(String(formData.get("phone") || ""));
  const text = cleanSmsText(String(formData.get("smsMessage") || ""));

  if (!phone || !text) {
    redirect("/leads?error=sms-missing-fields");
  }

  const lead = await prisma.lead.findUnique({
    where: { id: leadId }
  });
  if (!lead) throw new Error("Lead not found");

  const sender = leadSmsSender();
  const smsLog = await prisma.smsMessage.create({
    data: {
      leadId: lead.id,
      direction: "OUTBOUND",
      status: "PENDING",
      from: sender,
      to: phone,
      sender,
      text
    }
  });
  let response;
  try {
    response = await sendSmsMessage({ to: phone, text, sender });
  } catch (error) {
    await prisma.smsMessage.update({
      where: { id: smsLog.id },
      data: {
        status: "FAILED",
        error: error instanceof Error ? error.message.slice(0, 1000) : "unknown_error"
      }
    });
    await writeAuditLog({
      session,
      action: "lead.sms.failed",
      entityType: "Lead",
      entityId: lead.id,
      entityLabel: lead.company || lead.name,
      details: {
        sender,
        to: maskPhone(phone),
        error: error instanceof Error ? error.message.slice(0, 1000) : "unknown_error"
      }
    });
    redirect("/leads?error=sms-send-failed");
  }

  await prisma.lead.update({
    where: { id: lead.id },
    data: {
      phone,
      smsMessage: text,
      status: "CONTACTED",
      contactedAt: new Date()
    }
  });
  await prisma.smsMessage.update({
    where: { id: smsLog.id },
    data: {
      status: response.dryRun ? "SENT" : "SENT",
      sentAt: new Date(),
      providerMessageId: response.providerMessageId || null
    }
  });

  await writeAuditLog({
    session,
    action: "lead.sms.sent",
    entityType: "Lead",
    entityId: lead.id,
    entityLabel: lead.company || lead.name,
    details: {
      sender,
      to: maskPhone(phone),
      dryRun: response.dryRun || false,
      providerMessageId: response.providerMessageId
    }
  });

  revalidatePath("/leads");
  revalidatePath("/sms");
  redirect("/leads?result=sms-sent");
}

export async function sendManualLeadSmsAction(formData: FormData) {
  const session = await requireAdminPermission("LEADS");

  const phone = normalizeSmsPhone(String(formData.get("phone") || ""));
  const text = cleanSmsText(String(formData.get("smsMessage") || ""));

  if (!phone || !text) {
    redirect("/leads?error=sms-missing-fields");
  }

  const sender = leadSmsSender();
  const matchedLead = await findLeadByPhone(phone);
  const smsLog = await prisma.smsMessage.create({
    data: {
      leadId: matchedLead?.id || null,
      direction: "OUTBOUND",
      status: "PENDING",
      from: sender,
      to: phone,
      sender,
      text
    }
  });
  let response;
  try {
    response = await sendSmsMessage({ to: phone, text, sender });
  } catch (error) {
    await prisma.smsMessage.update({
      where: { id: smsLog.id },
      data: {
        status: "FAILED",
        error: error instanceof Error ? error.message.slice(0, 1000) : "unknown_error"
      }
    });
    await writeAuditLog({
      session,
      action: "lead.sms.manual.failed",
      entityType: "Lead",
      entityLabel: "Manual SMS",
      details: {
        sender,
        to: maskPhone(phone),
        error: error instanceof Error ? error.message.slice(0, 1000) : "unknown_error"
      }
    });
    redirect("/leads?error=sms-send-failed");
  }

  await writeAuditLog({
    session,
    action: "lead.sms.manual.sent",
    entityType: "Lead",
    entityLabel: "Manual SMS",
    details: {
      sender,
      to: maskPhone(phone),
      dryRun: response.dryRun || false,
      providerMessageId: response.providerMessageId
    }
  });
  await prisma.smsMessage.update({
    where: { id: smsLog.id },
    data: {
      status: "SENT",
      sentAt: new Date(),
      providerMessageId: response.providerMessageId || null
    }
  });

  revalidatePath("/leads");
  revalidatePath("/sms");
  redirect("/leads?result=sms-sent");
}

export async function deleteLeadAction(leadId: string) {
  const session = await requireAdminPermission("LEADS");

  const lead = await prisma.lead.delete({
    where: { id: leadId }
  });

  await writeAuditLog({
    session,
    action: "lead.deleted",
    entityType: "Lead",
    entityId: lead.id,
    entityLabel: lead.company || lead.name,
    details: {
      status: lead.status,
      name: lead.name,
      email: lead.email
    }
  });

  revalidatePath("/leads");
}

async function findExistingLead(input: {
  googlePlaceId: string;
  email: string;
  website: string;
  company: string;
}) {
  const filters = [];
  if (input.googlePlaceId) filters.push({ googlePlaceId: input.googlePlaceId });
  if (input.email) filters.push({ email: input.email });
  if (input.website) filters.push({ website: input.website });
  if (input.company) filters.push({ company: input.company });
  if (!filters.length) return null;

  return prisma.lead.findFirst({
    where: { OR: filters },
    orderBy: { createdAt: "desc" }
  });
}

async function findLeadByPhone(phone: string) {
  const variants = phoneVariants(phone);
  if (!variants.length) return null;

  return prisma.lead.findFirst({
    where: {
      OR: variants.map((variant) => ({ phone: { contains: variant } }))
    },
    orderBy: { updatedAt: "desc" }
  });
}

function cleanSmsText(value: string) {
  return String(value || "").replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 1000);
}

function leadSmsSender() {
  return normalizeSmsSender(process.env.LEAD_SMS_SENDER || process.env.SMS_REMINDER_SENDER || "VoxRelay");
}

function maskPhone(value: string) {
  const digits = String(value || "").replace(/[^\d]/g, "");
  if (digits.length <= 4) return "***";
  return `${digits.slice(0, 3)}***${digits.slice(-3)}`;
}

function phoneVariants(value: string) {
  const digits = String(value || "").replace(/[^\d]/g, "");
  const variants = new Set<string>();
  if (digits) variants.add(digits);
  if (digits.startsWith("385")) variants.add(`0${digits.slice(3)}`);
  if (digits.startsWith("0")) variants.add(`385${digits.slice(1)}`);
  return Array.from(variants).filter((variant) => variant.length >= 6);
}
