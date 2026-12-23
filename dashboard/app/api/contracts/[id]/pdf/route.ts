import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { createContractPdf } from "@/lib/contract-pdf";
import { writeAuditLog } from "@/lib/audit";
import { hasAdminPermission } from "@/lib/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!hasAdminPermission(session, "CONTRACTS")) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { id } = await params;
  const contract = await prisma.contract.findUnique({ where: { id } });
  if (!contract) return new Response("Ugovor nije pronađen.", { status: 404 });

  const pdf = await createContractPdf(contract);
  await writeAuditLog({
    session,
    action: "contract.pdf_downloaded",
    entityType: "Contract",
    entityId: contract.id,
    entityLabel: contract.contractNumber
  });

  const filename = safeFilename(`${contract.contractNumber}-${contract.clientLegalName}.pdf`);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store"
    }
  });
}

function safeFilename(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-");
}
