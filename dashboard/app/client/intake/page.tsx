import { redirect } from "next/navigation";
import { CheckCircle2, Clock3, Inbox, Phone, RotateCcw, Search } from "lucide-react";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateTime, formatDuration } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { PageHeader } from "@/components/dashboard/PageHeader";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { markIntakeReviewedAction, markIntakeUnreviewedAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function ClientIntakePage({
  searchParams
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "CLIENT") redirect("/overview");
  if (!session.clientId) redirect("/login");

  const params = await searchParams;
  const activeStatus = params.status === "done" ? "done" : params.status === "all" ? "all" : "open";
  const query = String(params.q || "").trim();

  const client = await prisma.client.findUnique({
    where: { id: session.clientId },
    select: { businessName: true, productType: true }
  });
  if (!client) redirect("/login");
  if (client.productType !== "INTAKE_RECEPTIONIST") redirect("/client/calls");

  const calls = await prisma.call.findMany({
    where: {
      clientId: session.clientId,
      ...(activeStatus === "open" ? { reviewedAt: null } : activeStatus === "done" ? { reviewedAt: { not: null } } : {})
    },
    take: 100,
    orderBy: { startedAt: "desc" }
  });

  const filteredCalls = query
    ? calls.filter((call) => searchableCallText(call).includes(query.toLowerCase()))
    : calls;

  const todayStart = startOfDay(new Date());
  const openCount = await prisma.call.count({ where: { clientId: session.clientId, reviewedAt: null } });
  const todayCount = await prisma.call.count({ where: { clientId: session.clientId, startedAt: { gte: todayStart } } });
  const doneCount = await prisma.call.count({ where: { clientId: session.clientId, reviewedAt: { not: null } } });

  return (
    <div className="grid gap-5">
      <PageHeader
        eyebrow="Zaprimljeni upiti"
        title="Inbox zaprimljenih upita"
        description="Ovdje se pojavljuju poruke koje je AI zaprimio kada se tim nije stigao javiti ili kada je trebalo zapisati važan upit."
      />

      <div className="grid gap-3 md:grid-cols-4">
        <MetricCard label="Otvoreni upiti" value={openCount} tone={openCount ? "amber" : "green"} hint="Još nisu označeni kao riješeni." />
        <MetricCard label="Danas zaprimljeno" value={todayCount} tone="blue" />
        <MetricCard label="Riješeni upiti" value={doneCount} />
        <MetricCard label="U prikazu" value={filteredCalls.length} />
      </div>

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            <FilterLink href="/client/intake?status=open" active={activeStatus === "open"} label="Otvoreni" />
            <FilterLink href="/client/intake?status=done" active={activeStatus === "done"} label="Riješeni" />
            <FilterLink href="/client/intake?status=all" active={activeStatus === "all"} label="Svi upiti" />
          </div>
          <form className="relative w-full lg:w-80">
            <input type="hidden" name="status" value={activeStatus} />
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              name="q"
              defaultValue={query}
              placeholder="Pretraži ime, broj ili razlog..."
              className="h-10 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-slate-300"
            />
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4">
        {filteredCalls.map((call) => {
          const summary = normalizeSummary(call.summary);
          const transcriptPreview = transcriptToText(call.transcript);
          const reviewed = Boolean(call.reviewedAt);
          const markReviewed = markIntakeReviewedAction.bind(null, call.id);
          const markUnreviewed = markIntakeUnreviewedAction.bind(null, call.id);

          return (
            <Card key={call.id} className={reviewed ? "border-emerald-100 bg-emerald-50/20" : "border-amber-100 bg-white"}>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CardTitle className="flex flex-wrap items-center gap-2">
                      <Inbox className="h-5 w-5 text-blue-600" />
                      {summary.reason || summary.shortSummary || "Zaprimljen upit"}
                    </CardTitle>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-4 w-4" />
                        {summary.callerPhone || call.callerPhone || "Nepoznat broj"}
                      </span>
                      <span>·</span>
                      <span>{formatDateTime(call.startedAt)}</span>
                      <span>·</span>
                      <span>{formatDuration(call.durationSeconds)}</span>
                    </div>
                  </div>
                  <StatusBadge tone={reviewed ? "green" : "amber"}>
                    {reviewed ? "Riješeno" : "Novo / za obradu"}
                  </StatusBadge>
                </div>
              </CardHeader>
              <CardContent className="grid gap-4">
                <div className="grid gap-3 lg:grid-cols-[1fr_280px]">
                  <div className="rounded-lg border border-slate-200 bg-white p-4">
                    <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Sažetak poruke</div>
                    <p className="mt-2 text-sm leading-6 text-slate-700">
                      {summary.shortSummary || transcriptPreview || "AI još nije spremio sažetak za ovaj poziv."}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Podaci za tim</div>
                    <dl className="mt-3 grid gap-2 text-sm">
                      <InfoRow label="Ime" value={summary.callerName || "-"} />
                      <InfoRow label="Kontakt" value={summary.callerPhone || call.callerPhone || "-"} />
                      <InfoRow label="Željeno vrijeme" value={summary.desiredTime || "-"} />
                      <InfoRow label="Sljedeći korak" value={summary.nextStep || "Provjeriti upit i kontaktirati osobu ako je potrebno."} />
                    </dl>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-500">
                    <Clock3 className="h-4 w-4" />
                    {reviewed ? `Riješeno: ${formatDateTime(call.reviewedAt!)}` : "Čeka ljudsku provjeru"}
                  </div>
                  {reviewed ? (
                    <form action={markUnreviewed}>
                      <button className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" type="submit">
                        <RotateCcw className="h-4 w-4" />
                        Vrati u obradu
                      </button>
                    </form>
                  ) : (
                    <form action={markReviewed}>
                      <button className="inline-flex items-center gap-2 rounded-md bg-slate-950 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800" type="submit">
                        <CheckCircle2 className="h-4 w-4" />
                        Označi riješeno
                      </button>
                    </form>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}

        {!filteredCalls.length ? (
          <Card>
            <CardContent className="py-10">
              <EmptyState
                title="Nema upita u ovom prikazu"
                description="Kada AI zaprimi poruku pozivatelja, prikazat će se ovdje s kratkim sažetkom i sljedećim korakom."
              />
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function FilterLink({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <a
      href={href}
      className={`rounded-md px-3 py-2 text-sm font-semibold transition ${
        active ? "bg-slate-950 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
      }`}
    >
      {label}
    </a>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1">
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="font-medium leading-5 text-slate-800">{value}</dd>
    </div>
  );
}

function normalizeSummary(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as {
    shortSummary?: string;
    callerName?: string;
    callerPhone?: string;
    reason?: string;
    desiredTime?: string;
    nextStep?: string;
  };
}

function transcriptToText(value: unknown) {
  if (!Array.isArray(value)) return "";
  return value
    .slice(-4)
    .map((item: any) => `${item.role === "assistant" ? "AI" : "Pozivatelj"}: ${item.text || ""}`)
    .join(" ");
}

function searchableCallText(call: any) {
  const summary = normalizeSummary(call.summary);
  return [
    call.callerPhone,
    summary.shortSummary,
    summary.callerName,
    summary.callerPhone,
    summary.reason,
    summary.desiredTime,
    summary.nextStep,
    transcriptToText(call.transcript)
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
