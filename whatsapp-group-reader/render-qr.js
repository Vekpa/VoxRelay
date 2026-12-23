import fs from "node:fs/promises";
import QRCode from "qrcode";
import { prisma } from "../shared/db.js";
import { config } from "./config.js";

const output = process.argv[2] || "/tmp/voxrelay-whatsapp-group-qr.png";

try {
  const connection = await prisma.whatsAppGroupConnection.findUnique({
    where: { sessionName: config.sessionName },
    select: { qrCode: true, qrExpiresAt: true }
  });
  if (!connection?.qrCode || !connection.qrExpiresAt || connection.qrExpiresAt <= new Date()) {
    throw new Error("Aktivan QR trenutno nije dostupan.");
  }
  await QRCode.toFile(output, connection.qrCode, {
    errorCorrectionLevel: "M",
    margin: 4,
    scale: 9,
    color: { dark: "#071d49", light: "#ffffff" }
  });
  await fs.chmod(output, 0o600);
  console.log(output);
} finally {
  await prisma.$disconnect();
}
