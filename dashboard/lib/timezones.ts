export const DEFAULT_TIMEZONE = "Europe/Zagreb";

export const supportedTimezones = [
  { value: "Europe/Zagreb", label: "Hrvatska / Zagreb" },
  { value: "Europe/Paris", label: "Francuska / Pariz" },
  { value: "Europe/Berlin", label: "Njemačka / Berlin" },
  { value: "Europe/Vienna", label: "Austrija / Beč" },
  { value: "Europe/Rome", label: "Italija / Rim" },
  { value: "Europe/Ljubljana", label: "Slovenija / Ljubljana" },
  { value: "Europe/Sarajevo", label: "BiH / Sarajevo" },
  { value: "Europe/Belgrade", label: "Srbija / Beograd" },
  { value: "Europe/London", label: "UK / London" },
  { value: "Europe/Dublin", label: "Irska / Dublin" },
  { value: "Europe/Madrid", label: "Španjolska / Madrid" },
  { value: "Europe/Amsterdam", label: "Nizozemska / Amsterdam" },
  { value: "Europe/Zurich", label: "Švicarska / Zürich" },
  { value: "UTC", label: "UTC" }
] as const;

export function normalizeTimezone(value: FormDataEntryValue | string | null | undefined) {
  const timezone = String(value || "").trim();
  if (!timezone) return DEFAULT_TIMEZONE;

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(new Date());
    return timezone;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export function parseZonedDateTime(dateOnly: string, time: string, timezone = DEFAULT_TIMEZONE) {
  const [year, month, day] = String(dateOnly).split("-").map(Number);
  const [hour, minute] = String(time).split(":").map(Number);
  if (![year, month, day, hour].every(Number.isFinite)) throw new Error("Invalid datetime");

  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute || 0, 0, 0));
  const offset = timezoneOffsetMinutes(utcGuess, timezone);
  const firstPass = new Date(utcGuess.getTime() - offset * 60 * 1000);
  const correctedOffset = timezoneOffsetMinutes(firstPass, timezone);
  return new Date(utcGuess.getTime() - correctedOffset * 60 * 1000);
}

export function formatDateOnlyInTimezone(date: Date, timezone = DEFAULT_TIMEZONE) {
  const parts = dateTimePartsInTimezone(date, timezone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function dateTimePartsInTimezone(date: Date, timezone = DEFAULT_TIMEZONE) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone || DEFAULT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function timezoneOffsetMinutes(date: Date, timezone = DEFAULT_TIMEZONE) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone || DEFAULT_TIMEZONE,
    timeZoneName: "shortOffset"
  }).formatToParts(date);
  const value = parts.find((part) => part.type === "timeZoneName")?.value || "GMT+1";
  const match = value.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!match) return 60;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3] || 0));
}
