import "dotenv/config";
import { prisma } from "../shared/db.js";
import {
  findAppointments,
  findClientByPhoneNumber,
  rescheduleAppointment
} from "../shared/booking.js";

const clientPhone =
  process.env.TEST_CLIENT_PHONE_NUMBER ||
  process.env.BOOKING_CLIENT_PHONE_NUMBER ||
  process.env.SEED_CLIENT_PHONE_NUMBER;
const customerPhone = process.env.TEST_CUSTOMER_PHONE;
const customerName = process.env.TEST_CUSTOMER_NAME;
const originalDate = process.env.TEST_ORIGINAL_DATE;
const newStartsAt = process.env.TEST_RESCHEDULE_STARTS_AT;

if (!clientPhone) {
  throw new Error("Set TEST_CLIENT_PHONE_NUMBER");
}
if (!customerPhone && !(customerName && originalDate)) {
  throw new Error(
    "Set TEST_CUSTOMER_PHONE or both TEST_CUSTOMER_NAME and TEST_ORIGINAL_DATE"
  );
}

try {
  const client = await findClientByPhoneNumber(clientPhone);
  if (!client) throw new Error(`Active client not found for ${clientPhone}`);

  const appointments = await findAppointments({
    clientId: client.id,
    customerPhone,
    customerName,
    date: originalDate,
    limit: 10
  });

  console.log(`Client: ${client.businessName}`);
  console.log(`Found appointments: ${appointments.length}`);
  for (const appointment of appointments) {
    console.log(
      `- ${appointment.id} | ${appointment.startsAt.toISOString()} | ` +
        `${appointment.service?.name || "No service"} | ${appointment.customerName || "No name"}`
    );
  }

  if (!newStartsAt) {
    console.log("Lookup-only test completed. Set TEST_RESCHEDULE_STARTS_AT to move the first result.");
  } else if (!appointments.length) {
    throw new Error("No appointment is available to reschedule");
  } else {
    const appointment = await rescheduleAppointment({
      clientId: client.id,
      appointmentId: appointments[0].id,
      startsAt: newStartsAt,
      customerPhone,
      customerName,
      originalDate
    });
    console.log(
      `Rescheduled ${appointment.id} to ${appointment.startsAt.toISOString()}`
    );
  }
} finally {
  await prisma.$disconnect();
}
