import "dotenv/config";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const defaultPrompt = [
  "Ti si profesionalni telefonski recepcioner.",
  "Govori iskljucivo hrvatski, kratko, prirodno i smireno.",
  "Ako osoba trazi termin, prikupi ime, broj telefona, uslugu i zeljeni termin.",
  "Nemoj izmisljati slobodne termine. Koristi dostupnost iz sustava.",
  "Ako podatak nije jasan, zamoli osobu da ponovi."
].join("\n");

async function main() {
  await seedAdminUser();

  if (process.env.SEED_DEMO_CLIENT === "false") {
    return;
  }

  const businessName = process.env.SEED_CLIENT_BUSINESS_NAME || "VoxRelay Demo";
  const phoneNumber = normalizePhoneNumber(process.env.SEED_CLIENT_PHONE_NUMBER || "12025550123");
  const voice = process.env.SEED_CLIENT_VOICE || "cedar";

  const client = await prisma.client.upsert({
    where: { phoneNumber },
    update: {
      businessName,
      voice,
      isActive: true,
      infobipWebsocketEndpointConfigId:
        process.env.SEED_INFOBIP_WEBSOCKET_ENDPOINT_CONFIG_ID || undefined
    },
    create: {
      businessName,
      phoneNumber,
      voice,
      infobipWebsocketEndpointConfigId:
        process.env.SEED_INFOBIP_WEBSOCKET_ENDPOINT_CONFIG_ID || null,
      businessDescription: "Demo AI recepcionar za testiranje telefonskih poziva.",
      greetingMessage: `Dobar dan, ${businessName}, izvolite.`,
      systemPrompt: defaultPrompt
    }
  });

  await prisma.service.upsert({
    where: {
      clientId_name: {
        clientId: client.id,
        name: "Sisanje"
      }
    },
    update: {
      durationMinutes: 30,
      isActive: true
    },
    create: {
      clientId: client.id,
      name: "Sisanje",
      durationMinutes: 30,
      description: "Osnovno sisanje."
    }
  });

  await prisma.service.upsert({
    where: {
      clientId_name: {
        clientId: client.id,
        name: "Sisanje i fade"
      }
    },
    update: {
      durationMinutes: 45,
      isActive: true
    },
    create: {
      clientId: client.id,
      name: "Sisanje i fade",
      durationMinutes: 45,
      description: "Sisanje uz fade."
    }
  });

  for (const dayOfWeek of [1, 2, 3, 4, 5]) {
    const existing = await prisma.availabilityRule.findFirst({
      where: {
        clientId: client.id,
        dayOfWeek,
        startTime: "09:00",
        endTime: "17:00"
      }
    });

    if (!existing) {
      await prisma.availabilityRule.create({
        data: {
          clientId: client.id,
          dayOfWeek,
          startTime: "09:00",
          endTime: "17:00"
        }
      });
    }
  }

  console.log(`Seeded client ${client.businessName} (${client.phoneNumber})`);
}

async function seedAdminUser() {
  const username = (process.env.DASHBOARD_ADMIN_USERNAME || "admin").trim().toLowerCase();
  const password = process.env.DASHBOARD_ADMIN_PASSWORD || "";

  if (!password) {
    console.warn("Skipping admin user seed because DASHBOARD_ADMIN_PASSWORD is missing");
    return;
  }

  // Prvo pokretanje ne smije mijenjati postojeće račune ili njihove ovlasti.
  if (await prisma.user.count({ where: { role: "OWNER" } })) return;
  if (password.length < 16) throw new Error("Početna lozinka mora imati barem 16 znakova.");
  await prisma.user.create({
    data: { username, passwordHash: hashPassword(password), role: "OWNER" }
  });

  console.log(`Seeded admin user ${username}`);
}

function hashPassword(password) {
  const iterations = 120000;
  const salt = randomBytes(16).toString("hex");
  const hash = pbkdf2Sync(password, salt, iterations, 32, "sha256").toString("hex");
  return `pbkdf2:${iterations}:${salt}:${hash}`;
}

function normalizePhoneNumber(value) {
  return value.replace(/[^\d]/g, "");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
