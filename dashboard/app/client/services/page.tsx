import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmSubmitButton } from "@/components/ConfirmSubmitButton";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import {
  createClientServiceAction,
  deleteClientServiceAction,
  updateClientServiceAction
} from "./actions";

export const dynamic = "force-dynamic";

export default async function ClientServicesPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string; saved?: string; deleted?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "CLIENT") redirect("/overview");
  if (!session.clientId) redirect("/login");

  const params = await searchParams;
  const [client, services] = await Promise.all([
    prisma.client.findUnique({
      where: { id: session.clientId },
      select: { productType: true }
    }),
    prisma.service.findMany({
      where: { clientId: session.clientId },
      orderBy: [{ isActive: "desc" }, { name: "asc" }]
    })
  ]);
  const isIntake = client?.productType === "INTAKE_RECEPTIONIST";

  const activeServices = services.filter((service) => service.isActive);
  const averageDuration = activeServices.length
    ? Math.round(activeServices.reduce((sum, service) => sum + service.durationMinutes, 0) / activeServices.length)
    : 0;

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow={isIntake ? "Inbox upita" : "Ponuda"}
        title={isIntake ? "Kategorije upita" : "Usluge"}
        description={isIntake ? "Kategorije koje AI može prepoznati kada zaprima poruku i priprema pisani zapis za osoblje." : "Usluge koje AI može prepoznati, ponuditi i rezervirati za vaše klijente."}
      />

      <Feedback error={params.error} saved={params.saved} deleted={params.deleted} />

      <div className="grid gap-3 md:grid-cols-3">
        <MetricCard label={isIntake ? "Ukupno kategorija" : "Ukupno usluga"} value={services.length} tone="blue" />
        <MetricCard label={isIntake ? "Aktivne kategorije" : "Aktivne usluge"} value={activeServices.length} tone="green" />
        <MetricCard label="Prosječno trajanje" value={`${averageDuration} min`} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{isIntake ? "Dodaj kategoriju upita" : "Dodaj uslugu"}</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={createClientServiceAction} className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-4">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_140px_140px]">
              <Field label="Naziv" name="name" placeholder={isIntake ? "MR koljena, CT, ultrazvuk abdomena..." : "Šišanje, prvi pregled, kontrola..."} required />
              <Field label="Trajanje" name="durationMinutes" type="number" min={1} max={600} defaultValue={30} required />
              <Field label="Cijena EUR" name="price" placeholder="25" />
            </div>
            <TextArea label="Opis" name="description" rows={2} placeholder={isIntake ? "Kratko objasnite kako AI treba prepoznati ovaj upit." : "Kratko objasnite što usluga uključuje."} />
            <Button type="submit" className="w-fit">{isIntake ? "Dodaj kategoriju" : "Dodaj uslugu"}</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{isIntake ? "Postojeće kategorije" : "Postojeće usluge"}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {services.map((service) => {
            const updateService = updateClientServiceAction.bind(null, service.id);
            const deleteService = deleteClientServiceAction.bind(null, service.id);
            return (
              <div key={service.id} className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/40">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-950">{service.name}</div>
                    <div className="mt-1 text-sm text-slate-500">
                      {service.durationMinutes} min
                      {service.priceCents ? ` · ${(service.priceCents / 100).toFixed(2)} EUR` : ""}
                    </div>
                  </div>
                  <StatusBadge tone={service.isActive ? "green" : "slate"}>
                    {service.isActive ? "Aktivna" : "Neaktivna"}
                  </StatusBadge>
                </div>

                <form action={updateService} className="grid gap-3">
                  <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_140px_140px]">
                    <Field label="Naziv" name="name" defaultValue={service.name} required />
                    <Field label="Trajanje" name="durationMinutes" type="number" min={1} max={600} defaultValue={service.durationMinutes} required />
                    <Field label="Cijena EUR" name="price" defaultValue={service.priceCents ? (service.priceCents / 100).toString() : ""} />
                  </div>
                  <TextArea label="Opis" name="description" defaultValue={service.description || ""} rows={2} />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                      <input name="isActive" type="checkbox" defaultChecked={service.isActive} />
                      {isIntake ? "AI smije prepoznati ovu kategoriju" : "AI smije nuditi ovu uslugu"}
                    </label>
                    <Button type="submit" variant="outline">{isIntake ? "Spremi kategoriju" : "Spremi uslugu"}</Button>
                  </div>
                </form>
                <form action={deleteService} className="flex justify-end border-t border-slate-100 pt-3">
                  <ConfirmSubmitButton message="Jeste li sigurni da želite obrisati ovu uslugu?">
                    {isIntake ? "Obriši kategoriju" : "Obriši uslugu"}
                  </ConfirmSubmitButton>
                </form>
              </div>
            );
          })}

          {!services.length ? (
            <EmptyState
              title={isIntake ? "Još nema dodanih kategorija" : "Još nema dodanih usluga"}
              description={isIntake ? "Dodajte prvu kategoriju kako bi AI znao prepoznati vrstu upita." : "Dodajte prvu uslugu kako bi AI znao što smije rezervirati."}
            />
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function Feedback({ error, saved, deleted }: { error?: string; saved?: string; deleted?: string }) {
  if (error === "invalid_duration") {
    return <Banner tone="red">Trajanje mora biti cijeli broj između 1 i 600 minuta.</Banner>;
  }
  if (error === "invalid_price") {
    return <Banner tone="red">Cijena mora biti pozitivan broj ili prazno polje.</Banner>;
  }
  if (saved) return <Banner tone="green">Usluga je spremljena.</Banner>;
  if (deleted) return <Banner tone="green">Usluga je obrisana.</Banner>;
  return null;
}

function Banner({ tone, children }: { tone: "green" | "red"; children: React.ReactNode }) {
  const className = tone === "green"
    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : "border-red-200 bg-red-50 text-red-700";
  return <div className={`rounded-md border p-3 text-sm ${className}`}>{children}</div>;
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

function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const { label, ...textareaProps } = props;
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      {label}
      <textarea className="rounded-md border border-slate-200 bg-white px-3 py-2 outline-none focus:ring-2 focus:ring-blue-200" {...textareaProps} />
    </label>
  );
}
