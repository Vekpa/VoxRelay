import { prisma } from "@/lib/db";
import { requireAdminPermission } from "@/lib/permissions";
import { formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmSubmitButton } from "@/components/ConfirmSubmitButton";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { CopyField } from "./CopyField";
import {
  deleteLeadAction,
  runLeadResearchAction,
  sendLeadSmsAction,
  sendManualLeadSmsAction,
  updateLeadAction
} from "./actions";

export const dynamic = "force-dynamic";

type SearchParams = {
  status?: string;
  niche?: string;
  result?: string;
  error?: string;
  created?: string;
  skipped?: string;
};

const DEFAULT_MANUAL_SMS =
  "Pozdrav, ovdje podrška iz VoxRelay. Imam kratak demo AI recepcionara koji se javlja na pozive i sprema upite/termine u dashboard. Mogu vam poslati video primjer?";

export default async function LeadsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAdminPermission("LEADS");
  const params = await searchParams;
  const status = params.status || "";
  const niche = params.niche || "";

  const [leads, stats] = await Promise.all([
    prisma.lead.findMany({
      take: 150,
      where: {
        ...(status ? { status: status as any } : {}),
        ...(niche ? { niche } : {})
      },
      orderBy: [{ doNotContact: "asc" }, { leadScore: "desc" }, { createdAt: "desc" }]
    }),
    prisma.lead.groupBy({
      by: ["status"],
      _count: { _all: true }
    })
  ]);

  const statMap = Object.fromEntries(stats.map((item) => [item.status, item._count._all]));

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Prodaja"
        title="Leadovi"
        description="Pronađi firme, spremi javne kontakte i pripremi ručne poruke za mail ili mobitel."
      />

      <div className="grid gap-3 md:grid-cols-5">
        <MetricCard label="Novi" value={statMap.NEW || 0} tone="blue" />
        <MetricCard label="Kontaktirani" value={statMap.CONTACTED || 0} />
        <MetricCard label="Kvalificirani" value={statMap.QUALIFIED || 0} tone="green" />
        <MetricCard label="Dobiveni" value={statMap.WON || 0} tone={(statMap.WON || 0) ? "green" : "default"} />
        <MetricCard label="Izgubljeni" value={statMap.LOST || 0} tone={(statMap.LOST || 0) ? "red" : "default"} />
      </div>

      {params.result ? <ResultBanner result={params.result} created={params.created} skipped={params.skipped} /> : null}
      {params.error ? <Banner tone="red">{leadErrorMessage(params.error)}</Banner> : null}

      <Card>
        <CardHeader>
          <CardTitle>Pronađi nove leadove</CardTitle>
          <p className="text-sm text-slate-500">
            Koristi Google Places i javno dostupne kontakt stranice. Nakon pretrage ručno provjeri svaki lead prije slanja.
          </p>
        </CardHeader>
        <CardContent>
          <div className="mb-4 rounded-lg border border-blue-100 bg-blue-50 p-4">
            <div className="mb-2 text-sm font-semibold text-blue-950">Brzi preset za strane klinike</div>
            <div className="flex flex-wrap items-center gap-3">
              <form action={runLeadResearchAction}>
                <input type="hidden" name="niche" value="dental" />
                <input type="hidden" name="city" value="Austria" />
                <input type="hidden" name="query" value="" />
                <input type="hidden" name="maxLeads" value="30" />
                <Button type="submit" variant="outline">
                  Austrija dental - 30 leadova
                </Button>
              </form>
              <p className="text-xs leading-5 text-blue-900">
                Koristi njemačke dental pojmove, Google region Austria i generira njemački email za copy-paste.
              </p>
            </div>
          </div>

          <form action={runLeadResearchAction} className="grid gap-3 lg:grid-cols-[170px_170px_1fr_130px_auto]">
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              Niša
              <select name="niche" defaultValue="dental" className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200">
                <option value="dental">Dental</option>
                <option value="clinics">Klinike</option>
                <option value="restaurants">Restorani</option>
                <option value="beauty">Saloni</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              Grad
              <input name="city" defaultValue="Zagreb" className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200" />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              Custom pretraga
              <input
                name="query"
                placeholder="npr. ortodont, poliklinika, frizerski salon..."
                className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200"
              />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              Broj leadova
              <input
                name="maxLeads"
                type="number"
                min="1"
                max="30"
                defaultValue="10"
                className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200"
              />
            </label>
            <Button type="submit" className="self-end">
              Pokreni
            </Button>
          </form>
          <p className="mt-3 text-xs leading-5 text-slate-500">
            Napomena: sustav ne šalje poruke automatski nakon pretrage. Ti ručno biraš kome šalješ.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Pošalji ručnu SMS poruku</CardTitle>
          <p className="text-sm text-slate-500">
            Za situacije kad želiš sam upisati broj i tekst poruke. Pošiljatelj je tvoj Infobip sender za VoxRelay.
          </p>
        </CardHeader>
        <CardContent>
          <form action={sendManualLeadSmsAction} className="grid gap-3 lg:grid-cols-[220px_1fr_auto]">
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              Broj mobitela
              <input
                name="phone"
                placeholder="npr. +1 202 555 0123"
                className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200"
              />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              Poruka
              <textarea
                name="smsMessage"
                defaultValue={DEFAULT_MANUAL_SMS}
                rows={3}
                className="min-h-24 rounded-md border border-slate-200 bg-white p-3 text-sm leading-6 outline-none focus:ring-2 focus:ring-blue-200"
              />
            </label>
            <Button type="submit" className="self-end">
              Pošalji SMS
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-wrap gap-2 py-4 text-sm">
          <FilterLink label="Svi" href="/leads" active={!status && !niche} />
          <FilterLink label="Novi" href="/leads?status=NEW" active={status === "NEW"} />
          <FilterLink label="Kontaktirani" href="/leads?status=CONTACTED" active={status === "CONTACTED"} />
          <FilterLink label="Kvalificirani" href="/leads?status=QUALIFIED" active={status === "QUALIFIED"} />
          <FilterLink label="Dental" href="/leads?niche=dental" active={niche === "dental"} />
          <FilterLink label="Klinike" href="/leads?niche=clinics" active={niche === "clinics"} />
          <FilterLink label="Saloni" href="/leads?niche=beauty" active={niche === "beauty"} />
        </CardContent>
      </Card>

      <div className="grid gap-4">
        {leads.map((lead) => {
          const updateLead = updateLeadAction.bind(null, lead.id);
          const deleteLead = deleteLeadAction.bind(null, lead.id);
          const sendLeadSms = sendLeadSmsAction.bind(null, lead.id);
          const emailSubject = lead.emailSubject || fallbackEmailSubject(lead.company || lead.name);
          const smsMessage = lead.smsMessage || "Nema pripremljene kratke poruke.";

          return (
            <Card key={lead.id} className={lead.doNotContact ? "border-red-100 bg-red-50/30" : ""}>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>{lead.company || lead.name}</CardTitle>
                      {lead.leadScore !== null ? <span className={scoreClassName(lead.leadScore)}>{lead.leadScore}/100</span> : null}
                    </div>
                    <p className="mt-1 text-sm text-slate-500">
                      {lead.niche ? `${nicheLabel(lead.niche)} · ` : ""}
                      {lead.city ? `${lead.city} · ` : ""}
                      {lead.email || "nema emaila"} {lead.phone ? `· ${lead.phone}` : ""}
                    </p>
                    {lead.website ? (
                      <a href={lead.website} target="_blank" rel="noreferrer" className="mt-1 inline-flex text-sm font-medium text-blue-700 hover:underline">
                        Otvori web stranicu
                      </a>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone={leadStatusTone(lead.status)}>{leadStatusLabel(lead.status)}</StatusBadge>
                    {lead.doNotContact ? <StatusBadge tone="red">Ne kontaktirati</StatusBadge> : null}
                    <form action={deleteLead}>
                      <ConfirmSubmitButton
                        message={`Obrisati lead "${lead.company || lead.name}"?`}
                        variant="outline"
                        className="h-8 border-red-200 px-3 text-xs text-red-700 hover:bg-red-50"
                      >
                        Obriši
                      </ConfirmSubmitButton>
                    </form>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="grid gap-4">
                <CopyField title="Predmet maila" value={emailSubject} compact />
                <div className="grid gap-3 lg:grid-cols-2">
                  <CopyField title="Poruka maila" value={lead.message || "Nema pripremljene email poruke."} rows={10} />
                  <CopyField title="Poruka za mobitel" value={smsMessage} rows={5} />
                </div>

                <form action={sendLeadSms} className="grid gap-3 rounded-lg border border-blue-100 bg-blue-50/50 p-4 lg:grid-cols-[220px_1fr_auto]">
                  <label className="grid gap-1 text-sm font-medium text-slate-700">
                    Broj za SMS
                    <input
                      name="phone"
                      defaultValue={lead.phone || ""}
                      placeholder="npr. +1 202 555 0123"
                      className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200"
                    />
                  </label>
                  <label className="grid gap-1 text-sm font-medium text-slate-700">
                    SMS poruka
                    <textarea
                      name="smsMessage"
                      defaultValue={smsMessage}
                      rows={3}
                      className="min-h-24 rounded-md border border-slate-200 bg-white p-3 text-sm leading-6 outline-none focus:ring-2 focus:ring-blue-200"
                    />
                  </label>
                  <Button type="submit" className="self-end">
                    Pošalji SMS
                  </Button>
                </form>

                <div className="grid gap-2 rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
                  <div>
                    <span className="font-semibold text-slate-900">Zašto je lead dobar:</span>{" "}
                    {lead.scoreReason || "Nema score objašnjenja."}
                  </div>
                  {lead.address ? <div>Adresa: {lead.address}</div> : null}
                  {lead.emailSource ? (
                    <div>
                      Izvor emaila:{" "}
                      <a href={lead.emailSource} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">
                        {lead.emailSource}
                      </a>
                    </div>
                  ) : null}
                  {lead.note ? <div>Bilješka: {lead.note}</div> : null}
                </div>

                <form action={updateLead} className="grid gap-3 lg:grid-cols-[170px_170px_1fr_150px_auto]">
                  <label className="grid gap-1 text-sm font-medium text-slate-700">
                    Status
                    <select name="status" defaultValue={lead.status} className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200">
                      <option value="NEW">Novi</option>
                      <option value="CONTACTED">Kontaktiran</option>
                      <option value="QUALIFIED">Kvalificiran</option>
                      <option value="WON">Dobiven</option>
                      <option value="LOST">Izgubljen</option>
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm font-medium text-slate-700">
                    Follow-up
                    <input
                      name="followUpAt"
                      type="date"
                      defaultValue={lead.followUpAt ? lead.followUpAt.toISOString().slice(0, 10) : ""}
                      className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200"
                    />
                  </label>
                  <label className="grid gap-1 text-sm font-medium text-slate-700">
                    Bilješka
                    <input name="note" defaultValue={lead.note || ""} className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200" />
                  </label>
                  <label className="flex items-end gap-2 pb-2 text-sm font-medium text-slate-700">
                    <input name="doNotContact" type="checkbox" defaultChecked={lead.doNotContact} />
                    Ne kontaktirati
                  </label>
                  <Button type="submit" className="self-end">
                    Spremi
                  </Button>
                </form>
                <div className="text-xs text-slate-500">
                  Dodano: {formatDateTime(lead.createdAt)}
                  {lead.contactedAt ? ` · Kontaktirano: ${formatDateTime(lead.contactedAt)}` : ""}
                </div>
              </CardContent>
            </Card>
          );
        })}
        {!leads.length ? (
          <Card>
            <CardContent>
              <EmptyState title="Još nema leadova za ovaj filter" description="Promijeni filter ili pokreni novu pretragu za klinike, salone ili druge uslužne firme." />
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function ResultBanner({ result, created, skipped }: { result: string; created?: string; skipped?: string }) {
  if (result === "sms-sent") return <Banner tone="green">SMS je poslan.</Banner>;

  if (result === "research-complete") {
    return (
      <Banner tone="green">
        Pretraga je gotova. Dodano novih leadova: <strong>{created || "0"}</strong>. Preskočeno jer već postoje:{" "}
        <strong>{skipped || "0"}</strong>.
      </Banner>
    );
  }

  return null;
}

function Banner({ tone, children }: { tone: "green" | "red"; children: React.ReactNode }) {
  const className = tone === "green"
    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
    : "border-red-200 bg-red-50 text-red-800";
  return <div className={`rounded-md border px-4 py-3 text-sm ${className}`}>{children}</div>;
}

function FilterLink({ label, href, active }: { label: string; href: string; active: boolean }) {
  return (
    <a
      href={href}
      className={`rounded-full px-3 py-1 font-medium transition ${
        active ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
      }`}
    >
      {label}
    </a>
  );
}

function scoreClassName(score: number) {
  if (score >= 75) return "rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-700";
  if (score >= 55) return "rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-700";
  return "rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700";
}

function leadStatusLabel(status: string) {
  const labels: Record<string, string> = {
    NEW: "Novi",
    CONTACTED: "Kontaktiran",
    QUALIFIED: "Kvalificiran",
    WON: "Dobiven",
    LOST: "Izgubljen"
  };
  return labels[status] || status;
}

function leadStatusTone(status: string): "slate" | "blue" | "green" | "amber" | "red" {
  if (status === "NEW") return "blue";
  if (status === "QUALIFIED" || status === "WON") return "green";
  if (status === "LOST") return "red";
  if (status === "CONTACTED") return "amber";
  return "slate";
}

function nicheLabel(niche: string) {
  const labels: Record<string, string> = {
    dental: "Dental",
    clinics: "Klinike",
    restaurants: "Restorani",
    beauty: "Saloni"
  };
  return labels[niche] || niche;
}

function fallbackEmailSubject(company: string) {
  return `Kratko pitanje za ${company}`;
}

function leadErrorMessage(error: string) {
  const messages: Record<string, string> = {
    "missing-google-places-key": "Nedostaje GOOGLE_PLACES_API_KEY u dashboard/root .env datoteci.",
    "google-places-failed": "Google Places je vratio grešku. Provjeri API key, billing, IP restriction i Places API (New).",
    "sms-missing-fields": "Za slanje SMS-a moraš upisati broj mobitela i tekst poruke.",
    "sms-send-failed": "SMS nije poslan. Provjeri Infobip API key, sender, stanje računa i dopuštenja za SMS."
  };
  return messages[error] || "Dogodila se greška kod leadova.";
}
