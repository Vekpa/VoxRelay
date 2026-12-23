import { prisma } from "../shared/db.js";

export class GroupReaderStore {
  constructor(database = prisma) {
    this.db = database;
  }

  async resolveClient({ clientId, businessName }) {
    const client = clientId
      ? await this.db.client.findUnique({ where: { id: clientId } })
      : await this.db.client.findFirst({
          where: {
            businessName: { equals: businessName, mode: "insensitive" },
            productType: "WHATSAPP_SUPPORT",
            isActive: true
          },
          orderBy: { createdAt: "asc" }
        });

    if (!client) {
      throw new Error(`Nije pronađen aktivan WHATSAPP_SUPPORT klijent: ${clientId || businessName}`);
    }
    return client;
  }

  async ensureConnection({ clientId, sessionName }) {
    return this.db.whatsAppGroupConnection.upsert({
      where: { clientId },
      create: { clientId, sessionName, status: "CONNECTING" },
      update: { sessionName, status: "CONNECTING", lastError: null }
    });
  }

  async updateConnection(id, data) {
    return this.db.whatsAppGroupConnection.update({ where: { id }, data });
  }

  async discoverGroup(connectionId, { externalGroupId, name, participantCount = null }) {
    return this.db.whatsAppGroupSource.upsert({
      where: { connectionId_externalGroupId: { connectionId, externalGroupId } },
      create: { connectionId, externalGroupId, name: name || externalGroupId, participantCount },
      update: { name: name || externalGroupId, participantCount }
    });
  }

  async enabledGroups(connectionId) {
    return this.db.whatsAppGroupSource.findMany({
      where: { connectionId, captureEnabled: true },
      orderBy: { name: "asc" }
    });
  }

  async markPossibleGap(connectionId, at = new Date()) {
    await this.db.$transaction([
      this.db.whatsAppGroupConnection.update({
        where: { id: connectionId },
        data: {
          status: "RECONNECTING",
          lastDisconnectedAt: at,
          possibleGapSince: at,
          lastError: null,
          qrCode: null,
          qrExpiresAt: null
        }
      }),
      this.db.whatsAppGroupSource.updateMany({
        where: { connectionId, captureEnabled: true },
        data: { possibleGap: true, gapDetectedAt: at }
      })
    ]);
    const connection = await this.db.whatsAppGroupConnection.findUnique({ where: { id: connectionId }, select: { clientId: true } });
    if (connection && !await this.db.whatsAppGroupNotification.findFirst({ where: { clientId: connection.clientId, type: "CONNECTION_LOST", readAt: null } })) {
      await this.db.whatsAppGroupNotification.create({ data: { clientId: connection.clientId, type: "CONNECTION_LOST", title: "WhatsApp veza je prekinuta", body: "Sustav se pokušava ponovno povezati. Moguće propuštene poruke bit će označene u dashboardu." } });
    }
  }

  async markRecovered(connectionId) {
    await this.db.$transaction([
      this.db.whatsAppGroupConnection.update({
        where: { id: connectionId },
        data: { possibleGapSince: null, lastError: null }
      }),
      this.db.whatsAppGroupSource.updateMany({
        where: { connectionId, captureEnabled: true },
        data: { possibleGap: false, gapDetectedAt: null }
      })
    ]);
  }

  async saveMessage(connectionId, message, fallbackGroupName = null) {
    return this.db.$transaction(async (tx) => {
      const group = await tx.whatsAppGroupSource.upsert({
        where: {
          connectionId_externalGroupId: {
            connectionId,
            externalGroupId: message.groupJid
          }
        },
        create: {
          connectionId,
          externalGroupId: message.groupJid,
          name: fallbackGroupName || message.groupJid
        },
        update: {}
      });

      if (!group.captureEnabled) return { outcome: "disabled", group };

      const existing = await tx.whatsAppGroupMessage.findUnique({
        where: {
          groupId_externalMessageId: {
            groupId: group.id,
            externalMessageId: message.externalMessageId
          }
        },
        select: { id: true }
      });
      if (existing) return { outcome: "duplicate", group, saved: existing };

      const saved = await tx.whatsAppGroupMessage.create({
        data: {
          groupId: group.id,
          externalMessageId: message.externalMessageId,
          senderId: message.senderId,
          senderName: message.senderName,
          text: message.text,
          messageType: message.messageType,
          sentAt: message.sentAt,
          fromMe: message.fromMe,
          isHistorySync: message.isHistorySync
        },
        select: { id: true, createdAt: true }
      });

      const checkpoint = !group.lastReceivedAt || message.sentAt >= group.lastReceivedAt;
      if (checkpoint) {
        await tx.whatsAppGroupSource.update({
          where: { id: group.id },
          data: {
            lastReceivedAt: message.sentAt,
            lastReceivedMessageId: message.externalMessageId
          }
        });
      }
      return { outcome: "saved", group, saved };
    });
  }
}
