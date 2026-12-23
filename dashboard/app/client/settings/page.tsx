import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { updateClientSettingsAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function ClientSettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "CLIENT") redirect("/overview");
  if (!session.clientId) redirect("/login");

  const client = await prisma.client.findUnique({
    where: { id: session.clientId },
    select: {
      businessName: true,
      phoneNumber: true,
      voice: true,
      timezone: true,
      greetingMessage: true,
      businessDescription: true,
      isActive: true,
      productType: true,
      restaurantSettings: true
    }
  });

  if (!client || !client.isActive) redirect("/login");

  if (client.productType === "WHATSAPP_SUPPORT") redirect("/client/whatsapp?tab=settings");

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">Postavke</h1>
        <p className="text-sm text-slate-500">Osnovne informacije koje AI koristi u razgovoru.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Pregled</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3">
          <ReadOnlyField label="Naziv biznisa" value={client.businessName} />
          <ReadOnlyField label="Telefonski broj" value={client.phoneNumber} />
          <ReadOnlyField label="Glas" value={publicVoiceName(client.voice)} />
          <ReadOnlyField label="Vremenska zona" value={client.timezone} />
        </CardContent>
      </Card>

      {client.productType === "RESTAURANT_RECEPTIONIST" ? (
        <Card>
          <CardHeader>
            <CardTitle>Pravila rezervacija</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={updateClientSettingsAction} className="grid gap-5">
              <input type="hidden" name="settingsSection" value="restaurant" />
              <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
                AI koristi ova pravila automatski. Gosta ne pita koliko dugo želi stol, nego svakoj rezervaciji dodjeljuje standardno trajanje restorana.
              </div>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <SelectField
                  label="Standardno trajanje rezervacije"
                  name="defaultReservationMinutes"
                  defaultValue={String(client.restaurantSettings?.defaultReservationMinutes || 90)}
                  options={[
                    ["30", "30 minuta"],
                    ["45", "45 minuta"],
                    ["60", "1 sat"],
                    ["75", "1 sat i 15 minuta"],
                    ["90", "1 sat i 30 minuta"],
                    ["120", "2 sata"],
                    ["150", "2 sata i 30 minuta"],
                    ["180", "3 sata"]
                  ]}
                />
                <SelectField
                  label="Razmak između rezervacija"
                  name="tableTurnBufferMinutes"
                  defaultValue={String(client.restaurantSettings?.tableTurnBufferMinutes ?? 15)}
                  options={[
                    ["0", "Bez dodatnog razmaka"],
                    ["10", "10 minuta"],
                    ["15", "15 minuta"],
                    ["30", "30 minuta"],
                    ["45", "45 minuta"]
                  ]}
                />
                <SelectField
                  label="Tolerancija kašnjenja"
                  name="lateArrivalGraceMinutes"
                  defaultValue={String(client.restaurantSettings?.lateArrivalGraceMinutes ?? 15)}
                  options={[
                    ["5", "5 minuta"],
                    ["10", "10 minuta"],
                    ["15", "15 minuta"],
                    ["20", "20 minuta"],
                    ["30", "30 minuta"]
                  ]}
                />
                <Field
                  label="Najveća grupa za automatsku potvrdu"
                  name="maxAutomaticPartySize"
                  type="number"
                  min={1}
                  max={100}
                  defaultValue={client.restaurantSettings?.maxAutomaticPartySize || 8}
                />
                <SelectField
                  label="Najkraće vrijeme do rezervacije"
                  name="minAdvanceMinutes"
                  defaultValue={String(client.restaurantSettings?.minAdvanceMinutes ?? 60)}
                  options={[
                    ["0", "Odmah"],
                    ["30", "30 minuta unaprijed"],
                    ["60", "1 sat unaprijed"],
                    ["120", "2 sata unaprijed"],
                    ["180", "3 sata unaprijed"],
                    ["360", "6 sati unaprijed"]
                  ]}
                />
                <SelectField
                  label="Koliko dana unaprijed"
                  name="maxAdvanceDays"
                  defaultValue={String(client.restaurantSettings?.maxAdvanceDays ?? 90)}
                  options={[
                    ["7", "7 dana"],
                    ["14", "14 dana"],
                    ["30", "30 dana"],
                    ["60", "60 dana"],
                    ["90", "90 dana"],
                    ["180", "180 dana"]
                  ]}
                />
              </div>
              <label className="flex items-center justify-between gap-4 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm">
                <div>
                  <div className="font-semibold text-slate-900">Dopusti spajanje stolova</div>
                  <p className="mt-1 text-slate-500">
                    Ako nema jednog dovoljno velikog stola, AI može koristiti kombinacije definirane u Editoru tlocrta.
                  </p>
                </div>
                <input
                  type="checkbox"
                  name="allowTableCombinations"
                  defaultChecked={client.restaurantSettings?.allowTableCombinations ?? true}
                  className="h-5 w-5 shrink-0 accent-blue-600"
                />
              </label>
              <Button type="submit" className="w-fit">Spremi pravila rezervacija</Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Recepcionar</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={updateClientSettingsAction} className="grid gap-4">
            <Field
              label="Pozdravna poruka"
              name="greetingMessage"
              defaultValue={client.greetingMessage || ""}
              placeholder={`Dobar dan, ${client.businessName}, izvolite.`}
            />
            <TextArea
              label="Opis firme"
              name="businessDescription"
              defaultValue={client.businessDescription || ""}
              rows={5}
              placeholder="Ukratko opišite čime se firma bavi, koje usluge nudi i što je bitno za klijente."
            />
            <p className="text-sm text-slate-500">
              Prompt, glas i tehničke postavke za sada uređuje administrator platforme.
            </p>
            <Button type="submit" className="w-fit">Spremi postavke</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-2 text-sm">
      <div className="font-medium text-slate-700">{label}</div>
      <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700">{value || "-"}</div>
    </div>
  );
}

function publicVoiceName(voice: string) {
  const voices: Record<string, string> = {
    marin: "Marta",
    shimmer: "Ela",
    cedar: "Luka",
    verse: "Mateo"
  };

  return voices[voice] || voice || "-";
}

function Field(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...inputProps } = props;
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      {label}
      <input className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-slate-300" {...inputProps} />
    </label>
  );
}

function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const { label, ...textareaProps } = props;
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      {label}
      <textarea className="rounded-md border border-slate-200 bg-white px-3 py-2 outline-none focus:ring-2 focus:ring-slate-300" {...textareaProps} />
    </label>
  );
}

function SelectField({
  label,
  name,
  defaultValue,
  options
}: {
  label: string;
  name: string;
  defaultValue: string;
  options: Array<[string, string]>;
}) {
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      {label}
      <select
        name={name}
        defaultValue={defaultValue}
        className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-slate-300"
      >
        {options.map(([value, optionLabel]) => (
          <option key={value} value={value}>{optionLabel}</option>
        ))}
      </select>
    </label>
  );
}
