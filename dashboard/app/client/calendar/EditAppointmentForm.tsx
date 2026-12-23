"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";

type ServiceOption = {
  id: string;
  name: string;
  durationMinutes: number;
};

type AvailabilityRuleOption = {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
};

type BusyAppointmentOption = {
  id: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  customerName: string | null;
  serviceName: string | null;
};

type BlockedTimeOption = {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  reason: string | null;
};

type StatusOption = {
  value: string;
  label: string;
};

const busyStatuses = new Set(["PENDING", "CONFIRMED", "NEEDS_REVIEW"]);

export function EditAppointmentForm({
  action,
  month,
  appointment,
  services,
  statusOptions,
  availabilityRules,
  busyAppointments,
  blockedTimes
}: {
  action: (formData: FormData) => void | Promise<void>;
  month: string;
  appointment: {
    id: string;
    date: string;
    time: string;
    serviceId: string;
    status: string;
    customerName: string;
    customerPhone: string;
    notes: string;
  };
  services: ServiceOption[];
  statusOptions: StatusOption[];
  availabilityRules: AvailabilityRuleOption[];
  busyAppointments: BusyAppointmentOption[];
  blockedTimes: BlockedTimeOption[];
}) {
  const [date, setDate] = useState(appointment.date);
  const [time, setTime] = useState(appointment.time);
  const [serviceId, setServiceId] = useState(appointment.serviceId);
  const [status, setStatus] = useState(appointment.status);
  const [customerName, setCustomerName] = useState(appointment.customerName);
  const [customerPhone, setCustomerPhone] = useState(appointment.customerPhone);
  const [submitWarning, setSubmitWarning] = useState("");

  const validation = useMemo(() => {
    return validateSlot({
      currentAppointmentId: appointment.id,
      date,
      time,
      serviceId,
      status,
      customerName,
      customerPhone,
      services,
      availabilityRules,
      busyAppointments,
      blockedTimes
    });
  }, [appointment.id, availabilityRules, blockedTimes, busyAppointments, customerName, customerPhone, date, serviceId, services, status, time]);

  return (
    <details className="group rounded-lg border border-slate-200 bg-white shadow-sm shadow-slate-200/50">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">
        <span>Uredi termin</span>
        <span className="text-xs text-slate-400 group-open:hidden">Otvori</span>
        <span className="hidden text-xs text-slate-400 group-open:inline">Zatvori</span>
      </summary>
      <form
        action={action}
        className="grid gap-3 border-t border-slate-200 bg-slate-50/70 p-3"
        onSubmit={(event) => {
          if (validation) {
            event.preventDefault();
            setSubmitWarning(validation);
          }
        }}
      >
        <input type="hidden" name="month" value={month} />
        <div className="grid gap-3 md:grid-cols-[190px_130px_minmax(0,1fr)_160px]">
          <Field
            label="Datum"
            name="date"
            type="date"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              setSubmitWarning("");
            }}
            required
          />
          <TimeSelect
            label="Vrijeme"
            name="time"
            value={time}
            onChange={(event) => {
              setTime(event.target.value);
              setSubmitWarning("");
            }}
          />
          <label className="grid min-w-0 gap-2 text-sm font-medium text-slate-700">
            Usluga
            <select
              name="serviceId"
              required
              value={serviceId}
              onChange={(event) => {
                setServiceId(event.target.value);
                setSubmitWarning("");
              }}
              className="h-10 min-w-0 rounded-md border border-slate-200 bg-white px-3 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
            >
              <option value="">Odaberi uslugu</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name} ({service.durationMinutes} min)
                </option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-2 text-sm font-medium text-slate-700">
            Status
            <select
              name="status"
              required
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setSubmitWarning("");
              }}
              className="h-10 min-w-0 rounded-md border border-slate-200 bg-white px-3 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
            >
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Field
            label="Ime osobe"
            name="customerName"
            value={customerName}
            onChange={(event) => {
              setCustomerName(event.target.value);
              setSubmitWarning("");
            }}
            placeholder="Ime i prezime"
          />
          <Field
            label="Telefon"
            name="customerPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={customerPhone}
            onChange={(event) => {
              setCustomerPhone(event.target.value);
              setSubmitWarning("");
            }}
            placeholder="091..."
          />
        </div>
        <TextArea label="Napomena" name="notes" rows={2} defaultValue={appointment.notes} placeholder="Kratka napomena za termin" />

        {validation || submitWarning ? (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900" aria-live="polite">
            {submitWarning || validation}
          </div>
        ) : serviceId ? (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-800" aria-live="polite">
            Promjena je moguća i može se spremiti.
          </div>
        ) : null}

        <Button type="submit" className="w-fit" disabled={Boolean(validation)}>
          Spremi promjene
        </Button>
      </form>
    </details>
  );
}

function Field(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...inputProps } = props;
  return (
    <label className="grid min-w-0 gap-2 text-sm font-medium text-slate-700">
      {label}
      <input
        className="h-10 min-w-0 rounded-md border border-slate-200 bg-white px-3 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
        {...inputProps}
        lang={inputProps.type === "date" ? "hr-HR" : inputProps.lang}
      />
    </label>
  );
}

function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const { label, ...textareaProps } = props;
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      {label}
      <textarea className="rounded-md border border-slate-200 bg-white px-3 py-2 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100" {...textareaProps} />
    </label>
  );
}

