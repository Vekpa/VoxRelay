"use client";

import { useMemo, useState } from "react";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createContractAction } from "./actions";

type ClientOption = {
  id: string;
  businessName: string;
  phoneNumber: string;
  productType: "APPOINTMENT_RECEPTIONIST" | "RESTAURANT_RECEPTIONIST" | "INTAKE_RECEPTIONIST" | "WHATSAPP_SUPPORT";
  plan: {
    name: string;
    monthlyPriceCents: number;
    setupFeeCents: number;
    includedMinutes: number;
    overagePriceCentsPerMinute: number;
  } | null;
};

export function ContractForm({ clients }: { clients: ClientOption[] }) {
  const [clientId, setClientId] = useState(clients[0]?.id || "");
  const selected = useMemo(() => clients.find((client) => client.id === clientId) || null, [clientId, clients]);
  const formKey = `${selected?.id || "none"}-${selected?.plan?.name || "custom"}`;

  if (!clients.length) {
    return <p className="text-sm text-slate-500">Prvo dodaj klijenta kako bi mogao generirati ugovor.</p>;
  }

  return (
    <form action={createContractAction} className="grid gap-5">
      <label className="grid gap-2 text-sm font-semibold text-slate-700">
        Odaberi klijenta
        <select
          name="clientId"
          value={clientId}
          onChange={(event) => setClientId(event.target.value)}
          className="h-11 rounded-md border border-slate-200 bg-white px-3 font-normal outline-none focus:ring-2 focus:ring-blue-200"
        >
          {clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.businessName} {client.plan ? `- ${client.plan.name}` : "- bez paketa"}
            </option>
          ))}
        </select>
      </label>

      <div key={formKey} className="grid gap-5">
        <div className="grid gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 md:grid-cols-2">
          <Field label="Pravni naziv klijenta" name="clientLegalName" defaultValue={selected?.businessName || ""} required />
          <Field label="OIB klijenta" name="clientOib" placeholder="11 znamenki" inputMode="numeric" />
          <Field label="Adresa sjedišta" name="clientAddress" placeholder="Ulica, broj, mjesto" />
          <Field label="Ovlaštena osoba" name="clientRepresentative" placeholder="Ime, prezime i funkcija" />
          <Field label="Email" name="clientEmail" type="email" />
          <Field label="Telefon" name="clientPhone" defaultValue={selected?.phoneNumber || ""} />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Field
            label="Naziv usluge"
            name="serviceName"
            defaultValue={
              selected?.productType === "RESTAURANT_RECEPTIONIST"
                ? "VoxRelay AI recepcionar za restorane"
                : selected?.productType === "INTAKE_RECEPTIONIST"
                  ? "VoxRelay AI zaprimanje poziva i upita"
                  : selected?.productType === "WHATSAPP_SUPPORT"
                    ? "VoxRelay WhatsApp AI support"
                : "VoxRelay AI telefonski recepcionar"
            }
            required
          />
          <Field label="Paket" name="planName" defaultValue={selected?.plan?.name || "Individualna ponuda"} />
          <Field label="Mjesečna cijena (EUR)" name="monthlyPrice" defaultValue={money(selected?.plan?.monthlyPriceCents)} required />
          <Field label="Setup naknada (EUR)" name="setupFee" defaultValue={money(selected?.plan?.setupFeeCents)} required />
          <Field
            label="Uključene minute"
            name="includedMinutes"
            type="number"
            min={0}
            defaultValue={selected?.plan?.includedMinutes ?? ""}
          />
          <Field
            label="Prekoračenje (EUR/min)"
            name="overagePrice"
            defaultValue={money(selected?.plan?.overagePriceCentsPerMinute)}
          />
          <Field label="Minimalno trajanje (mjeseci)" name="minimumTermMonths" type="number" min={1} defaultValue={3} required />
          <Field label="Početak korištenja" name="startsOn" type="date" />
        </div>

        <label className="grid gap-2 text-sm font-semibold text-slate-700">
          Posebne napomene
          <textarea
            name="notes"
            rows={4}
            className="rounded-md border border-slate-200 bg-white px-3 py-2 font-normal outline-none focus:ring-2 focus:ring-blue-200"
            placeholder="Neobavezni posebni uvjeti koji će se prikazati u ugovoru."
          />
        </label>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Prije generiranja provjeri pravni naziv, OIB, cijene i datume. PDF je ugovorni nacrt i treba ga koristiti tek nakon pravnog pregleda konačnog predloška.
      </div>

      <Button type="submit" className="w-fit gap-2">
        <FileText className="h-4 w-4" />
        Generiraj ugovor
      </Button>
    </form>
  );
}

function Field({
  label,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="grid gap-2 text-sm font-semibold text-slate-700">
      {label}
      <input
        {...props}
        className="h-11 min-w-0 rounded-md border border-slate-200 bg-white px-3 font-normal outline-none focus:ring-2 focus:ring-blue-200"
      />
    </label>
  );
}

function money(cents: number | undefined) {
  if (cents == null) return "";
  return (cents / 100).toFixed(2);
}
