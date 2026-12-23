import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmSubmitButton } from "@/components/ConfirmSubmitButton";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import {
  createClientAvailabilityRuleAction,
  createClientBlockedTimeAction,
  deleteClientAvailabilityRuleAction,
  deleteClientBlockedTimeAction,
  updateClientAvailabilityRuleAction,
  updateClientBlockedTimeAction
} from "./actions";

export const dynamic = "force-dynamic";

const dayNames: Record<number, string> = {
  1: "Ponedjeljak",
  2: "Utorak",
  3: "Srijeda",
  4: "Četvrtak",
  5: "Petak",
  6: "Subota",
  7: "Nedjelja"
};

export default async function ClientAvailabilityPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string; saved?: string; deleted?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "CLIENT") redirect("/overview");
  if (!session.clientId) redirect("/login");

  const params = await searchParams;
  const [rules, blockedTimes] = await Promise.all([
    prisma.availabilityRule.findMany({
      where: { clientId: session.clientId },
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }]
    }),
    prisma.blockedTime.findMany({
      where: { clientId: session.clientId },
      orderBy: { startsAt: "asc" }
    })
  ]);

  const activeRules = rules.filter((rule) => rule.isActive);

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Dostupnost"
        title="Radno vrijeme"
        description="Odredite kada AI smije nuditi termine i kada ste privremeno nedostupni."
      />

      <Feedback error={params.error} saved={params.saved} deleted={params.deleted} />

      <div className="grid gap-3 md:grid-cols-3">
        <MetricCard label="Aktivna pravila" value={activeRules.length} tone="green" />
        <MetricCard label="Ukupno pravila" value={rules.length} tone="blue" />
        <MetricCard label="Blokade" value={blockedTimes.length} tone={blockedTimes.length ? "amber" : "default"} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Dodaj radno vrijeme</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={createClientAvailabilityRuleAction} className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-4">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_140px_140px]">
              <SelectDay label="Dan" name="dayOfWeek" />
              <TimeSelect label="Od" name="startTime" defaultValue="09:00" />
              <TimeSelect label="Do" name="endTime" defaultValue="17:00" />
            </div>
            <Button type="submit" className="w-fit">Dodaj radno vrijeme</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Postojeće radno vrijeme</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {rules.map((rule) => {
            const updateRule = updateClientAvailabilityRuleAction.bind(null, rule.id);
            const deleteRule = deleteClientAvailabilityRuleAction.bind(null, rule.id);
            return (
              <div key={rule.id} className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/40">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-950">{dayNames[rule.dayOfWeek]}</div>
                    <div className="mt-1 text-sm text-slate-500">{rule.startTime} - {rule.endTime}</div>
                  </div>
                  <StatusBadge tone={rule.isActive ? "green" : "slate"}>
                    {rule.isActive ? "Aktivno" : "Neaktivno"}
                  </StatusBadge>
                </div>

                <form action={updateRule} className="grid gap-3">
                  <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_140px_140px]">
                    <SelectDay label="Dan" name="dayOfWeek" defaultValue={String(rule.dayOfWeek)} />
                    <TimeSelect label="Od" name="startTime" defaultValue={rule.startTime} />
                    <TimeSelect label="Do" name="endTime" defaultValue={rule.endTime} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                      <input name="isActive" type="checkbox" defaultChecked={rule.isActive} />
                      AI smije nuditi termine u ovom vremenu
                    </label>
                    <Button type="submit" variant="outline">Spremi radno vrijeme</Button>
                  </div>
                </form>
                <form action={deleteRule} className="flex justify-end border-t border-slate-100 pt-3">
                  <ConfirmSubmitButton message="Jeste li sigurni da želite obrisati ovo radno vrijeme?">
                    Obriši radno vrijeme
                  </ConfirmSubmitButton>
                </form>
              </div>
            );
          })}

          {!rules.length ? (
            <EmptyState title="Još nema radnog vremena" description="Dodajte barem jedno pravilo kako bi AI znao kada smije nuditi termine." />
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Dodaj blokadu</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={createClientBlockedTimeAction} className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-4">
            <div className="grid gap-3 md:grid-cols-[280px_280px_minmax(0,1fr)]">
              <DateTimeFields label="Početak" field="startsAt" />
              <DateTimeFields label="Kraj" field="endsAt" />
              <Field label="Razlog" name="reason" placeholder="Pauza, godišnji, privatni termin..." />
            </div>
            <Button type="submit" className="w-fit">Dodaj blokadu</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Blokirana vremena</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {blockedTimes.map((blockedTime) => {
            const updateBlockedTime = updateClientBlockedTimeAction.bind(null, blockedTime.id);
            const deleteBlockedTime = deleteClientBlockedTimeAction.bind(null, blockedTime.id);
            return (
              <div key={blockedTime.id} className="grid gap-3 rounded-lg border border-orange-100 bg-orange-50/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-950">{blockedTime.reason || "Blokirano vrijeme"}</div>
                    <div className="mt-1 text-sm text-slate-600">
                      {formatDateTime(blockedTime.startsAt)} - {formatDateTime(blockedTime.endsAt)}
                    </div>
                  </div>
                  <StatusBadge tone="amber">AI ne nudi termine</StatusBadge>
                </div>
                <form action={updateBlockedTime} className="grid gap-3">
                  <div className="grid gap-3 md:grid-cols-[280px_280px_minmax(0,1fr)]">
                    <DateTimeFields label="Početak" field="startsAt" value={blockedTime.startsAt} />
                    <DateTimeFields label="Kraj" field="endsAt" value={blockedTime.endsAt} />
                    <Field label="Razlog" name="reason" defaultValue={blockedTime.reason || ""} />
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" variant="outline">Spremi blokadu</Button>
                  </div>
                </form>
                <form action={deleteBlockedTime} className="flex justify-end border-t border-orange-100 pt-3">
                  <ConfirmSubmitButton message="Jeste li sigurni da želite obrisati ovu blokadu?">
                    Obriši blokadu
                  </ConfirmSubmitButton>
                </form>
              </div>
            );
          })}

          {!blockedTimes.length ? (
            <EmptyState title="Nema blokiranih vremena" description="Blokade dodajete samo za iznimke poput godišnjeg, pauze ili privatnog termina." />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function Feedback({ error, saved, deleted }: { error?: string; saved?: string; deleted?: string }) {
  if (error === "invalid_working_hours") return <Banner tone="red">Vrijeme “Od” mora biti prije vremena “Do”.</Banner>;
  if (error === "invalid_blocked_time") return <Banner tone="red">Kraj blokade mora biti nakon početka blokade.</Banner>;
  if (saved) return <Banner tone="green">Promjene su spremljene.</Banner>;
  if (deleted) return <Banner tone="green">Stavka je obrisana.</Banner>;
  return null;
}

function Banner({ tone, children }: { tone: "green" | "red"; children: React.ReactNode }) {
  const className = tone === "green"
    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : "border-red-200 bg-red-50 text-red-700";
  return <div className={`rounded-md border p-3 text-sm ${className}`}>{children}</div>;
}

function SelectDay({
  label,
  ...selectProps
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className="grid min-w-0 gap-2 text-sm font-medium text-slate-700">
      {label}
      <select className="h-10 min-w-0 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200" {...selectProps}>
        {Object.entries(dayNames).map(([value, name]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

function Field(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...inputProps } = props;
  return (
    <label className="grid min-w-0 gap-2 text-sm font-medium text-slate-700">
      {label}
      <input className="h-10 min-w-0 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200" {...inputProps} />
    </label>
  );
}

function TimeSelect({ label, name, defaultValue }: { label: string; name: string; defaultValue: string }) {
  return (
    <label className="grid min-w-0 gap-2 text-sm font-medium text-slate-700">
      {label}
      <select
        name={name}
        defaultValue={defaultValue}
        className="h-10 min-w-0 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200"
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

function DateTimeFields({ label, field, value }: { label: string; field: string; value?: Date }) {
  return (
    <div className="grid min-w-0 gap-2">
      <div className="text-sm font-medium text-slate-700">{label}</div>
      <div className="grid gap-2 sm:grid-cols-[170px_110px]">
        <input
          name={`${field}Date`}
          type="date"
          defaultValue={value ? datePart(value) : ""}
          required
          lang="hr-HR"
          className="h-10 min-w-[170px] rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200"
        />
        <select
          name={`${field}Time`}
          defaultValue={value ? timePart(value) : "09:00"}
          required
          className="h-10 min-w-0 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200"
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

function datePart(value: Date) {
  return toZagrebParts(value).date;
}

function timePart(value: Date) {
  return toZagrebParts(value).time;
}

function toZagrebParts(value: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Zagreb",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(value);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    day: map.day,
    month: map.month,
    year: map.year,
    date: `${map.year}-${map.month}-${map.day}`,
    time: `${map.hour}:${map.minute}`
  };
}
