"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function createClientAvailabilityRuleAction(formData: FormData) {
  const clientId = await requireClientId();
  const startTime = requiredString(formData, "startTime");
  const endTime = requiredString(formData, "endTime");
  if (!isValidTimeRange(startTime, endTime)) redirect("/client/availability?error=invalid_working_hours");

  await prisma.availabilityRule.create({
    data: {
      clientId,
      dayOfWeek: numberValue(formData, "dayOfWeek", 1),
      startTime,
      endTime,
      isActive: true
    }
  });

  redirect("/client/availability?saved=1");
}

export async function updateClientAvailabilityRuleAction(ruleId: string, formData: FormData) {
  const clientId = await requireClientId();
  const startTime = requiredString(formData, "startTime");
  const endTime = requiredString(formData, "endTime");
  if (!isValidTimeRange(startTime, endTime)) redirect("/client/availability?error=invalid_working_hours");

  await prisma.availabilityRule.updateMany({
    where: {
      id: ruleId,
      clientId
    },
    data: {
      dayOfWeek: numberValue(formData, "dayOfWeek", 1),
      startTime,
      endTime,
      isActive: formData.get("isActive") === "on"
    }
  });

  redirect("/client/availability?saved=1");
}

export async function deleteClientAvailabilityRuleAction(ruleId: string) {
  const clientId = await requireClientId();

  await prisma.availabilityRule.deleteMany({
    where: {
      id: ruleId,
      clientId
    }
  });

  redirect("/client/availability?deleted=1");
}

export async function createClientBlockedTimeAction(formData: FormData) {
  const clientId = await requireClientId();
  const startsAt = dateTimeValue(formData, "startsAt");
  const endsAt = dateTimeValue(formData, "endsAt");
  if (startsAt >= endsAt) redirect("/client/availability?error=invalid_blocked_time");

  await prisma.blockedTime.create({
    data: {
      clientId,
      startsAt,
      endsAt,
      reason: stringValue(formData, "reason")
    }
  });

  redirect("/client/availability?saved=1");
}

export async function updateClientBlockedTimeAction(blockedTimeId: string, formData: FormData) {
  const clientId = await requireClientId();
  const startsAt = dateTimeValue(formData, "startsAt");
  const endsAt = dateTimeValue(formData, "endsAt");
  if (startsAt >= endsAt) redirect("/client/availability?error=invalid_blocked_time");

  await prisma.blockedTime.updateMany({
    where: {
      id: blockedTimeId,
      clientId
    },
    data: {
      startsAt,
      endsAt,
      reason: stringValue(formData, "reason")
    }
  });

  redirect("/client/availability?saved=1");
}

export async function deleteClientBlockedTimeAction(blockedTimeId: string) {
  const clientId = await requireClientId();

  await prisma.blockedTime.deleteMany({
    where: {
      id: blockedTimeId,
      clientId
    }
  });

  redirect("/client/availability?deleted=1");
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

function numberValue(formData: FormData, key: string, fallback: number) {
  const value = Number(formData.get(key));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function isValidTimeRange(startTime: string, endTime: string) {
  return minutesFromTime(startTime) < minutesFromTime(endTime);
}

function minutesFromTime(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + (minutes || 0);
}

function dateTimeValue(formData: FormData, key: string) {
  const datePart = stringValue(formData, `${key}Date`);
  const timePart = stringValue(formData, `${key}Time`);
  if (datePart && timePart) return parseZagrebDateTime(`${datePart}T${timePart}`);

  const value = requiredString(formData, key);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`${key} is invalid`);
  return date;
}

function parseZagrebDateTime(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) throw new Error("Invalid datetime");

  const [, year, month, day, hour, minute] = match.map(Number) as unknown as [
    number,
    number,
    number,
    number,
    number,
    number
  ];
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  const offset = zagrebOffsetMinutes(utcGuess);
  const firstPass = new Date(utcGuess.getTime() - offset * 60 * 1000);
  const correctedOffset = zagrebOffsetMinutes(firstPass);
  return new Date(utcGuess.getTime() - correctedOffset * 60 * 1000);
}

function zagrebOffsetMinutes(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Zagreb",
    timeZoneName: "shortOffset"
  }).formatToParts(date);
  const value = parts.find((part) => part.type === "timeZoneName")?.value || "GMT+1";
  const match = value.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!match) return 60;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3] || 0));
}
