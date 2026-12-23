"use client";

import { useMemo, useState } from "react";

type PlanOption = {
  id: string;
  name: string;
  productType: "APPOINTMENT_RECEPTIONIST" | "RESTAURANT_RECEPTIONIST" | "INTAKE_RECEPTIONIST" | "WHATSAPP_SUPPORT";
  includedMinutes: number;
  monthlyPriceCents: number;
  smsRemindersEnabled: boolean;
};

type Props = {
  plans: PlanOption[];
  defaultProductType: PlanOption["productType"];
  defaultPlanId: string;
  smsRemindersEnabled: boolean;
  smsReminderMessageTemplate: string;
  smsReminderSender: string;
};

export function PlanSmsFields({
  plans,
  defaultProductType,
  defaultPlanId,
  smsRemindersEnabled,
  smsReminderMessageTemplate,
  smsReminderSender
}: Props) {
  const [selectedProductType, setSelectedProductType] = useState(defaultProductType);
  const [selectedPlanId, setSelectedPlanId] = useState(defaultPlanId);
  const [smsEnabled, setSmsEnabled] = useState(smsRemindersEnabled);
  const visiblePlans = useMemo(
    () => plans.filter((plan) => plan.productType === selectedProductType),
    [plans, selectedProductType]
  );
  const selectedPlan = useMemo(
    () => visiblePlans.find((plan) => plan.id === selectedPlanId) || null,
    [visiblePlans, selectedPlanId]
  );
  const smsAllowed = Boolean(selectedPlan?.smsRemindersEnabled);

  return (
    <div className="grid gap-4">
      <label className="grid gap-2 text-sm font-medium text-slate-700">
        Proizvod
        <select
          name="productType"
          value={selectedProductType}
          onChange={(event) => {
            const productType = event.target.value as PlanOption["productType"];
            const firstPlan = plans.find((plan) => plan.productType === productType);
            setSelectedProductType(productType);
            setSelectedPlanId(firstPlan?.id || "");
            setSmsEnabled(false);
          }}
          className="h-10 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300"
        >
          <option value="APPOINTMENT_RECEPTIONIST">AI recepcionar za termine</option>
          <option value="RESTAURANT_RECEPTIONIST">AI recepcionar za restorane</option>
          <option value="INTAKE_RECEPTIONIST">AI zaprimanje upita</option>
          <option value="WHATSAPP_SUPPORT">WhatsApp AI support</option>
        </select>
        <span className="text-xs font-normal text-slate-500">
          Prikazuju se samo paketi namijenjeni odabranom proizvodu.
        </span>
      </label>

      <label className="grid gap-2 text-sm font-medium text-slate-700">
        Paket
        <select
          name="planId"
          value={selectedPlanId}
          onChange={(event) => {
            const planId = event.target.value;
            const nextPlan = visiblePlans.find((plan) => plan.id === planId);
            setSelectedPlanId(planId);
            if (!nextPlan?.smsRemindersEnabled) setSmsEnabled(false);
          }}
          className="h-10 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300"
        >
          <option value="">Bez paketa</option>
          {visiblePlans.map((plan) => (
            <option key={plan.id} value={plan.id}>
              {plan.name} - {plan.includedMinutes} min - {formatEuro(plan.monthlyPriceCents)} EUR/mj
            </option>
          ))}
        </select>
      </label>

      <div className="grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-4">
        <div>
          <div className="text-sm font-semibold text-slate-950">SMS podsjetnici termina</div>
          <p className="mt-1 text-sm text-slate-500">
            Worker jednom dnevno salje SMS za potvrdene termine koji su sutra po vremenskoj zoni klijenta.
          </p>
          {!smsAllowed ? (
            <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
              SMS podsjetnici nisu ukljuceni u odabrani paket. Promijeni paket na Pro/Premium ili ukljuci tu opciju u Paketi.
            </p>
          ) : null}
        </div>
        <label className={`flex items-center gap-2 text-sm font-medium ${smsAllowed ? "text-slate-700" : "text-slate-400"}`}>
          <input
            name="smsRemindersEnabled"
            type="checkbox"
            checked={smsAllowed && smsEnabled}
            onChange={(event) => setSmsEnabled(event.target.checked)}
            disabled={!smsAllowed}
          />
          Ukljuci SMS podsjetnike za ovog klijenta
        </label>
        <label className="grid gap-2 text-sm font-medium text-slate-700">
          SMS poruka podsjetnika
          <textarea
            name="smsReminderMessageTemplate"
            defaultValue={smsReminderMessageTemplate}
            rows={4}
            className="rounded-md border border-slate-200 px-3 py-2 outline-none focus:ring-2 focus:ring-slate-300"
          />
        </label>
        <label className="grid gap-2 text-sm font-medium text-slate-700">
          SMS sender
          <input
            name="smsReminderSender"
            defaultValue={smsReminderSender}
            maxLength={11}
            placeholder="Automatski iz naziva biznisa"
            className="h-10 min-w-0 rounded-md border border-slate-200 px-3 outline-none focus:ring-2 focus:ring-slate-300"
          />
        </label>
        <p className="text-xs text-slate-500">
          Sender je naziv koji korisnik vidi kao posiljatelja SMS-a. Dostupne oznake u poruci: {"{businessName}"}, {"{time}"}, {"{serviceName}"}, {"{customerName}"}, {"{serviceLine}"}, {"{customerLine}"}.
        </p>
      </div>
    </div>
  );
}

function formatEuro(cents: number) {
  return (cents / 100).toFixed(0);
}
