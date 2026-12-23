import qrcode from "qrcode-terminal";
import { prisma } from "../shared/db.js";
import { config } from "./config.js";

function usage() {
  console.log("Usage:");
  console.log("  npm run whatsapp:groups:manage -- status");
  console.log("  npm run whatsapp:groups:manage -- groups");
  console.log("  npm run whatsapp:groups:manage -- enable <group-id>");
  console.log("  npm run whatsapp:groups:manage -- disable <group-id>");
  console.log("  npm run whatsapp:groups:manage -- qr");
}

async function getConnection() {
  const connection = await prisma.whatsAppGroupConnection.findUnique({
    where: { sessionName: config.sessionName },
    include: { _count: { select: { groups: true } } }
  });
  if (!connection) throw new Error(`Sesija '${config.sessionName}' još ne postoji.`);
  return connection;
}

async function main() {
  const [command, value] = process.argv.slice(2);
  if (!command) return usage();
  const connection = await getConnection();

  if (command === "status") {
    console.table([{
      session: connection.sessionName,
      status: connection.status,
      phone: connection.phoneNumber || "-",
      groups: connection._count.groups,
      connected: connection.lastConnectedAt?.toISOString() || "-",
      disconnected: connection.lastDisconnectedAt?.toISOString() || "-",
      possibleGapSince: connection.possibleGapSince?.toISOString() || "-",
      error: connection.lastError || "-"
    }]);
    return;
  }

  if (command === "groups") {
    const groups = await prisma.whatsAppGroupSource.findMany({
      where: { connectionId: connection.id },
      include: { _count: { select: { messages: true } } },
      orderBy: [{ captureEnabled: "desc" }, { name: "asc" }]
    });
    console.table(groups.map((group) => ({
      id: group.externalGroupId,
      name: group.name,
      enabled: group.captureEnabled,
      messages: group._count.messages,
      lastMessage: group.lastReceivedAt?.toISOString() || "-",
      possibleGap: group.possibleGap
    })));
    return;
  }

  if (command === "enable" || command === "disable") {
    if (!value) throw new Error(`Nedostaje group-id za naredbu '${command}'.`);
    const group = await prisma.whatsAppGroupSource.update({
      where: { connectionId_externalGroupId: { connectionId: connection.id, externalGroupId: value } },
      data: { captureEnabled: command === "enable" }
    });
    console.log(`${group.name}: spremanje poruka je ${group.captureEnabled ? "UKLJUČENO" : "ISKLJUČENO"}.`);
    return;
  }

  if (command === "qr") {
    if (!connection.qrCode || !connection.qrExpiresAt || connection.qrExpiresAt <= new Date()) {
      throw new Error("Aktivan QR trenutno nije dostupan. Pokreni servis i pokušaj ponovno.");
    }
    qrcode.generate(connection.qrCode, { small: true });
    return;
  }

  usage();
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
