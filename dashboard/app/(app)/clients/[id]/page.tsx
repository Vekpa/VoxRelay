import Link from "next/link";
import { notFound } from "next/navigation";
import {
  createAvailabilityRuleAction,
  createBlockedTimeAction,
  createServiceAction,
  deleteAvailabilityRuleAction,
  deleteBlockedTimeAction,
  deleteClientAction,
  deleteServiceAction,
  updateAvailabilityRuleAction,
  updateBlockedTimeAction,
  updateClientAction,
  updateClientUserAction,
  updateServiceAction
} from "../actions";
import { ConfirmActionForm } from "../ConfirmActionForm";
import { ClientWebSocketUrl } from "../ClientWebSocketUrl";
import { DeleteClientForm } from "../DeleteClientForm";
import { PlanSmsFields } from "../PlanSmsFields";
import { Button } from "@/components/ui/button";
import { buttonClassName } from "@/components/ui/button-variants";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DEFAULT_TIMEZONE, dateTimePartsInTimezone, supportedTimezones } from "@/lib/timezones";
import { requireAdminPermission } from "@/lib/permissions";

export const dynamic = "force-dynamic";

const DEFAULT_SMS_REMINDER_TEMPLATE = [
  "Podsjetnik za termin",
  "{businessName}",
  "Sutra u {time}",
  "{serviceLine}",
  "{customerLine}",
  "Ako ne mozete doci, molimo javite se na vrijeme.",
  "Vidimo se!"
].join("\n");

