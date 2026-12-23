import Link from "next/link";
import { Mail, MessageSquareText, Phone, Trash2 } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireAdminPermission } from "@/lib/permissions";
import { formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmSubmitButton } from "@/components/ConfirmSubmitButton";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { deleteContactMessageAction, updateContactMessageAction } from "./actions";

export const dynamic = "force-dynamic";

type SearchParams = {
  status?: string;
  saved?: string;
  deleted?: string;
};

const statusTabs = [
  { value: "", label: "Sve" },
  { value: "NEW", label: "Novo" },
  { value: "CONTACTED", label: "U obradi" },
  { value: "QUALIFIED", label: "Dogovoreno" },
  { value: "LOST", label: "Arhivirano" }
];

export default async function ContactMessagesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAdminPermission("LEADS");
  const params = await searchParams;
  const selectedStatus = params.status || "";
  const where = {
    source: "landing",
    ...(selectedStatus ? { status: selectedStatus as any } : {})
  };

  const [messages, stats] = await Promise.all([
    prisma.lead.findMany({
      where,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 120
    }),
    prisma.lead.groupBy({
      by: ["status"],
      where: { source: "landing" },
      _count: { _all: true }
    })
  ]);

  const statMap = Object.fromEntries(stats.map((item) => [item.status, item._count._all]));
  const total = stats.reduce((sum, item) => sum + item._count._all, 0);

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Kontakt forma"
        title="Poruke sa stranice"
        description="Ovdje dolaze samo upiti koje ljudi pošalju preko kontakt forme na VoxRelay landing pageu."
      />

      <div className="grid gap-3 md:grid-cols-4">
        <MetricCard label="Ukupno poruka" value={total} tone="blue" />
        <MetricCard label="Novo" value={statMap.NEW || 0} tone={(statMap.NEW || 0) ? "amber" : "default"} />
        <MetricCard label="U obradi" value={statMap.CONTACTED || 0} />
        <MetricCard label="Dogovoreno" value={statMap.QUALIFIED || 0} tone={(statMap.QUALIFIED || 0) ? "green" : "default"} />
      </div>

      {params.saved ? <Banner tone="green">Poruka je ažurirana.</Banner> : null}
      {params.deleted ? <Banner tone="green">Poruka je obrisana.</Banner> : null}

      <Card>
        <CardContent className="flex flex-wrap gap-2 py-4 text-sm">
          {statusTabs.map((tab) => (
            <FilterLink
              key={tab.value || "all"}
              label={tab.label}
              href={tab.value ? `/messages?status=${tab.value}` : "/messages"}
              active={selectedStatus === tab.value}
            />
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4">
        {messages.map((message) => {
          const updateMessage = updateContactMessageAction.bind(null, message.id);
          const deleteMessage = deleteContactMessageAction.bind(null, message.id);
          const mailSubject = `Upit preko VoxRelay stranice - ${message.company || message.name}`;
          const mailBody = `Pozdrav ${message.name},%0D%0A%0D%0Ahvala na upitu preko VoxRelay stranice.%0D%0A%0D%0A`;

          return (
            <Card key={message.id} className="overflow-hidden">
              <CardHeader className="border-b border-slate-100 bg-white">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>{message.name}</CardTitle>
                      <StatusBadge tone={statusTone(message.status)}>{statusLabel(message.status)}</StatusBadge>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
                      {message.company ? <span>{message.company}</span> : null}
                      <span>{formatDateTime(message.createdAt)}</span>
                    </div>
                  </div>
                  <form action={deleteMessage}>
                    <ConfirmSubmitButton
                      message={`Obrisati poruku od ${message.name}?`}
                      variant="outline"
                      className="h-9 border-red-200 px-3 text-xs text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="mr-1 h-3.5 w-3.5" />
                      Obriši
                    </ConfirmSubmitButton>
                  </form>
                </div>
              </CardHeader>
              <CardContent className="grid gap-4 p-5">
                <div className="grid gap-3 lg:grid-cols-[260px_minmax(0,1fr)]">
                  <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
                    {message.email ? (
                      <a className="flex items-center gap-2 font-semibold text-blue-700 hover:text-blue-900" href={`mailto:${message.email}?subject=${encodeURIComponent(mailSubject)}&body=${mailBody}`}>
                        <Mail className="h-4 w-4" />
                        {message.email}
                      </a>
                    ) : (
                      <span className="flex items-center gap-2 text-slate-500">
                        <Mail className="h-4 w-4" />
                        Nema emaila
                      </span>
                    )}
                    {message.phone ? (
                      <a className="flex items-center gap-2 font-semibold text-slate-800 hover:text-slate-950" href={`tel:${message.phone}`}>
                        <Phone className="h-4 w-4" />
                        {message.phone}
                      </a>
                    ) : (
                      <span className="flex items-center gap-2 text-slate-500">
                        <Phone className="h-4 w-4" />
                        Nema telefona
                      </span>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-4">
                    <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-950">
                      <MessageSquareText className="h-4 w-4 text-blue-700" />
                      Poruka
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">
                      {message.message || "Osoba nije upisala dodatnu poruku."}
                    </p>
                  </div>
                </div>

                <form action={updateMessage} className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 lg:grid-cols-[190px_170px_1fr_auto]">
                  <label className="grid gap-1 text-sm font-medium text-slate-700">
                    Status
                    <select name="status" defaultValue={message.status} className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200">
                      <option value="NEW">Novo</option>
                      <option value="CONTACTED">U obradi</option>
                      <option value="QUALIFIED">Dogovoren razgovor</option>
                      <option value="LOST">Arhivirano</option>
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm font-medium text-slate-700">
                    Follow-up
                    <input
                      name="followUpAt"
                      type="date"
                      defaultValue={message.followUpAt ? message.followUpAt.toISOString().slice(0, 10) : ""}
                      className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200"
                    />
                  </label>
                  <label className="grid gap-1 text-sm font-medium text-slate-700">
                    Bilješka
                    <input
                      name="note"
                      defaultValue={message.note || ""}
                      placeholder="npr. poslati ponudu, nazvati popodne..."
                      className="h-10 rounded-md border border-slate-200 bg-white px-3 outline-none focus:ring-2 focus:ring-blue-200"
                    />
                  </label>
                  <Button type="submit" className="self-end">
                    Spremi
                  </Button>
                </form>
              </CardContent>
            </Card>
          );
        })}

        {!messages.length ? (
          <Card>
            <CardContent>
              <EmptyState
                title="Nema poruka za ovaj filter"
                description="Kad netko ispuni kontakt formu na stranici, poruka će se pojaviti ovdje."
              />
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function Banner({ tone, children }: { tone: "green"; children: React.ReactNode }) {
  return <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{children}</div>;
}

function FilterLink({ label, href, active }: { label: string; href: string; active: boolean }) {
  return (
    <Link
      href={href}
      className={`rounded-full px-3 py-1 font-medium transition ${
        active ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
      }`}
    >
      {label}
    </Link>
  );
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    NEW: "Novo",
    CONTACTED: "U obradi",
    QUALIFIED: "Dogovoreno",
    WON: "Dobiveno",
    LOST: "Arhivirano"
  };
  return labels[status] || status;
}

function statusTone(status: string): "slate" | "blue" | "green" | "amber" | "red" {
  if (status === "NEW") return "amber";
  if (status === "CONTACTED") return "blue";
  if (status === "QUALIFIED" || status === "WON") return "green";
  if (status === "LOST") return "slate";
  return "slate";
}
