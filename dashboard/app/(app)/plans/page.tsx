import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { updatePlanAction } from "./actions";
import { requireAdminPermission } from "@/lib/permissions";

export const dynamic = "force-dynamic";

const followUpPlans = [
  {
    name: "FollowUp Starter",
    price: "149 EUR / mj",
    setup: "Setup fee: 150 EUR",
    description: "Automatski SMS nakon propuštenog poziva za firme koje ne žele izgubiti osobu koja ih je zvala.",
    features: [
      "telefon i dalje normalno zvoni",
      "SMS se šalje samo ako se nitko ne javi",
      "personalizirana poruka s imenom firme",
      "dashboard zapis propuštenih poziva i statusa",
      "do 300 SMS poruka mjesečno"
    ]
  },
  {
    name: "FollowUp Pro",
    price: "299 EUR / mj",
    setup: "Setup fee: od 300 EUR",
    description: "Napredniji follow-up gdje poruka može nastaviti razgovor i prikupiti osnovne informacije.",
    features: [
      "sve iz FollowUp Starter paketa",
      "dvosmjerni SMS razgovor s AI logikom",
      "prikupljanje imena, razloga upita i željenog termina",
      "upit se sprema u dashboard kao lead ili zadatak",
      "do 1000 SMS poruka mjesečno"
    ],
    featured: true
  }
];

export default async function PlansPage() {
  await requireAdminPermission("PLANS");
  const plans = await prisma.plan.findMany({
    orderBy: [{ sortOrder: "asc" }, { monthlyPriceCents: "asc" }],
    include: {
      _count: {
        select: { clients: true }
      }
    }
  });

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">Paketi</h1>
        <p className="text-sm text-slate-500">
          Interni pregled ponude: VoxRelay Voice, VoxRelay FollowUp i recepcionarski paketi koje možeš uređivati.
        </p>
      </div>

      <section className="grid gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-950">VoxRelay FollowUp paketi</h2>
          <p className="text-sm text-slate-500">
            Ovi paketi su za ponudu i prodaju. Trenutno nisu vezani na editable Plan tablicu jer FollowUp nema minute poziva nego SMS volumen.
          </p>
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          {followUpPlans.map((plan) => (
            <Card key={plan.name} className={plan.featured ? "border-blue-300 shadow-sm" : ""}>
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle>{plan.name}</CardTitle>
                    <p className="mt-2 text-3xl font-black tracking-tight text-slate-950">{plan.price}</p>
                    <p className="mt-1 text-sm font-semibold text-slate-500">{plan.setup}</p>
                  </div>
                  {plan.featured ? (
                    <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">Naprednije</span>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="grid gap-4">
                <p className="text-sm leading-6 text-slate-600">{plan.description}</p>
                <div className="grid gap-2">
                  {plan.features.map((feature) => (
                    <div key={feature} className="flex gap-2 text-sm text-slate-700">
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                      <span>{feature}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="grid gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-950">Editable paketi za recepcionara</h2>
          <p className="text-sm text-slate-500">
            Ovdje mijenjaš cijene, minute, prekoračenje i uključene opcije za klijente koji imaju AI recepcionara.
          </p>
        </div>

        <div className="grid gap-5 xl:grid-cols-3">
        {plans.map((plan) => {
          const updatePlan = updatePlanAction.bind(null, plan.id);
          return (
            <Card key={plan.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle>{plan.name}</CardTitle>
                    <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{plan.code}</p>
                    <p className="mt-2 text-xs font-semibold text-blue-700">
                      {productTypeLabel(plan.productType)}
                    </p>
                  </div>
                  <span className={`rounded-full px-2 py-1 text-xs font-semibold ${plan.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                    {plan._count.clients} klijent(a)
                  </span>
                </div>
              </CardHeader>
              <CardContent>
                <form action={updatePlan} className="grid gap-4">
                  <Field label="Naziv" name="name" defaultValue={plan.name} required />
                  <TextArea label="Opis" name="description" defaultValue={plan.description || ""} rows={3} />
                  <div className="grid gap-3 md:grid-cols-2">
                    <Field label="Mjesečno EUR" name="monthlyPrice" defaultValue={formatEuro(plan.monthlyPriceCents)} required />
                    <Field label="Setup EUR" name="setupFee" defaultValue={formatEuro(plan.setupFeeCents)} required />
                    <Field label="Uključene minute" name="includedMinutes" type="number" min={0} defaultValue={plan.includedMinutes} required />
                    <Field label="Prekoračenje EUR/min" name="overagePrice" defaultValue={formatEuro(plan.overagePriceCentsPerMinute)} required />
                  </div>
                  <Field label="Redoslijed" name="sortOrder" type="number" defaultValue={plan.sortOrder} />
                  <div className="grid gap-2 rounded-md border border-slate-200 bg-slate-50 p-3">
                    <Checkbox label="SMS podsjetnici uključeni u paket" name="smsRemindersEnabled" defaultChecked={plan.smsRemindersEnabled} />
                    <Checkbox label="Napredniji glas" name="advancedVoiceEnabled" defaultChecked={plan.advancedVoiceEnabled} />
                    <Checkbox label="CRM uključen" name="crmEnabled" defaultChecked={plan.crmEnabled} />
                    <Checkbox label="Prioritetna podrška" name="prioritySupportEnabled" defaultChecked={plan.prioritySupportEnabled} />
                    <Checkbox label="Paket aktivan" name="isActive" defaultChecked={plan.isActive} />
                  </div>
                  <Button type="submit" className="w-fit">Spremi paket</Button>
                </form>
              </CardContent>
            </Card>
          );
        })}
        </div>
      </section>
    </div>
  );
}

function productTypeLabel(productType: string) {
  if (productType === "RESTAURANT_RECEPTIONIST") return "Restoranski recepcionar";
  if (productType === "INTAKE_RECEPTIONIST") return "VoxRelay Intake";
  if (productType === "WHATSAPP_SUPPORT") return "WhatsApp AI support";
  return "VoxRelay Voice recepcionar";
}

function Field(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...inputProps } = props;
  return (
    <label className="grid gap-2 text-sm font-medium text-slate-700">
      {label}
      <input className="h-10 min-w-0 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-slate-300" {...inputProps} />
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

function Checkbox({ label, name, defaultChecked }: { label: string; name: string; defaultChecked: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
      <input name={name} type="checkbox" defaultChecked={defaultChecked} />
      {label}
    </label>
  );
}

function formatEuro(cents: number) {
  return (cents / 100).toFixed(2).replace(/\.00$/, "");
}