function TimeSelect({
  label,
  name,
  value,
  onChange
}: {
  label: string;
  name: string;
  value: string;
  onChange: React.ChangeEventHandler<HTMLSelectElement>;
}) {
  return (
    <label className="grid min-w-0 gap-2 text-sm font-medium text-slate-700">
      {label}
      <select
        name={name}
        value={value}
        onChange={onChange}
        className="h-10 min-w-0 rounded-md border border-slate-200 bg-white px-3 outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
      >
        {timeOptions().map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function validateSlot({
  currentAppointmentId,
  date,
  time,
  serviceId,
  status,
  customerName,
  customerPhone,
  services,
  availabilityRules,
  busyAppointments,
  blockedTimes
}: {
  currentAppointmentId: string;
  date: string;
  time: string;
  serviceId: string;
  status: string;
  customerName: string;
  customerPhone: string;
  services: ServiceOption[];
  availabilityRules: AvailabilityRuleOption[];
  busyAppointments: BusyAppointmentOption[];
  blockedTimes: BlockedTimeOption[];
}) {
  if (!date || !time) return "Odaberite datum i vrijeme termina.";
  if (!serviceId) return "Odaberite aktivnu uslugu.";

  const service = services.find((item) => item.id === serviceId);
  if (!service) return "Odaberite aktivnu uslugu.";

  if (busyStatuses.has(status)) {
    const slot = timeRangeFor(date, time, service.durationMinutes);
    const dayRules = availabilityRules.filter((rule) => rule.dayOfWeek === isoDayOfWeek(date));

    if (!dayRules.length) {
      return "Ne može se spremiti: za taj dan nije postavljeno radno vrijeme.";
    }

    const insideWorkingHours = dayRules.some((rule) =>
      isInsideWorkingWindow(time, service.durationMinutes, rule.startTime, rule.endTime)
    );

    if (!insideWorkingHours) {
      return `Ne može se spremiti: termin je izvan radnog vremena (${dayRules.map((rule) => `${rule.startTime}-${rule.endTime}`).join(", ")}).`;
    }

    const overlappingBlock = blockedTimes.find((block) =>
      overlaps(slot, {
        startDate: block.startDate,
        startTime: block.startTime,
        endDate: block.endDate,
        endTime: block.endTime
      })
    );
    if (overlappingBlock) {
      return `Ne može se spremiti: to vrijeme je blokirano${overlappingBlock.reason ? ` (${overlappingBlock.reason})` : ""}.`;
    }

    const overlappingAppointment = busyAppointments.find((appointment) =>
      appointment.id !== currentAppointmentId &&
      overlaps(slot, {
        startDate: appointment.startDate,
        startTime: appointment.startTime,
        endDate: appointment.endDate,
        endTime: appointment.endTime
      })
    );
    if (overlappingAppointment) {
      const label = [
        overlappingAppointment.startTime,
        overlappingAppointment.customerName || "postojeći termin",
        overlappingAppointment.serviceName
      ].filter(Boolean).join(" - ");
      return `Ne može se spremiti: preklapa se s terminom ${label}.`;
    }
  }

  if (!customerName.trim()) return "Unesite ime osobe prije spremanja promjene.";
  if (normalizePhone(customerPhone).length < 6) return "Unesite ispravan broj telefona, barem 6 znamenki.";

  return "";
}

function isInsideWorkingWindow(startTime: string, durationMinutes: number, ruleStartTime: string, ruleEndTime: string) {
  const appointmentStart = minutesFromTime(startTime);
  const appointmentEnd = appointmentStart + durationMinutes;
  const ruleStart = minutesFromTime(ruleStartTime);
  const ruleEnd = minutesFromTime(ruleEndTime);
  return appointmentStart >= ruleStart && appointmentEnd <= ruleEnd && appointmentEnd <= 24 * 60;
}

function overlaps(
  left: { startDate: string; startTime: string; endDate: string; endTime: string },
  right: { startDate: string; startTime: string; endDate: string; endTime: string }
) {
  return rangeStart(left) < rangeEnd(right) && rangeEnd(left) > rangeStart(right);
}

function timeRangeFor(date: string, startTime: string, durationMinutes: number) {
  const start = minutesFromDateTime(date, startTime);
  const end = start + durationMinutes;
  return {
    startDate: date,
    startTime,
    endDate: dateFromSerialMinutes(end),
    endTime: timeFromSerialMinutes(end)
  };
}

function rangeStart(range: { startDate: string; startTime: string }) {
  return minutesFromDateTime(range.startDate, range.startTime);
}

function rangeEnd(range: { endDate: string; endTime: string }) {
  return minutesFromDateTime(range.endDate, range.endTime);
}

function minutesFromDateTime(date: string, time: string) {
  const [year, month, day] = date.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 60000) + minutesFromTime(time);
}

function dateFromSerialMinutes(serialMinutes: number) {
  const date = new Date(serialMinutes * 60000);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function timeFromSerialMinutes(serialMinutes: number) {
  const minutesInDay = ((serialMinutes % (24 * 60)) + 24 * 60) % (24 * 60);
  return `${String(Math.floor(minutesInDay / 60)).padStart(2, "0")}:${String(minutesInDay % 60).padStart(2, "0")}`;
}

function isoDayOfWeek(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  const weekDay = parsed.getDay();
  return weekDay === 0 ? 7 : weekDay;
}

function minutesFromTime(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + (minutes || 0);
}

function normalizePhone(value: string) {
  return value.replace(/[^\d]/g, "");
}

function timeOptions() {
  const options = [];
  for (let minutes = 0; minutes < 24 * 60; minutes += 15) {
    options.push(`${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`);
  }
  return options;
}
