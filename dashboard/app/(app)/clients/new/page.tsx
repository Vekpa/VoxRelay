import Link from "next/link";
import { createClientAction } from "../actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DEFAULT_TIMEZONE, supportedTimezones } from "@/lib/timezones";
import { PlanSmsFields } from "../PlanSmsFields";
import { requireAdminPermission } from "@/lib/permissions";
import { CLIENT_PRESETS, type ClientPreset } from "@/lib/client-presets";

const DEFAULT_SMS_REMINDER_TEMPLATE = [
  "Podsjetnik za termin",
  "{businessName}",
  "Sutra u {time}",
  "{serviceLine}",
  "{customerLine}",
  "Ako ne mozete doci, molimo javite se na vrijeme.",
  "Vidimo se!"
].join("\n");

type PlanOption = {
  id: string;
  name: string;
  productType: "APPOINTMENT_RECEPTIONIST" | "RESTAURANT_RECEPTIONIST" | "INTAKE_RECEPTIONIST" | "WHATSAPP_SUPPORT";
  includedMinutes: number;
  monthlyPriceCents: number;
  smsRemindersEnabled: boolean;
};

export default async function NewClientPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string; phone?: string; preset?: string }>;
}) {
  await requireAdminPermission("CLIENTS");
  const params = await searchParams;
  const preset = CLIENT_PRESETS.find((item) => item.id === params.preset) || null;
  const { prisma } = await import("@/lib/db");
  const plans = await prisma.plan.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { monthlyPriceCents: "asc" }]
  });

  return (
    <div className="grid gap-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">Novi klijent</h1>
          <p className="text-sm text-slate-500">Dodaj AI recepcionara za novi biznis.</p>
        </div>
        <Link href="/clients" className="text-sm font-medium text-slate-600 hover:text-slate-950">
          Natrag
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Brzi demo predlošci</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {CLIENT_PRESETS.map((item) => (
            <Link
              key={item.id}
              href={`/clients/new?preset=${item.id}`}
              className={`rounded-md border p-4 transition hover:-translate-y-0.5 hover:border-blue-300 hover:bg-blue-50/50 ${
                preset?.id === item.id ? "border-blue-300 bg-blue-50" : "border-slate-200 bg-white"
              }`}
            >
              <div className="font-semibold text-slate-950">{item.label}</div>
              <p className="mt-1 text-sm leading-6 text-slate-500">{item.description}</p>
            </Link>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Osnovni podaci</CardTitle>
        </CardHeader>
        <CardContent>
          {params.error === "phone_exists" ? (
            <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              Klijent s brojem {params.phone || "koji ste unijeli"} već postoji. Otvorite postojećeg klijenta ili unesite drugi broj.
            </div>
          ) : null}
          <form action={createClientAction} className="grid gap-4">
            <ClientFields plans={plans} preset={preset} />
            <Button type="submit" className="w-fit">Spremi klijenta</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function ClientFields({ plans, preset }: { plans: PlanOption[]; preset: ClientPreset | null }) {
  const productType = preset?.productType || "APPOINTMENT_RECEPTIONIST";

  return (
    <div className="grid gap-4">
      {preset ? <input type="hidden" name="presetId" value={preset.id} /> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Naziv biznisa" name="businessName" defaultValue={preset?.businessName || ""} required />
        <Field label="Telefonski broj" name="phoneNumber" placeholder="12025550123" required />
      </div>
      <PlanSmsFields
        plans={plans}
        defaultProductType={productType}
        defaultPlanId={plans.find((plan) => plan.productType === productType)?.id || ""}
        smsRemindersEnabled={false}
        smsReminderMessageTemplate={DEFAULT_SMS_REMINDER_TEMPLATE}
        smsReminderSender=""
      />
      <Field label="Infobip WebSocket endpoint config ID" name="infobipWebsocketEndpointConfigId" placeholder="6a141cc95f3cbc55c1585f94" />
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Glas" name="voice" defaultValue={preset?.voice || "cedar"} />
        <Field label="Pozdrav" name="greetingMessage" defaultValue={preset?.greetingMessage || ""} placeholder="Dobar dan, izvolite." />
      </div>
      <TimezoneSelect defaultValue={DEFAULT_TIMEZONE} />
      <TextArea label="Opis firme" name="businessDescription" defaultValue={preset?.businessDescription || ""} rows={3} />
      <TextArea label="System prompt" name="systemPrompt" defaultValue={preset?.systemPrompt || ""} rows={12} />
      {preset ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">
          Nakon spremanja klijenta automatski će se dodati kategorije upita i 24/7 dostupnost za demo pozive.
        </div>
      ) : null}
    </div>
  );
}

function TimezoneSelect({ defaultValue }: { defaultValue: string }) {
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      Vremenska zona
      <select
        name="timezone"
        defaultValue={defaultValue}
        className="h-10 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300"
      >
        {supportedTimezones.map((timezone) => (
          <option key={timezone.value} value={timezone.value}>
            {timezone.label} ({timezone.value})
          </option>
        ))}
      </select>
    </label>
  );
}

function Field(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...inputProps } = props;
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      {label}
      <input className="h-10 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300" {...inputProps} />
    </label>
  );
}

function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const { label, ...textareaProps } = props;
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      {label}
      <textarea className="rounded-md border border-slate-200 px-3 py-2 outline-none focus:ring-2 focus:ring-slate-300" {...textareaProps} />
    </label>
  );
}
