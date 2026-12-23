import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { buttonClassName } from "@/components/ui/button-variants";
import { deleteContractAction, updateContractStatusAction } from "../actions";
import { DeleteContractForm } from "../DeleteContractForm";
import { requireAdminPermission } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function ContractDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPermission("CONTRACTS");
  const { id } = await params;
  const contract = await prisma.contract.findUnique({
    where: { id },
    include: { client: { select: { businessName: true, id: true } } }
  });
  if (!contract) notFound();

  const updateStatus = updateContractStatusAction.bind(null, contract.id);
  const deleteContract = deleteContractAction.bind(null, contract.id);

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/contracts" className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-950">
            <ArrowLeft className="h-4 w-4" />
            Natrag na ugovore
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">{contract.contractNumber}</h1>
          <p className="text-sm text-slate-500">{contract.clientLegalName} · verzija {contract.version}</p>
        </div>
        <a href={`/api/contracts/${contract.id}/pdf`} className={buttonClassName()}>
          <Download className="h-4 w-4" />
          Preuzmi PDF
        </a>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader>
            <CardTitle>Sažetak ugovora</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Detail label="Klijent" value={contract.clientLegalName} />
              <Detail label="OIB" value={contract.clientOib || "-"} />
              <Detail label="Usluga" value={contract.serviceName} />
              <Detail label="Paket" value={contract.planName || "Individualna ponuda"} />
              <Detail label="Mjesečna cijena" value={euro(contract.monthlyPriceCents)} />
              <Detail label="Setup naknada" value={euro(contract.setupFeeCents)} />
              <Detail label="Uključene minute" value={contract.includedMinutes == null ? "-" : String(contract.includedMinutes)} />
              <Detail
                label="Prekoračenje"
                value={contract.overagePriceCentsPerMinute == null ? "-" : `${euro(contract.overagePriceCentsPerMinute)} / min`}
              />
              <Detail label="Minimalno trajanje" value={`${contract.minimumTermMonths} mjeseca`} />
              <Detail label="Početak" value={contract.startsOn ? date(contract.startsOn) : "Datum aktivacije"} />
            </div>
            {contract.notes ? (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Posebne napomene</div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{contract.notes}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <div className="grid content-start gap-5">
          <Card>
            <CardHeader>
              <CardTitle>Status dokumenta</CardTitle>
            </CardHeader>
            <CardContent>
              <form action={updateStatus} className="grid gap-3">
                <select
                  name="status"
                  defaultValue={contract.status}
                  className="h-11 rounded-md border border-slate-200 bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-blue-200"
                >
                  <option value="DRAFT">Nacrt</option>
                  <option value="SENT">Poslan</option>
                  <option value="SIGNED">Potpisan</option>
                  <option value="ACTIVE">Aktivan</option>
                  <option value="EXPIRED">Istekao</option>
                  <option value="CANCELLED">Otkazan</option>
                </select>
                <Button type="submit">Spremi status</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Evidencija</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <Detail label="Generirao" value={contract.createdByName || "-"} />
              <Detail label="Generirano" value={dateTime(contract.generatedAt)} />
              <Detail label="Poslano" value={contract.sentAt ? dateTime(contract.sentAt) : "-"} />
              <Detail label="Potpisano" value={contract.signedAt ? dateTime(contract.signedAt) : "-"} />
              <Link href={`/clients/${contract.client.id}`} className="font-semibold text-blue-700 hover:underline">
                Otvori klijenta
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>

      <DeleteContractForm
        action={deleteContract}
        contractNumber={contract.contractNumber}
        clientName={contract.clientLegalName}
      />
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 font-medium text-slate-950">{value}</div>
    </div>
  );
}

function euro(cents: number) {
  return new Intl.NumberFormat("hr-HR", { style: "currency", currency: "EUR" }).format(cents / 100);
}

function date(value: Date) {
  return new Intl.DateTimeFormat("hr-HR", { dateStyle: "long" }).format(value);
}

function dateTime(value: Date) {
  return new Intl.DateTimeFormat("hr-HR", { dateStyle: "medium", timeStyle: "short" }).format(value);
}
