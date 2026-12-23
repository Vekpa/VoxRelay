"use client";

import { useMemo, useState } from "react";
import { Eye, EyeOff, Lock, MonitorSmartphone, Phone, ShieldCheck, SlidersHorizontal, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Plan = {
  id: string;
  name: string;
  code: string;
  productType: string;
  description: string | null;
  monthlyPriceCents: number;
  setupFeeCents: number;
  includedMinutes: number;
  overagePriceCentsPerMinute: number;
  smsRemindersEnabled: boolean;
  advancedVoiceEnabled: boolean;
  crmEnabled: boolean;
  prioritySupportEnabled: boolean;
};

const productTypes = [
  { value: "APPOINTMENT_RECEPTIONIST", label: "VoxRelay Voice" },
  { value: "INTAKE_RECEPTIONIST", label: "VoxRelay Intake" },
  { value: "WHATSAPP_SUPPORT", label: "WhatsApp Support" },
  { value: "RESTAURANT_RECEPTIONIST", label: "VoxRelay Restaurants" }
];

export function PricingCalculator({ plans }: { plans: Plan[] }) {
  const [productType, setProductType] = useState(plans[0]?.productType || "APPOINTMENT_RECEPTIONIST");
  const visiblePlans = useMemo(() => plans.filter((plan) => plan.productType === productType), [plans, productType]);
  const [planId, setPlanId] = useState(visiblePlans[0]?.id || plans[0]?.id || "");
  const selectedPlan = visiblePlans.find((plan) => plan.id === planId) || visiblePlans[0] || plans[0] || null;
  const [monthlyCalls, setMonthlyCalls] = useState(500);
  const [avgDuration, setAvgDuration] = useState(2);
  const [showInternal, setShowInternal] = useState(false);
  const [openAiCostPerMinute, setOpenAiCostPerMinute] = useState(0.09);
  const [telephonyCostPerMinute, setTelephonyCostPerMinute] = useState(0.04);
  const [opsCostMonthly, setOpsCostMonthly] = useState(35);

  const usedMinutes = monthlyCalls * avgDuration;
  const includedMinutes = selectedPlan?.includedMinutes || 0;
  const overageMinutes = Math.max(0, usedMinutes - includedMinutes);
  const monthlyBase = centsToEuro(selectedPlan?.monthlyPriceCents || 0);
  const overageRate = centsToEuro(selectedPlan?.overagePriceCentsPerMinute || 0);
  const overageTotal = overageMinutes * overageRate;
  const monthlyTotal = monthlyBase + overageTotal;
  const setupFee = centsToEuro(selectedPlan?.setupFeeCents || 0);
  const usagePercent = includedMinutes ? Math.min(100, (usedMinutes / includedMinutes) * 100) : 0;
  const internalVariableCost = usedMinutes * (openAiCostPerMinute + telephonyCostPerMinute);
  const internalTotalCost = internalVariableCost + opsCostMonthly;
  const grossProfit = monthlyTotal - internalTotalCost;
  const grossMargin = monthlyTotal > 0 ? (grossProfit / monthlyTotal) * 100 : 0;

  function selectProductType(value: string) {
    setProductType(value);
    const first = plans.find((plan) => plan.productType === value);
    setPlanId(first?.id || "");
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">Kalkulator ponude</h1>
          <p className="text-sm text-slate-500">
            Brza procjena cijene prema broju poziva i minutama. Internu maržu možeš sakriti dok pokazuješ ekran klijentu.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowInternal((value) => !value)}
          className={`inline-flex h-10 items-center gap-2 rounded-md px-4 text-sm font-semibold transition-colors ${
            showInternal ? "bg-amber-100 text-amber-900 hover:bg-amber-200" : "bg-slate-950 text-white hover:bg-slate-800"
          }`}
        >
          {showInternal ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          {showInternal ? "Sakrij internu maržu" : "Prikaži internu maržu"}
        </button>
      </div>

      <Card className="overflow-hidden border-blue-200">
        <div className="grid gap-0 lg:grid-cols-[1fr_.95fr]">
          <div className="border-b border-slate-100 p-5 lg:border-b-0 lg:border-r">
            <div className="mb-5 flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-blue-50 text-blue-700">
                <SlidersHorizontal className="h-4 w-4" />
              </span>
              <div>
                <h2 className="font-bold text-slate-950">Unos za razgovor s klijentom</h2>
                <p className="text-xs text-slate-500">Ovaj dio je siguran za pokazati na ekranu.</p>
              </div>
            </div>

            <div className="grid gap-5">
              <div className="grid gap-3">
                <div className="text-sm font-semibold text-slate-700">Proizvod</div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {productTypes.map((type) => (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => selectProductType(type.value)}
                      className={`rounded-md border px-3 py-3 text-left text-sm font-semibold transition-colors ${
                        productType === type.value
                          ? "border-blue-300 bg-blue-50 text-blue-800"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {type.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="grid gap-2 text-sm font-semibold text-slate-700">
                Paket
                <select
                  value={selectedPlan?.id || ""}
                  onChange={(event) => setPlanId(event.target.value)}
                  className="h-11 rounded-md border border-slate-200 bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-blue-200"
                >
                  {visiblePlans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name} - {formatEuro(centsToEuro(plan.monthlyPriceCents))} EUR / mj
                    </option>
                  ))}
                </select>
              </label>

              <Slider
                label="Broj poziva mjesečno"
                value={monthlyCalls}
                min={0}
                max={3000}
                step={25}
                suffix="poziva"
                onChange={setMonthlyCalls}
              />
              <Slider
                label="Prosječno trajanje poziva"
                value={avgDuration}
                min={0.5}
                max={8}
                step={0.5}
                suffix="min"
                onChange={setAvgDuration}
              />
            </div>
          </div>

          <div className="bg-gradient-to-br from-slate-950 to-blue-950 p-5 text-white">
            <div className="mb-5 flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-white/10 text-white">
                <Phone className="h-4 w-4" />
              </span>
              <div>
                <h2 className="font-bold">Procjena za klijenta</h2>
                <p className="text-xs text-blue-100">Bez internih troškova i marže.</p>
              </div>
            </div>

            <div className="grid gap-3">
              <div className="rounded-lg border border-white/10 bg-white/10 p-4">
                <div className="text-sm text-blue-100">Procijenjena mjesečna cijena</div>
                <div className="mt-1 text-4xl font-black tracking-tight">{formatEuro(monthlyTotal)} EUR</div>
                <div className="mt-2 text-sm text-blue-100">
                  {formatEuro(monthlyBase)} EUR baza
                  {overageMinutes > 0 ? ` + ${formatEuro(overageTotal)} EUR prekoračenja` : " bez prekoračenja"}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <PublicMetric label="Mjesečni pozivi" value={monthlyCalls.toLocaleString("hr-HR")} />
                <PublicMetric label="Procijenjene minute" value={usedMinutes.toLocaleString("hr-HR")} />
                <PublicMetric label="Uključeno u paket" value={`${includedMinutes.toLocaleString("hr-HR")} min`} />
                <PublicMetric label="Setup fee" value={`${formatEuro(setupFee)} EUR`} />
              </div>

              <div className="rounded-lg border border-white/10 bg-white/5 p-4">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-blue-100">Iskorištenost paketa</span>
                  <span className="font-bold">{includedMinutes ? `${Math.round((usedMinutes / includedMinutes) * 100)}%` : "-"}</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full ${overageMinutes > 0 ? "bg-amber-300" : "bg-emerald-400"}`}
                    style={{ width: `${usagePercent}%` }}
                  />
                </div>
                <div className="mt-2 text-xs text-blue-100">
                  {overageMinutes > 0
                    ? `Procjena je ${overageMinutes.toFixed(0)} minuta iznad uključenog limita.`
                    : "Procjena je unutar uključenih minuta."}
                </div>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {showInternal ? (
        <Card className="border-amber-200 bg-amber-50/40">
          <CardHeader>
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-amber-100 text-amber-800">
                <Lock className="h-4 w-4" />
              </span>
              <div>
                <CardTitle>Interni prikaz marže</CardTitle>
                <p className="text-xs text-amber-800">Ne pokazivati klijentu. Brojke su procjena i možeš ih mijenjati za razgovor.</p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid gap-5">
            <div className="grid gap-3 md:grid-cols-3">
              <InternalNumber label="Prihod mjesečno" value={`${formatEuro(monthlyTotal)} EUR`} tone="blue" />
              <InternalNumber label="Procijenjeni trošak" value={`${formatEuro(internalTotalCost)} EUR`} tone="amber" />
              <InternalNumber label="Bruto marža" value={`${formatEuro(grossProfit)} EUR / ${grossMargin.toFixed(0)}%`} tone={grossMargin >= 65 ? "green" : grossMargin >= 45 ? "amber" : "red"} />
            </div>

            <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
              <div className="rounded-lg border border-amber-200 bg-white p-4">
                <h3 className="font-bold text-slate-950">Interni troškovni parametri</h3>
                <div className="mt-4 grid gap-4">
                  <MoneyInput label="OpenAI / AI trošak po minuti" value={openAiCostPerMinute} onChange={setOpenAiCostPerMinute} />
                  <MoneyInput label="Telefonija po minuti" value={telephonyCostPerMinute} onChange={setTelephonyCostPerMinute} />
                  <MoneyInput label="Fiksni mjesečni trošak po klijentu" value={opsCostMonthly} onChange={setOpsCostMonthly} />
                </div>
              </div>

              <div className="rounded-lg border border-amber-200 bg-white p-4">
                <h3 className="font-bold text-slate-950">Kako čitati ovu procjenu</h3>
                <div className="mt-3 grid gap-3 text-sm leading-6 text-slate-600">
                  <div className="flex gap-2">
                    <TrendingUp className="mt-1 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>Za prodaju gledaj mjesečni prihod, setup fee i koliko je klijent blizu limita.</span>
                  </div>
                  <div className="flex gap-2">
                    <ShieldCheck className="mt-1 h-4 w-4 shrink-0 text-blue-600" />
                    <span>Ako je marža preniska, ponudi veći paket ili prilagodi cijenu prije slanja ponude.</span>
                  </div>
                  <div className="flex gap-2">
                    <MonitorSmartphone className="mt-1 h-4 w-4 shrink-0 text-slate-600" />
                    <span>Prije pokazivanja ekrana klijentu klikni “Sakrij internu maržu”.</span>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">
          Interni troškovi i marža su sakriveni. Ovaj prikaz možeš koristiti tijekom razgovora s klijentom.
        </div>
      )}
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  suffix,
  onChange
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-semibold text-slate-700">{label}</span>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold text-slate-950">
          {value.toLocaleString("hr-HR")} {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-blue-600"
      />
      <div className="flex justify-between text-xs text-slate-400">
        <span>
          {min} {suffix}
        </span>
        <span>
          {max.toLocaleString("hr-HR")} {suffix}
        </span>
      </div>
    </label>
  );
}

function PublicMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/10 p-3">
      <div className="text-xs text-blue-100">{label}</div>
      <div className="mt-1 text-lg font-bold text-white">{value}</div>
    </div>
  );
}

function InternalNumber({ label, value, tone }: { label: string; value: string; tone: "blue" | "amber" | "green" | "red" }) {
  const classes = {
    blue: "border-blue-200 bg-blue-50 text-blue-800",
    amber: "border-amber-200 bg-amber-50 text-amber-800",
    green: "border-emerald-200 bg-emerald-50 text-emerald-800",
    red: "border-red-200 bg-red-50 text-red-800"
  };

  return (
    <div className={`rounded-lg border p-4 ${classes[tone]}`}>
      <div className="text-sm font-medium opacity-80">{label}</div>
      <div className="mt-1 text-2xl font-black tracking-tight">{value}</div>
    </div>
  );
}

function MoneyInput({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="grid gap-2 text-sm font-semibold text-slate-700">
      {label}
      <div className="flex items-center rounded-md border border-slate-200 bg-white focus-within:ring-2 focus-within:ring-amber-200">
        <input
          type="number"
          min={0}
          step={0.01}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          className="h-10 min-w-0 flex-1 rounded-l-md px-3 outline-none"
        />
        <span className="border-l border-slate-200 px-3 text-sm text-slate-500">EUR</span>
      </div>
    </label>
  );
}

function centsToEuro(cents: number) {
  return cents / 100;
}

function formatEuro(value: number) {
  return value.toLocaleString("hr-HR", {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  });
}