export default async function ClientEditPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ newUsername?: string; newPassword?: string }>;
}) {
  await requireAdminPermission("CLIENTS");
  const { id } = await params;
  const query = await searchParams;
  const { prisma } = await import("@/lib/db");
  const [client, plans] = await Promise.all([
    prisma.client.findUnique({
      where: { id },
      include: {
        plan: true,
        services: {
          orderBy: { name: "asc" }
        },
        availabilityRules: {
          orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }]
        },
        blockedTimes: {
          orderBy: { startsAt: "asc" }
        },
        restaurantSettings: true,
        diningAreas: {
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }]
        },
        users: {
          where: { role: "CLIENT" },
          orderBy: { createdAt: "asc" }
        },
        _count: {
          select: {
            calls: true,
            appointments: true,
            restaurantTables: true,
            restaurantReservations: true,
            guestConversations: true,
            guestKnowledgeItems: true
          }
        }
      }
    }),
    prisma.plan.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { monthlyPriceCents: "asc" }]
    })
  ]);

  if (!client) notFound();

  const updateClient = updateClientAction.bind(null, client.id);
  const deleteClient = deleteClientAction.bind(null, client.id);
  const createService = createServiceAction.bind(null, client.id);
  const updateClientUser = updateClientUserAction.bind(null, client.id);
  const clientUser = client.users[0] || null;
  const checklist = clientSetupChecklist(client);
  const checklistDone = checklist.filter((item) => item.complete).length;
  const checklistPercent = Math.round((checklistDone / checklist.length) * 100);
  const statusMeta = clientStatusMeta(client.status);
  const clientWebSocketUrl = buildClientWebSocketUrl(client.id);

  return (
    <div className="grid gap-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">{client.businessName}</h1>
          <p className="text-sm text-slate-500">
            {client.productType === "RESTAURANT_RECEPTIONIST"
              ? "Uredi restoranski AI recepcionar, prostor i rezervacije."
              : client.productType === "INTAKE_RECEPTIONIST"
                ? "Uredi AI zaprimanje poziva, kategorije upita i inbox za osoblje."
                : client.productType === "WHATSAPP_SUPPORT"
                  ? "Uredi WhatsApp AI support, bazu znanja i automatsko odgovaranje."
                : "Uredi AI recepcionara i njegove usluge."}
          </p>
        </div>
        <Link href="/clients" className="text-sm font-medium text-slate-600 hover:text-slate-950">
          Natrag
        </Link>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Onboarding checklist</CardTitle>
              <p className="mt-1 text-sm text-slate-500">Interni pregled spremnosti prije aktivacije klijenta.</p>
            </div>
            <span className={`rounded-full px-2 py-1 text-xs font-semibold ${statusMeta.className}`}>
              {statusMeta.label}
            </span>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-2 rounded-md border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-slate-950">Spremnost klijenta</div>
                <div className="text-xs text-slate-500">{checklistDone}/{checklist.length} koraka završeno</div>
              </div>
              <div className="text-lg font-bold text-slate-950">{checklistPercent}%</div>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white">
              <div className={`h-full rounded-full ${progressBarClass(checklistPercent)}`} style={{ width: `${checklistPercent}%` }} />
            </div>
            <p className="text-sm text-slate-600">{nextChecklistStep(checklist)}</p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {checklist.map((item) => (
              <div
                key={item.label}
                className={`rounded-md border p-3 ${
                  item.complete ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"
                }`}
              >
                <div className={`text-sm font-semibold ${item.complete ? "text-emerald-900" : "text-amber-900"}`}>
                  {item.complete ? "Spremno" : "Nedostaje"}: {item.label}
                </div>
                <p className={`mt-1 text-sm ${item.complete ? "text-emerald-700" : "text-amber-700"}`}>{item.help}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {query.newUsername && query.newPassword ? (
        <Card>
          <CardHeader>
            <CardTitle>Novi klijentski login</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm">
              <p className="font-semibold text-emerald-950">Spremi ove podatke i pošalji ih klijentu.</p>
              <div className="grid gap-2 md:grid-cols-2">
                <CopyableValue label="Korisničko ime" value={query.newUsername} />
                <CopyableValue label="Lozinka" value={query.newPassword} />
              </div>
              <p className="text-emerald-700">
                Lozinka se prikazuje samo sada. Spremi je i pošalji klijentu sigurnim kanalom.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Konfiguracija klijenta</CardTitle>
        </CardHeader>
        <CardContent>
          {client.productType === "RESTAURANT_RECEPTIONIST" ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-blue-200 bg-blue-50 p-4">
              <div>
                <div className="font-semibold text-blue-950">Restoranski prostor</div>
                <p className="mt-1 text-sm text-blue-700">
                  {client.diningAreas.length} prostorija i {client._count.restaurantTables} aktivnih stolova.
                </p>
              </div>
              <Link href={`/clients/${client.id}/floor-plan`} className={buttonClassName()}>
                Otvori editor tlocrta
              </Link>
            </div>
          ) : null}
          {client.productType === "INTAKE_RECEPTIONIST" ? (
            <div className="mb-4 rounded-md border border-blue-200 bg-blue-50 p-4">
              <div className="font-semibold text-blue-950">Zaprimanje upita</div>
              <p className="mt-1 text-sm leading-6 text-blue-700">
                Ovaj klijent koristi AI kao pametnu sekretaricu: AI zaprima usmenu poruku, sprema sažetak u inbox i ne potvrđuje termine automatski.
              </p>
            </div>
          ) : null}
          {client.productType === "WHATSAPP_SUPPORT" ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 p-4">
              <div>
                <div className="font-semibold text-emerald-950">WhatsApp AI support</div>
                <p className="mt-1 text-sm leading-6 text-emerald-700">
                  Ovaj klijent koristi poseban WhatsApp dashboard za autopilot, ručni review, razgovore i bazu znanja.
                </p>
              </div>
              <Link href="/client/whatsapp" className={buttonClassName()}>
                Otvori support dashboard
              </Link>
            </div>
          ) : null}
          <form action={updateClient} className="grid gap-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Naziv biznisa" name="businessName" defaultValue={client.businessName} required />
              <Field label="Telefonski broj" name="phoneNumber" defaultValue={client.phoneNumber} required />
            </div>
            <PlanSmsFields
              key={`${client.id}-${client.planId || "no-plan"}`}
              plans={plans}
              defaultProductType={client.productType}
              defaultPlanId={client.planId || ""}
              smsRemindersEnabled={client.smsRemindersEnabled}
              smsReminderMessageTemplate={client.smsReminderMessageTemplate || DEFAULT_SMS_REMINDER_TEMPLATE}
              smsReminderSender={client.smsReminderSender || defaultSmsSender(client.businessName)}
            />
            <label className="grid gap-2 text-sm font-medium text-slate-700">
              Status klijenta
              <select
                name="status"
                defaultValue={client.status}
                className="h-10 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300"
              >
                <option value="SETUP">U pripremi</option>
                <option value="READY_FOR_TEST">Spreman za test</option>
                <option value="PILOT_ACTIVE">Pilot aktivan</option>
                <option value="ACTIVE">Aktivan klijent</option>
                <option value="PAUSED">Pauziran</option>
              </select>
            </label>
            <Field
              label="Infobip WebSocket endpoint config ID"
              name="infobipWebsocketEndpointConfigId"
              defaultValue={client.infobipWebsocketEndpointConfigId || ""}
              placeholder="6a141cc95f3cbc55c1585f94"
            />
            <ClientWebSocketUrl url={clientWebSocketUrl} />
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Glas" name="voice" defaultValue={client.voice} />
              <Field label="Pozdrav" name="greetingMessage" defaultValue={client.greetingMessage || ""} />
            </div>
            <TimezoneSelect defaultValue={client.timezone || DEFAULT_TIMEZONE} />
            <fieldset disabled className="hidden">
              <div>
                <div className="text-sm font-semibold text-slate-950">SMS podsjetnici termina</div>
                <p className="mt-1 text-sm text-slate-500">
                  Worker jednom dnevno šalje SMS za potvrđene termine koji su sutra po vremenskoj zoni klijenta.
                </p>
                {!client.plan?.smsRemindersEnabled ? (
                  <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
                    SMS podsjetnici nisu uključeni u trenutni paket. Promijeni paket na Pro/Premium ili uključi tu opciju u Paketi.
                  </p>
                ) : null}
              </div>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  name="smsRemindersEnabled"
                  type="checkbox"
                  defaultChecked={client.plan?.smsRemindersEnabled ? client.smsRemindersEnabled : false}
                  disabled={!client.plan?.smsRemindersEnabled}
                />
                Uključi SMS podsjetnike za ovog klijenta
              </label>
              <TextArea
                label="SMS poruka podsjetnika"
                name="smsReminderMessageTemplate"
                defaultValue={client.smsReminderMessageTemplate || DEFAULT_SMS_REMINDER_TEMPLATE}
                rows={4}
              />
              <Field
                label="SMS sender"
                name="smsReminderSender"
                defaultValue={client.smsReminderSender || defaultSmsSender(client.businessName)}
                maxLength={11}
                placeholder="Automatski iz naziva biznisa"
              />
              <p className="text-xs text-slate-500">
                Sender je naziv koji korisnik vidi kao pošiljatelja SMS-a. Dostupne oznake u poruci: {"{businessName}"}, {"{time}"}, {"{serviceName}"}, {"{customerName}"}, {"{serviceLine}"}, {"{customerLine}"}.
              </p>
            </fieldset>
            <TextArea label="Opis firme" name="businessDescription" defaultValue={client.businessDescription || ""} rows={3} />
            <TextArea label="System prompt" name="systemPrompt" defaultValue={client.systemPrompt} rows={10} required />
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input name="isActive" type="checkbox" defaultChecked={client.isActive} />
              Aktivan klijent
            </label>
            <Button type="submit" className="w-fit">Spremi promjene</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Klijentski pristup</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={updateClientUser} className="grid gap-4">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Korisničko ime" name="username" defaultValue={clientUser?.username || ""} required />
              <ReadOnlyValue
                label="Lozinka"
                value={clientUser ? "Skrivena zbog sigurnosti" : "Kreirat će se nakon spremanja pristupa"}
              />
            </div>
            <Field
              label="Resetiraj lozinku"
              name="newPassword"
              type="text"
              placeholder="Upiši novu lozinku ili ostavi prazno"
            />
            <p className="text-sm text-slate-500">
              Lozinke se spremaju samo kao hash i ne mogu se ponovno pročitati. Nakon kreiranja ili resetiranja prikazat će se samo jednom na vrhu stranice.
            </p>
            <Button type="submit" className="w-fit">Spremi pristup</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Usluge</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          <form action={createService} className="grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-4">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_110px_110px]">
              <Field label="Nova usluga" name="name" placeholder="Sisanje" required />
              <Field label="Trajanje" name="durationMinutes" type="number" min={1} defaultValue={30} required />
              <Field label="Cijena EUR" name="price" placeholder="25" />
            </div>
            <TextArea label="Opis" name="description" rows={2} />
            <Button type="submit" className="w-fit">Dodaj uslugu</Button>
          </form>

          <div className="grid gap-3">
            {client.services.map((service: any) => {
              const updateService = updateServiceAction.bind(null, service.id, client.id);
              const deleteService = deleteServiceAction.bind(null, service.id, client.id);
              return (
                <div key={service.id} className="grid gap-3 rounded-md border border-slate-200 p-4">
                  <form action={updateService} className="grid gap-3">
                    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_110px_110px]">
                      <Field label="Naziv" name="name" defaultValue={service.name} required />
                      <Field label="Trajanje" name="durationMinutes" type="number" min={1} defaultValue={service.durationMinutes} required />
                      <Field label="Cijena EUR" name="price" defaultValue={service.priceCents ? (service.priceCents / 100).toString() : ""} />
                    </div>
                    <TextArea label="Opis" name="description" defaultValue={service.description || ""} rows={2} />
                    <div className="flex items-center justify-between gap-3">
                      <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                        <input name="isActive" type="checkbox" defaultChecked={service.isActive} />
                        Aktivna usluga
                      </label>
                      <Button type="submit" variant="outline">Spremi uslugu</Button>
                    </div>
                  </form>
                  <div className="flex justify-end border-t border-slate-100 pt-3">
                    <ConfirmActionForm
                      action={deleteService}
                      confirmMessage={`Obrisati uslugu "${service.name}"?`}
                      label="Obriši uslugu"
                      variant="destructive"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Radno vrijeme</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          <form action={createAvailabilityRuleAction.bind(null, client.id)} className="grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-4">
            <div className="grid gap-3 md:grid-cols-[1fr_140px_140px]">
              <SelectDay label="Dan" name="dayOfWeek" />
              <TimeSelect label="Od" name="startTime" defaultValue="09:00" />
              <TimeSelect label="Do" name="endTime" defaultValue="17:00" />
            </div>
            <Button type="submit" className="w-fit">Dodaj radno vrijeme</Button>
          </form>

          <div className="grid gap-3">
            {client.availabilityRules.map((rule: any) => {
              const updateRule = updateAvailabilityRuleAction.bind(null, rule.id, client.id);
              const deleteRule = deleteAvailabilityRuleAction.bind(null, rule.id, client.id);
              return (
                <div key={rule.id} className="grid gap-3 rounded-md border border-slate-200 p-4">
                  <form action={updateRule} className="grid gap-3">
                    <div className="grid gap-3 md:grid-cols-[1fr_140px_140px]">
                      <SelectDay label="Dan" name="dayOfWeek" defaultValue={String(rule.dayOfWeek)} />
                      <TimeSelect label="Od" name="startTime" defaultValue={rule.startTime} />
                      <TimeSelect label="Do" name="endTime" defaultValue={rule.endTime} />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                        <input name="isActive" type="checkbox" defaultChecked={rule.isActive} />
                        Aktivno radno vrijeme
                      </label>
                      <Button type="submit" variant="outline">Spremi radno vrijeme</Button>
                    </div>
                  </form>
                  <div className="flex justify-end border-t border-slate-100 pt-3">
                    <ConfirmActionForm
                      action={deleteRule}
                      confirmMessage="Obrisati ovo radno vrijeme?"
                      label="Obriši radno vrijeme"
                      variant="destructive"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Blokirano vrijeme</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          <form action={createBlockedTimeAction.bind(null, client.id)} className="grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-4">
            <div className="grid gap-3 md:grid-cols-[190px_190px_1fr]">
              <DateTimeFields label="Početak" field="startsAt" timezone={client.timezone || DEFAULT_TIMEZONE} />
              <DateTimeFields label="Kraj" field="endsAt" timezone={client.timezone || DEFAULT_TIMEZONE} />
              <Field label="Razlog" name="reason" placeholder="Pauza, godišnji, privatni termin..." />
            </div>
            <Button type="submit" className="w-fit">Dodaj blokadu</Button>
          </form>

          <div className="grid gap-3">
            {client.blockedTimes.map((blockedTime: any) => {
              const updateBlockedTime = updateBlockedTimeAction.bind(null, blockedTime.id, client.id);
              const deleteBlockedTime = deleteBlockedTimeAction.bind(null, blockedTime.id, client.id);
              return (
                <div key={blockedTime.id} className="grid gap-3 rounded-md border border-slate-200 p-4">
                  <form action={updateBlockedTime} className="grid gap-3">
                    <div className="grid gap-3 md:grid-cols-[190px_190px_1fr]">
                      <DateTimeFields label="Početak" field="startsAt" value={blockedTime.startsAt} timezone={client.timezone || DEFAULT_TIMEZONE} />
                      <DateTimeFields label="Kraj" field="endsAt" value={blockedTime.endsAt} timezone={client.timezone || DEFAULT_TIMEZONE} />
                      <Field label="Razlog" name="reason" defaultValue={blockedTime.reason || ""} />
                    </div>
                    <div className="flex justify-end">
                      <Button type="submit" variant="outline">Spremi blokadu</Button>
                    </div>
                  </form>
                  <div className="flex justify-end border-t border-slate-100 pt-3">
                    <ConfirmActionForm
                      action={deleteBlockedTime}
                      confirmMessage="Obrisati ovo blokirano vrijeme?"
                      label="Obriši blokadu"
                      variant="destructive"
                    />
                  </div>
                </div>
              );
            })}
            {!client.blockedTimes.length ? (
              <p className="text-sm text-slate-500">Nema blokiranih termina.</p>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Opasna zona</CardTitle>
        </CardHeader>
        <CardContent>
          <DeleteClientForm action={deleteClient} businessName={client.businessName} />
        </CardContent>
      </Card>
    </div>
  );
}

function SelectDay({
  label,
  ...selectProps
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      {label}
      <select className="h-10 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300" {...selectProps}>
        <option value="1">Ponedjeljak</option>
        <option value="2">Utorak</option>
        <option value="3">Srijeda</option>
        <option value="4">Četvrtak</option>
        <option value="5">Petak</option>
        <option value="6">Subota</option>
        <option value="7">Nedjelja</option>
      </select>
    </label>
  );
}

function Field(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...inputProps } = props;
  return (
    <label className="grid min-w-0 gap-2 text-sm font-medium text-slate-700">
      {label}
      <input className="h-10 min-w-0 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300" {...inputProps} />
    </label>
  );
}

function ReadOnlyValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid min-w-0 gap-2 text-sm font-medium text-slate-700">
      {label}
      <div className="flex h-10 min-w-0 items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-slate-500">
        {value}
      </div>
    </div>
  );
}

function TimeSelect({ label, name, defaultValue }: { label: string; name: string; defaultValue: string }) {
  return (
    <label className="grid min-w-0 gap-2 text-sm font-medium text-slate-700">
      {label}
      <select
        name={name}
        defaultValue={defaultValue}
        className="h-10 min-w-0 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300"
      >
        {timeOptions().map((time) => (
          <option key={time} value={time}>
            {time}
          </option>
        ))}
      </select>
    </label>
  );
}

function DateTimeFields({ label, field, value, timezone = DEFAULT_TIMEZONE }: { label: string; field: string; value?: Date; timezone?: string }) {
  return (
    <div className="grid min-w-0 gap-2">
      <div className="text-sm font-medium text-slate-700">{label}</div>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_110px]">
        <input
          name={`${field}Date`}
          type="date"
          defaultValue={value ? datePart(value, timezone) : ""}
          required
          className="h-10 min-w-0 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300"
        />
        <select
          name={`${field}Time`}
          defaultValue={value ? timePart(value, timezone) : "09:00"}
          required
          className="h-10 min-w-0 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300"
        >
          {timeOptions().map((time) => (
            <option key={time} value={time}>
              {time}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function timeOptions() {
  const options = [];
  for (let minutes = 0; minutes < 24 * 60; minutes += 15) {
    options.push(`${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`);
  }
  return options;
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

function CopyableValue({ label, value }: { label: string; value: string }) {
  return (
    <label className="grid gap-2 text-sm font-medium text-emerald-900">
      {label}
      <input
        readOnly
        value={value}
        className="h-10 rounded-md border border-emerald-200 bg-white px-3 text-slate-900 outline-none"
      />
    </label>
  );
}

function TimezoneSelect({ defaultValue }: { defaultValue: string }) {
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      Vremenska zona
      <select
        name="timezone"
        defaultValue={defaultValue || DEFAULT_TIMEZONE}
        className="h-10 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300"
      >
        {supportedTimezones.map((timezone) => (
          <option key={timezone.value} value={timezone.value}>
            {timezone.label} ({timezone.value})
          </option>
        ))}
      </select>
      <span className="text-xs font-normal text-slate-500">
        AI, dostupnost i ručni termini računaju se prema ovoj vremenskoj zoni.
      </span>
    </label>
  );
}

function ProductTypeSelect({ defaultValue }: { defaultValue: string }) {
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      Proizvod
      <select
        name="productType"
        defaultValue={defaultValue}
        className="h-10 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300"
      >
        <option value="APPOINTMENT_RECEPTIONIST">AI recepcionar za termine</option>
        <option value="RESTAURANT_RECEPTIONIST">AI recepcionar za restorane</option>
        <option value="INTAKE_RECEPTIONIST">AI zaprimanje upita</option>
        <option value="WHATSAPP_SUPPORT">WhatsApp AI support</option>
      </select>
      <span className="text-xs font-normal text-slate-500">
        Promjena proizvoda ne briše podatke. Restoranske rezervacije i zaprimljeni upiti ostaju odvojeni od običnih termina.
      </span>
    </label>
  );
}

function PlanSelect({
  plans,
  defaultValue
}: {
  plans: Array<{ id: string; name: string; includedMinutes: number; monthlyPriceCents: number }>;
  defaultValue: string;
}) {
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      Paket
      <select
        name="planId"
        defaultValue={defaultValue}
        className="h-10 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300"
      >
        <option value="">Bez paketa</option>
        {plans.map((plan) => (
          <option key={plan.id} value={plan.id}>
            {plan.name} - {plan.includedMinutes} min - {formatEuro(plan.monthlyPriceCents)} EUR/mj
          </option>
        ))}
      </select>
    </label>
  );
}

function datePart(value: Date, timezone = DEFAULT_TIMEZONE) {
  return zonedParts(value, timezone).date;
}

function timePart(value: Date, timezone = DEFAULT_TIMEZONE) {
  return zonedParts(value, timezone).time;
}

function zonedParts(value: Date, timezone = DEFAULT_TIMEZONE) {
  const map = dateTimePartsInTimezone(value, timezone);
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    time: `${map.hour}:${map.minute}`
  };
}

function clientSetupChecklist(client: any) {
  const isRestaurant = client.productType === "RESTAURANT_RECEPTIONIST";
  const isIntake = client.productType === "INTAKE_RECEPTIONIST";
  const isWhatsAppSupport = client.productType === "WHATSAPP_SUPPORT";

  return [
    {
      label: "Klijent kreiran",
      complete: Boolean(client.id),
      help: "Klijent postoji u bazi."
    },
    {
      label: "Telefonski broj",
      complete: Boolean(client.phoneNumber),
      help: client.phoneNumber ? client.phoneNumber : "Dodaj Infobip broj klijenta bez razmaka i plusa."
    },
    {
      label: "Prompt",
      complete: Boolean(client.systemPrompt?.trim()),
      help: client.systemPrompt?.trim() ? "AI ima upute za razgovor." : "Dodaj system prompt za ovog recepcionara."
    },
    {
      label: "Glas",
      complete: isWhatsAppSupport || Boolean(client.voice?.trim()),
      help: isWhatsAppSupport ? "WhatsApp support ne koristi glas." : client.voice?.trim() ? client.voice : "Odaberi glas, npr. cedar."
    },
    {
      label: "Infobip WebSocket config",
      complete: isWhatsAppSupport || Boolean(client.infobipWebsocketEndpointConfigId?.trim()),
      help: isWhatsAppSupport
        ? "WhatsApp support koristi Infobip WhatsApp sender i webhook, ne voice WebSocket."
        : client.infobipWebsocketEndpointConfigId?.trim()
        ? client.infobipWebsocketEndpointConfigId
        : "Dodaj Infobip WebSocket endpoint config ID."
    },
    {
      label: "WebSocket URL spreman",
      complete: Boolean(client.id),
      help: isWhatsAppSupport ? "WhatsApp support koristi Infobip inbound webhook." : "URL za kopiranje prikazan je u konfiguraciji klijenta."
    },
    {
      label: "Klijentski pristup",
      complete: client.users.some((user: any) => user.role === "CLIENT"),
      help: client.users.some((user: any) => user.role === "CLIENT")
        ? client.users.find((user: any) => user.role === "CLIENT")?.username
        : "Kreiraj pristup za klijenta."
    },
    isWhatsAppSupport
      ? {
          label: "Baza znanja",
          complete: client._count?.guestKnowledgeItems > 0,
          help: client._count?.guestKnowledgeItems > 0
            ? `${client._count.guestKnowledgeItems} zapisa u bazi znanja`
            : "Dodaj pravila ili uvezi stare WhatsApp chatove."
        }
      : isRestaurant
      ? {
          label: "Postavke restorana",
          complete: Boolean(client.restaurantSettings),
          help: client.restaurantSettings
            ? "Pravila rezervacija restorana su kreirana."
            : "Kreiraj osnovne postavke restorana."
        }
      : {
          label: isIntake ? "Kategorije upita" : "Usluge",
          complete: client.services.some((service: any) => service.isActive),
          help: client.services.some((service: any) => service.isActive)
            ? `${client.services.filter((service: any) => service.isActive).length} aktivnih ${isIntake ? "kategorija" : "usluga"}`
            : isIntake ? "Dodaj barem jednu kategoriju upita." : "Dodaj barem jednu aktivnu uslugu."
        },
    ...(isRestaurant
      ? [{
          label: "Prostor i stolovi",
          complete: client._count?.restaurantTables > 0,
          help: client._count?.restaurantTables > 0
            ? `${client._count.restaurantTables} stolova postavljeno`
            : `${client.diningAreas.length} prostorija, ali stolovi još nisu postavljeni.`
        }]
      : []),
    {
      label: "Radno vrijeme",
      complete: isWhatsAppSupport || client.availabilityRules.some((rule: any) => rule.isActive),
      help: isWhatsAppSupport
        ? "Nije potrebno za WhatsApp AI support."
        : client.availabilityRules.some((rule: any) => rule.isActive)
        ? `${client.availabilityRules.filter((rule: any) => rule.isActive).length} aktivnih pravila`
        : "Dodaj barem jedno aktivno radno vrijeme."
    },
    {
      label: isWhatsAppSupport ? "Test WhatsApp razgovor" : "Test poziv",
      complete: isWhatsAppSupport ? client._count?.guestConversations > 0 : client._count?.calls > 0,
      help: isWhatsAppSupport
        ? client._count?.guestConversations > 0
          ? `${client._count.guestConversations} WhatsApp razgovor(a) zabilježeno`
          : "Pošalji test WhatsApp poruku na sender broj ovog klijenta."
        : client._count?.calls > 0
          ? `${client._count.calls} poziv(a) zabilježeno`
          : "Napravi test poziv na Infobip broj ovog klijenta."
    },
    ...(isIntake || isWhatsAppSupport
      ? []
      : [isRestaurant
      ? {
          label: "Test rezervacija",
          complete: client._count?.restaurantReservations > 0,
          help: client._count?.restaurantReservations > 0
            ? `${client._count.restaurantReservations} rezervacija kreirano`
            : "Kreiraj barem jednu restoransku rezervaciju."
        }
      : {
      label: "Test termin",
      complete: client._count?.appointments > 0,
      help: client._count?.appointments > 0
        ? `${client._count.appointments} termin(a) kreirano`
        : "Kreiraj barem jedan termin ručno ili preko AI poziva."
    }]
    )
  ];
}

function nextChecklistStep(checklist: Array<{ complete: boolean; label: string }>) {
  const next = checklist.find((item) => !item.complete);
  if (!next) return "Svi osnovni koraci su spremni. Klijent može ići u aktivan status.";
  return `Sljedeće: ${next.label}.`;
}

function progressBarClass(percent: number) {
  if (percent >= 100) return "bg-emerald-500";
  if (percent >= 65) return "bg-blue-500";
  if (percent >= 35) return "bg-amber-500";
  return "bg-red-500";
}

function clientStatusMeta(status: string) {
  const labels: Record<string, { label: string; className: string }> = {
    SETUP: { label: "U pripremi", className: "bg-amber-50 text-amber-700" },
    READY_FOR_TEST: { label: "Spreman za test", className: "bg-blue-50 text-blue-700" },
    PILOT_ACTIVE: { label: "Pilot aktivan", className: "bg-violet-50 text-violet-700" },
    ACTIVE: { label: "Aktivan klijent", className: "bg-emerald-50 text-emerald-700" },
    PAUSED: { label: "Pauziran", className: "bg-slate-100 text-slate-700" }
  };
  return labels[status] || { label: status, className: "bg-slate-100 text-slate-700" };
}

function buildClientWebSocketUrl(clientId: string) {
  const baseUrl = (
    process.env.INFOBIP_WS_BASE_URL || "wss://api.voxrelay.example/ws/infobip"
  ).replace(/\/+$/, "");
  const separator = baseUrl.includes("?") ? "&" : "?";
  return `${baseUrl}${separator}clientId=${encodeURIComponent(clientId)}`;
}

function defaultSmsSender(businessName: string) {
  const normalized = businessName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/gi, "");

  return (normalized || "VoxRelay").slice(0, 11);
}

function formatEuro(cents: number) {
  return (cents / 100).toFixed(0);
}
