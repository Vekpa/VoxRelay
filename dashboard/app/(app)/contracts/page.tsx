import Link from "next/link";
import { FileDown, FilePlus2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonClassName } from "@/components/ui/button-variants";
import { requireAdminPermission } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function ContractsPage() {
  await requireAdminPermission("CONTRACTS");
  const contracts = await prisma.contract.findMany({
    include: {
      client: { select: { businessName: true } }
    },
    orderBy: { createdAt: "desc" }
  });

  const counts = contracts.reduce<Record<string, number>>((result, contract) => {
    result[contract.status] = (result[contract.status] || 0) + 1;
    return result;
  }, {});

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">Ugovori</h1>
          <p className="text-sm text-slate-500">Generiranje, verzije i statusi ugovora za klijente.</p>
        </div>
        <Link href="/contracts/new" className={buttonClassName()}>
          <FilePlus2 className="h-4 w-4" />
          Novi ugovor
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {["DRAFT", "SENT", "SIGNED", "ACTIVE", "EXPIRED"].map((status) => (
          <Card key={status}>
            <CardContent className="p-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{statusLabel(status)}</div>
              <div className="mt-1 text-2xl font-bold text-slate-950">{counts[status] || 0}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Svi ugovori</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Broj</th>
                  <th className="px-5 py-3">Klijent</th>
                  <th className="px-5 py-3">Paket</th>
                  <th className="px-5 py-3">Vrijednost</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Generirano</th>
                  <th className="px-5 py-3 text-right">Radnje</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {contracts.map((contract) => (
                  <tr key={contract.id} className="hover:bg-slate-50">
                    <td className="px-5 py-4 font-semibold text-slate-950">{contract.contractNumber}</td>
                    <td className="px-5 py-4">{contract.clientLegalName}</td>
                    <td className="px-5 py-4">{contract.planName || "-"}</td>
                    <td className="px-5 py-4">{euro(contract.monthlyPriceCents)} / mj</td>
                    <td className="px-5 py-4">
                      <span className={`rounded-full px-2 py-1 text-xs font-semibold ${statusClass(contract.status)}`}>
                        {statusLabel(contract.status)}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-slate-500">{date(contract.generatedAt)}</td>
                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-3">
                        <Link href={`/contracts/${contract.id}`} className="font-semibold text-slate-700 hover:underline">
                          Otvori
                        </Link>
                        <a href={`/api/contracts/${contract.id}/pdf`} className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline">
                          <FileDown className="h-4 w-4" />
                          PDF
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
                {!contracts.length ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                      Još nema generiranih ugovora.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function statusLabel(status: string) {
  return {
    DRAFT: "Nacrt",
    SENT: "Poslan",
    SIGNED: "Potpisan",
    ACTIVE: "Aktivan",
    EXPIRED: "Istekao",
    CANCELLED: "Otkazan"
  }[status] || status;
}

function statusClass(status: string) {
  if (status === "ACTIVE" || status === "SIGNED") return "bg-emerald-50 text-emerald-700";
  if (status === "SENT") return "bg-blue-50 text-blue-700";
  if (status === "EXPIRED" || status === "CANCELLED") return "bg-slate-100 text-slate-600";
  return "bg-amber-50 text-amber-700";
}

function euro(cents: number) {
  return new Intl.NumberFormat("hr-HR", { style: "currency", currency: "EUR" }).format(cents / 100);
}

function date(value: Date) {
  return new Intl.DateTimeFormat("hr-HR", { dateStyle: "medium" }).format(value);
}
