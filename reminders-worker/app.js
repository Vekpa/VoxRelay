import fs from "node:fs";
import path from "node:path";

loadEnvFile(path.resolve(process.cwd(), "../.env"));
loadEnvFile(path.resolve(process.cwd(), ".env"));

const { prisma } = await import("../shared/db.js");
const { addDaysToDateOnly, normalizePhoneNumber, parseZonedDateTime, toDateOnly } = await import("../shared/booking.js");

const SERVICE = "reminders-worker";
const DEFAULT_TIMEZONE = "Europe/Zagreb";
const DEFAULT_DAYS_AHEAD = 1;
const DEFAULT_SMS_TEMPLATE = [
  "Podsjetnik za termin",
  "{businessName}",
  "Sutra u {time}",
  "{serviceLine}",
  "{customerLine}",
  "Ako ne mozete doci, molimo javite se na vrijeme.",
  "Vidimo se!"
].join("\n");

run()
  .catch((error) => {
    log("error", "Reminder worker crashed", { error: serializeError(error) });
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

async function run() {
  log("info", "Reminder worker started", {
    dryRun: isDryRun(),
    daysAhead: daysAhead()
  });

  const clients = await prisma.client.findMany({
    where: {
      isActive: true,
      smsRemindersEnabled: true,
      plan: {
        smsRemindersEnabled: true
      }
    },
    include: {
      plan: true
    },
    orderBy: { businessName: "asc" }
  });

  let checkedBookings = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const client of clients) {
    const result = await processClient(client);
    checkedBookings += result.checkedBookings;
    sent += result.sent;
    skipped += result.skipped;
    failed += result.failed;
  }

  log("info", "Reminder worker finished", {
    clients: clients.length,
    checkedBookings,
    sent,
    skipped,
    failed
  });
}

async function processClient(client) {
  const timezone = client.timezone || DEFAULT_TIMEZONE;
  const targetDate = addDaysToDateOnly(toDateOnly(new Date(), timezone), daysAhead());
  const startsAt = parseZonedDateTime(targetDate, "00:00", timezone);
  const endsAt = parseZonedDateTime(addDaysToDateOnly(targetDate, 1), "00:00", timezone);

  const [appointments, restaurantReservations] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        clientId: client.id,
        status: "CONFIRMED",
        startsAt: {
          gte: startsAt,
          lt: endsAt
        }
      },
      include: {
        service: true,
        reminders: true
      },
      orderBy: { startsAt: "asc" }
    }),
    prisma.restaurantReservation.findMany({
      where: {
        clientId: client.id,
        status: "CONFIRMED",
        startsAt: {
          gte: startsAt,
          lt: endsAt
        }
      },
      include: {
        reminders: true
      },
      orderBy: { startsAt: "asc" }
    })
  ]);

  log("info", "Client reminders loaded", {
    clientId: client.id,
    businessName: client.businessName,
    timezone,
    targetDate,
    appointments: appointments.length,
    restaurantReservations: restaurantReservations.length
  });

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const appointment of appointments) {
    const existing = appointment.reminders.find((reminder) => reminder.channel === "SMS");
    if (existing?.status === "SENT" || existing?.status === "SKIPPED") {
      skipped += 1;
      continue;
    }

    const result = await processBooking(client, {
      booking: appointment,
      bookingType: "appointment",
      existingReminder: existing
    });
    if (result === "sent") sent += 1;
    if (result === "skipped") skipped += 1;
    if (result === "failed") failed += 1;
  }

  for (const reservation of restaurantReservations) {
    const existing = reservation.reminders.find((reminder) => reminder.channel === "SMS");
    if (existing?.status === "SENT" || existing?.status === "SKIPPED") {
      skipped += 1;
      continue;
    }

    const result = await processBooking(client, {
      booking: reservation,
      bookingType: "restaurantReservation",
      existingReminder: existing
    });
    if (result === "sent") sent += 1;
    if (result === "skipped") skipped += 1;
    if (result === "failed") failed += 1;
  }

  return {
    checkedBookings: appointments.length + restaurantReservations.length,
    sent,
    skipped,
    failed
  };
}

