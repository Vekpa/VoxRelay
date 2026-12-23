import "dotenv/config";
import { prisma } from "../shared/db.js";
import {
  cancelRestaurantReservation,
  findRestaurantReservations,
  markRestaurantLateArrival,
  rescheduleRestaurantReservation
} from "../shared/restaurant-booking.js";

const clientId = process.env.TEST_RESTAURANT_CLIENT_ID || "";
const customerPhone = process.env.TEST_CUSTOMER_PHONE || "";
const customerName = process.env.TEST_CUSTOMER_NAME || "";
const originalDate = process.env.TEST_ORIGINAL_DATE || "";
const action = process.env.TEST_RESTAURANT_MANAGEMENT_ACTION || "find";

if (!clientId) throw new Error("Set TEST_RESTAURANT_CLIENT_ID");
if (!customerPhone && !(customerName && originalDate)) {
  throw new Error(
    "Set TEST_CUSTOMER_PHONE or both TEST_CUSTOMER_NAME and TEST_ORIGINAL_DATE"
  );
}

try {
  const reservations = await findRestaurantReservations({
    clientId,
    customerPhone,
    customerName,
    date: originalDate || undefined,
    limit: 10
  });

  console.log(`Found reservations: ${reservations.length}`);
  for (const reservation of reservations) {
    console.log(
      `- ${reservation.id} | ${reservation.startsAt.toISOString()} | ` +
        `${reservation.partySize} guests | ${reservation.customerName || "No name"}`
    );
  }

  if (action === "find") {
    console.log("Lookup-only test completed. No data was changed.");
  } else if (!reservations.length) {
    throw new Error("No matching reservation found");
  } else if (action === "reschedule") {
    const startsAt = process.env.TEST_RESCHEDULE_STARTS_AT;
    if (!startsAt) throw new Error("Set TEST_RESCHEDULE_STARTS_AT");
    const reservation = await rescheduleRestaurantReservation({
      clientId,
      reservationId: reservations[0].id,
      startsAt,
      partySize: Number(process.env.TEST_RESTAURANT_PARTY_SIZE || reservations[0].partySize),
      customerPhone,
      customerName,
      originalDate
    });
    console.log(`Rescheduled ${reservation.id} to ${reservation.startsAt.toISOString()}`);
  } else if (action === "cancel") {
    if (process.env.TEST_CONFIRM_CANCEL !== "true") {
      throw new Error("Set TEST_CONFIRM_CANCEL=true to perform cancellation");
    }
    const reservation = await cancelRestaurantReservation({
      clientId,
      reservationId: reservations[0].id,
      customerPhone,
      customerName,
      originalDate
    });
    console.log(`Cancelled ${reservation.id}`);
  } else if (action === "late") {
    const reservation = await markRestaurantLateArrival({
      clientId,
      reservationId: reservations[0].id,
      estimatedDelayMinutes: Number(process.env.TEST_DELAY_MINUTES || 15),
      customerPhone,
      customerName,
      originalDate
    });
    console.log(
      `Marked ${reservation.id} as arriving, delay ${reservation.estimatedDelayMinutes} minutes`
    );
  } else {
    throw new Error(`Unsupported action: ${action}`);
  }
} finally {
  await prisma.$disconnect();
}
