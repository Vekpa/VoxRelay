import { prisma } from "@/lib/db";
import { requireAdminPermission } from "@/lib/permissions";
import { PricingCalculator } from "./PricingCalculator";

export const dynamic = "force-dynamic";

export default async function CalculatorPage() {
  await requireAdminPermission("CALCULATOR");

  const plans = await prisma.plan.findMany({
    where: { isActive: true },
    orderBy: [{ productType: "asc" }, { sortOrder: "asc" }, { monthlyPriceCents: "asc" }],
    select: {
      id: true,
      name: true,
      code: true,
      productType: true,
      description: true,
      monthlyPriceCents: true,
      setupFeeCents: true,
      includedMinutes: true,
      overagePriceCentsPerMinute: true,
      smsRemindersEnabled: true,
      advancedVoiceEnabled: true,
      crmEnabled: true,
      prioritySupportEnabled: true
    }
  });

  return <PricingCalculator plans={plans} />;
}