async function processBooking(client, { booking, bookingType, existingReminder }) {
  const customerPhone = normalizeSmsPhone(booking.customerPhone);
  const messageText = buildReminderMessage(client, booking, bookingType);
  const relationData = bookingType === "restaurantReservation"
    ? { restaurantReservationId: booking.id }
    : { appointmentId: booking.id };

  const reminder = existingReminder
    ? await prisma.appointmentReminder.update({
        where: { id: existingReminder.id },
        data: {
          status: "PENDING",
          sendAt: new Date(),
          customerPhone,
          messageText,
          error: null
        }
      })
    : await prisma.appointmentReminder.create({
        data: {
          clientId: client.id,
          ...relationData,
          channel: "SMS",
          status: "PENDING",
          sendAt: new Date(),
          customerPhone,
          messageText
        }
      });

  if (!customerPhone) {
    await prisma.appointmentReminder.update({
      where: { id: reminder.id },
      data: {
        status: "SKIPPED",
        error: "missing_customer_phone"
      }
    });
    log("warn", "Reminder skipped without phone", {
      clientId: client.id,
      bookingType,
      bookingId: booking.id
    });
    return "skipped";
  }

  try {
    const response = await sendSms({
      to: customerPhone,
      text: messageText,
      sender: smsSenderForClient(client)
    });

    await prisma.appointmentReminder.update({
      where: { id: reminder.id },
      data: {
        status: "SENT",
        sentAt: new Date(),
        providerMessageId: response.providerMessageId || null,
        error: null
      }
    });

    log("info", "Reminder sent", {
      clientId: client.id,
      bookingType,
      bookingId: booking.id,
      reminderId: reminder.id,
      sender: smsSenderForClient(client),
      to: maskPhone(customerPhone),
      dryRun: response.dryRun || false
    });
    return "sent";
  } catch (error) {
    await prisma.appointmentReminder.update({
      where: { id: reminder.id },
      data: {
        status: "FAILED",
        error: serializeError(error).message
      }
    });

    log("error", "Reminder failed", {
      clientId: client.id,
      bookingType,
      bookingId: booking.id,
      reminderId: reminder.id,
      error: serializeError(error)
    });
    return "failed";
  }
}

async function sendSms({ to, text, sender }) {
  if (isDryRun()) {
    return { dryRun: true, providerMessageId: `dry-run-${Date.now()}` };
  }

  const baseUrl = requiredEnv("INFOBIP_BASE_URL").replace(/\/+$/, "");
  const apiKey = requiredEnv("INFOBIP_API_KEY");
  const authScheme = process.env.INFOBIP_AUTH_SCHEME || "App";
  const smsSender = sender || process.env.SMS_REMINDER_SENDER || "VoxRelay";

  const response = await fetch(`${baseUrl}/sms/3/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `${authScheme} ${apiKey}`
    },
    body: JSON.stringify({
      messages: [
        {
          sender: smsSender,
          destinations: [{ to }],
          content: { text }
        }
      ]
    })
  });

  const bodyText = await response.text();
  const body = safeJson(bodyText);

  if (!response.ok) {
    throw new Error(`Infobip SMS failed ${response.status}: ${bodyText.slice(0, 500)}`);
  }

  return {
    providerMessageId: body?.messages?.[0]?.messageId || body?.bulkId || null,
    raw: body
  };
}

function buildReminderMessage(client, booking, bookingType) {
  const timezone = client.timezone || DEFAULT_TIMEZONE;
  const template = client.smsReminderMessageTemplate || DEFAULT_SMS_TEMPLATE;
  const serviceName = bookingType === "restaurantReservation"
    ? `Rezervacija stola za ${booking.partySize} ${guestCountLabel(booking.partySize)}`
    : booking.service?.name || "Termin";
  const customerName = booking.customerName || "";
  const values = {
    businessName: client.businessName,
    time: formatTime(booking.startsAt, timezone),
    serviceName,
    customerName,
    serviceLine: serviceName ? `Usluga: ${serviceName}` : "",
    customerLine: customerName ? `Ime: ${customerName}` : ""
  };

  return Object.entries(values).reduce((text, [key, value]) => {
    return text.replaceAll(`{${key}}`, value);
  }, template).replace(/\n{3,}/g, "\n\n").trim();
}

function guestCountLabel(value) {
  const count = Math.abs(Number(value) || 0);
  if (count === 1) return "osobu";
  if (count >= 2 && count <= 4) return "osobe";
  return "osoba";
}

function smsSenderForClient(client) {
  const configured = String(client.smsReminderSender || "").trim();
  if (configured) return configured;

  const normalized = String(client.businessName || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/gi, "");

  return (normalized || process.env.SMS_REMINDER_SENDER || "VoxRelay").slice(0, 11);
}

function formatTime(date, timezone) {
  return new Intl.DateTimeFormat("hr-HR", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date);
}

function normalizeSmsPhone(value) {
  const normalized = normalizePhoneNumber(value);
  if (!normalized) return "";
  const digits = normalized.replace(/[^\d]/g, "");
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0")) return `385${digits.slice(1)}`;
  return digits;
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function daysAhead() {
  const value = Number(process.env.SMS_REMINDER_DAYS_AHEAD || DEFAULT_DAYS_AHEAD);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : DEFAULT_DAYS_AHEAD;
}

function isDryRun() {
  return String(process.env.SMS_REMINDER_DRY_RUN || "").toLowerCase() === "true";
}

function safeJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function maskPhone(value) {
  const digits = String(value || "").replace(/[^\d]/g, "");
  if (digits.length <= 4) return "***";
  return `${digits.slice(0, 3)}***${digits.slice(-3)}`;
}

function serializeError(error) {
  return {
    message: error?.message || String(error),
    name: error?.name
  };
}

function log(level, message, extra = {}) {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      level,
      service: SERVICE,
      message,
      ...extra
    })
  );
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;

  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) continue;

    const key = trimmed.slice(0, separatorIndex).trim();
    if (!key || process.env[key]) continue;

    const rawValue = trimmed.slice(separatorIndex + 1).trim();
    process.env[key] = rawValue.replace(/^["']|["']$/g, "");
  }
}
