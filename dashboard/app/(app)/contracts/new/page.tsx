import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ContractForm } from "../ContractForm";
import { requireAdminPermission } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function NewContractPage() {
  await requireAdminPermission("CONTRACTS");
  const clients = await prisma.client.findMany({
    where: { isActive: true },
    orderBy: { businessName: "asc" },
    select: {
      id: true,
      businessName: true,
      phoneNumber: true,
      productType: true,
      plan: {
        select: {
          name: true,
          monthlyPriceCents: true,
          setupFeeCents: true,
          includedMinutes: true,
          overagePriceCentsPerMinute: true
        }
      }
    }
  });

  return (
    <div className="grid gap-5">
      <div>
        <Link href="/contracts" className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-950">
          <ArrowLeft className="h-4 w-4" />
          Natrag na ugovore
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">Novi ugovor</h1>
        <p className="text-sm text-slate-500">Odaberi klijenta i provjeri podatke prije generiranja PDF-a.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Podaci ugovora</CardTitle>
        </CardHeader>
        <CardContent>
          <ContractForm clients={clients} />
        </CardContent>
      </Card>
    </div>
  );
}
