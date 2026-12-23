import "dotenv/config";
import { prisma } from "../shared/db.js";
import {
  bookRestaurantReservation,
  checkRestaurantAvailability
} from "../shared/restaurant-booking.js";

const clientId = process.env.TEST_RESTAURANT_CLIENT_ID || "";
const date = process.env.TEST_RESTAURANT_DATE || nextWeekdayDate(5);
const partySize = Number(process.env.TEST_RESTAURANT_PARTY_SIZE || 4);
const shouldBook = process.env.TEST_CREATE_RESTAURANT_BOOKING === "true";

if (!clientId) {
  console.error("Set TEST_RESTAURANT_CLIENT_ID to a restaurant client ID.");
  process.exit(1);
}

const client = await prisma.client.findUnique({
  where: { id: clientId },
  select: { businessName: true, productType: true }
});
if (!client || client.productType !== "RESTAURANT_RECEPTIONIST") {
  console.error("Restaurant client not found.");
  process.exit(1);
}

const availability = await checkRestaurantAvailability({
  clientId,
  date,
  partySize,
  limit: 10
});

console.log(`Restaurant: ${client.businessName}`);
console.log(`Date: ${date}`);
console.log(`Party size: ${partySize}`);
console.log("Available slots:");
for (const slot of availability.availableSlots) {
  console.log(
    `- ${slot.startsAt.toISOString()} | ${slot.areaName} | ${slot.tableNames.join(" + ")} | ${slot.assignmentType}`
  );
}

if (shouldBook && availability.availableSlots[0]) {
  const reservation = await bookRestaurantReservation({
    clientId,
    startsAt: availability.availableSlots[0].startsAt,
    partySize,
    customerName: "Test Gost",
    customerPhone: "12025550129",
    notes: "Created by test-restaurant-booking.js"
  });
  console.log("Created reservation:");
  console.log(JSON.stringify({
    id: reservation.id,
    startsAt: reservation.startsAt,
    endsAt: reservation.endsAt,
    partySize: reservation.partySize,
    tables: reservation.tables.map((item) => item.table.name)
  }, null, 2));
}

await prisma.$disconnect();

function nextWeekdayDate(targetIsoDay) {
  const now = new Date();
  const currentIsoDay = now.getDay() === 0 ? 7 : now.getDay();
  let daysToAdd = targetIsoDay - currentIsoDay;
  if (daysToAdd <= 0) daysToAdd += 7;
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysToAdd);
  return [
    target.getFullYear(),
    String(target.getMonth() + 1).padStart(2, "0"),
    String(target.getDate()).padStart(2, "0")
  ].join("-");
}
