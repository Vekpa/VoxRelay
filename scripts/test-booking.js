import "dotenv/config";
import { prisma } from "../shared/db.js";
import { bookAppointment, checkAvailability, findClientByPhoneNumber } from "../shared/booking.js";

const phoneNumber = process.env.TEST_CLIENT_PHONE_NUMBER || process.env.SEED_CLIENT_PHONE_NUMBER || "12025550123";
const serviceName = process.env.TEST_SERVICE_NAME || "Sisanje";
const date = process.env.TEST_BOOKING_DATE || nextWeekdayDate(2);
const shouldBook = process.env.TEST_CREATE_BOOKING === "true";

const client = await findClientByPhoneNumber(phoneNumber);
if (!client) {
  console.error(`No active client found for phone number ${phoneNumber}`);
  process.exit(1);
}

console.log(`Client: ${client.businessName} (${client.phoneNumber})`);
console.log(`Service: ${serviceName}`);
console.log(`Date: ${date}`);

const availability = await checkAvailability({
  clientId: client.id,
  serviceName,
  date,
  limit: 10
});

console.log("Available slots:");
for (const slot of availability.availableSlots) {
  console.log(`- ${slot.label} (${slot.startsAt.toISOString()})`);
}

if (!availability.availableSlots.length) {
  console.log("No available slots found.");
  await prisma.$disconnect();
  process.exit(0);
}

if (shouldBook) {
  const firstSlot = availability.availableSlots[0];
  const appointment = await bookAppointment({
    clientId: client.id,
    serviceName,
    startsAt: firstSlot.startsAt,
    customerName: "Test Klijent",
    customerPhone: "12025550129",
    notes: "Created by scripts/test-booking.js"
  });

  console.log("Created appointment:");
  console.log(JSON.stringify({
    id: appointment.id,
    status: appointment.status,
    startsAt: appointment.startsAt,
    endsAt: appointment.endsAt,
    service: appointment.service?.name,
    customerName: appointment.customerName,
    customerPhone: appointment.customerPhone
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
