import Link from "next/link";
import { prisma } from "@/lib/db";
import { formatDateTime, formatDuration } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { markCallReviewedAction, markCallUnreviewedAction, updateCallReviewAction } from "./actions";
import { hasAdminPermission, requireAdminPermission } from "@/lib/permissions";
import { AddAppointmentFromCallForm } from "./AddAppointmentFromCallForm";

export const dynamic = "force-dynamic";

const priorityRank: Record<string, number> = {
  HIGH: 3,
  NORMAL: 2,
  LOW: 1
};

export default async function CallsPage({
  searchParams
}: {
  searchParams: Promise<{ review?: string; filter?: string }>;
}) {
  const session = await requireAdminPermission("CALLS");
  const canAddAppointments = hasAdminPermission(session, "APPOINTMENTS");
  const params = await searchParams;
  const activeFilter = callFilter(params.filter, params.review);
  const calls = await prisma.call.findMany({
    take: 100,
    orderBy: { startedAt: "desc" },
    include: {
      client: {
        include: {
          services: {
            where: { isActive: true },
            orderBy: { name: "asc" },
            select: {
              id: true,
              name: true,
              durationMinutes: true
            }
          }
        }
      },
      appointments: {
        include: { service: true }
      },
      restaurantReservations: {
        include: {
          preferredArea: true,
          tables: {
            include: { table: true }
          }
        }
      }
    }
  });

  const enrichedCalls = calls
    .map((call) => ({
      call,
      summary: normalizeSummary(call.summary),
      transcript: Array.isArray(call.transcript) ? call.transcript : [],
      reviewReasons: reviewReasonsForCall(call)
    }))
    .sort((left, right) => {
      const leftNeedsReview = left.reviewReasons.length && !left.call.reviewedAt ? 1 : 0;
      const rightNeedsReview = right.reviewReasons.length && !right.call.reviewedAt ? 1 : 0;
      if (leftNeedsReview !== rightNeedsReview) return rightNeedsReview - leftNeedsReview;

      const priorityDiff =
        (priorityRank[right.call.reviewPriority] || 0) -
        (priorityRank[left.call.reviewPriority] || 0);
      if (priorityDiff) return priorityDiff;

      return right.call.startedAt.getTime() - left.call.startedAt.getTime();
    });

  const reviewCount = enrichedCalls.filter((item) => item.reviewReasons.length && !item.call.reviewedAt).length;
  const reviewedCount = enrichedCalls.filter((item) => item.reviewReasons.length && item.call.reviewedAt).length;
  const okCount = enrichedCalls.filter((item) => !item.reviewReasons.length).length;
  const visibleCalls = enrichedCalls.filter((item) => {
    if (activeFilter === "needs_review") return item.reviewReasons.length && !item.call.reviewedAt;
    if (activeFilter === "reviewed") return item.reviewReasons.length && item.call.reviewedAt;
    if (activeFilter === "ok") return !item.reviewReasons.length;
    return true;
  });

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">Pozivi</h1>
          <p className="text-sm text-slate-500">
            Transkripti, sažeci, povezani termini i pozivi koji trebaju provjeru.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className={filterClass(activeFilter === "all")} href="/calls?filter=all">
            Svi pozivi
          </Link>
          <Link className={filterClass(activeFilter === "needs_review")} href="/calls?filter=needs_review">
            Za provjeru ({reviewCount})
          </Link>
          <Link className={filterClass(activeFilter === "reviewed")} href="/calls?filter=reviewed">
            Pregledani ({reviewedCount})
          </Link>
          <Link className={filterClass(activeFilter === "ok")} href="/calls?filter=ok">
            OK / ne treba provjeru ({okCount})
          </Link>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <Metric label="Prikazano poziva" value={visibleCalls.length} />
        <Metric label="Za provjeru" value={reviewCount} />
        <Metric label="Bez rezervacije" value={enrichedCalls.filter((item) => bookingCount(item.call) === 0).length} />
        <Metric label="Bez sažetka" value={enrichedCalls.filter((item) => !item.summary.shortSummary).length} />
      </div>

      <div className="grid gap-4">
        {visibleCalls.map(({ call, summary, transcript, reviewReasons }) => {
          const markReviewed = markCallReviewedAction.bind(null, call.id);
          const markUnreviewed = markCallUnreviewedAction.bind(null, call.id);
          const updateReview = updateCallReviewAction.bind(null, call.id);
          const needsReview = Boolean(reviewReasons.length && !call.reviewedAt);

          return (
            <Card key={call.id} className={needsReview ? "border-amber-200" : undefined}>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle>{call.client?.businessName || "Nepoznat klijent"}</CardTitle>
                    <p className="mt-1 text-sm text-slate-500">
                      {formatDateTime(call.startedAt)} - {formatDuration(call.durationSeconds)} - {callStatusLabel(call.status)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">
                      {bookingCount(call)} {call.client?.productType === "RESTAURANT_RECEPTIONIST" ? "rezervacija" : "termin(a)"}
                    </span>
                    {reviewReasons.length ? (
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-semibold ${
                          call.reviewedAt ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {call.reviewedAt ? "Pregledano" : "Provjeri"}
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">
                        OK
                      </span>
                    )}
                    <span className={`rounded-full px-2 py-1 text-xs font-semibold ${priorityClass(call.reviewPriority)}`}>
                      {priorityLabel(call.reviewPriority)}
                    </span>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="grid gap-4">
                {reviewReasons.length ? (
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="text-sm font-semibold text-amber-950">Razlog za provjeru</div>
                      {call.reviewedAt ? (
                        <form action={markUnreviewed}>
                          <Button type="submit" variant="outline" className="h-8 px-3 text-xs">
                            Vrati u provjeru
                          </Button>
                        </form>
                      ) : (
                        <form action={markReviewed}>
                          <Button type="submit" className="h-8 px-3 text-xs">
                            Označi pregledano
                          </Button>
                        </form>
                      )}
                    </div>
                    {call.reviewedAt ? (
                      <p className="mt-2 text-xs text-amber-800">Pregledano: {formatDateTime(call.reviewedAt)}</p>
                    ) : null}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {reviewReasons.map((reason) => (
                        <span key={reason} className="rounded-full bg-white px-2 py-1 text-xs font-semibold text-amber-800">
                          {reason}
                        </span>
                      ))}
                    </div>
                    <form
                      key={`${call.id}-${call.reviewPriority}-${call.reviewNote || ""}`}
                      action={updateReview}
                      className="mt-3 grid gap-2 md:grid-cols-[160px_1fr_auto]"
                    >
                      <label className="grid gap-1 text-xs font-semibold text-amber-950">
                        Prioritet
                        <select
                          key={`${call.id}-priority-${call.reviewPriority}`}
                          name="reviewPriority"
                          defaultValue={call.reviewPriority}
                          className="h-9 rounded-md border border-amber-200 bg-white px-2 text-sm text-slate-800"
                        >
                          <option value="LOW">Nizak</option>
                          <option value="NORMAL">Normalan</option>
                          <option value="HIGH">Visok</option>
                        </select>
                      </label>
                      <label className="grid gap-1 text-xs font-semibold text-amber-950">
                        Bilješka
                        <input
                          name="reviewNote"
                          defaultValue={call.reviewNote || ""}
                          className="h-9 rounded-md border border-amber-200 bg-white px-2 text-sm text-slate-800"
                          placeholder="Npr. nazvati klijenta ili provjeriti termin"
                        />
                      </label>
                      <Button type="submit" variant="outline" className="self-end">
                        Spremi
                      </Button>
                    </form>
                    {call.reviewNote ? <p className="mt-2 text-xs text-amber-900">Bilješka: {call.reviewNote}</p> : null}
                  </div>
                ) : null}

                {canAddAppointments &&
                call.client?.productType === "APPOINTMENT_RECEPTIONIST" &&
                !call.appointments.length ? (
                  <AddAppointmentFromCallForm
                    callId={call.id}
                    services={call.client.services}
                    defaultName={summary.callerName || ""}
                    defaultPhone={summary.callerPhone || call.callerPhone || ""}
                    defaultNotes={defaultAppointmentNote(summary)}
                  />
                ) : null}

                <div className="rounded-md bg-slate-50 p-4">
                  <div className="text-sm font-semibold text-slate-700">Sažetak</div>
                  <p className="mt-1 text-sm text-slate-600">{summary.shortSummary || "Nema sažetka."}</p>
                  <div className="mt-3 grid gap-1 text-xs text-slate-500 md:grid-cols-2">
                    <div>Ime: {summary.callerName || "-"}</div>
                    <div>Telefon: {summary.callerPhone || call.callerPhone || "-"}</div>
                    <div>Razlog: {summary.reason || "-"}</div>
                    <div>Željeno vrijeme: {summary.desiredTime || "-"}</div>
                    <div className="md:col-span-2">Sljedeći korak: {summary.nextStep || "-"}</div>
                  </div>
                </div>

                {call.appointments.length ? (
                  <div className="grid gap-2">
                    <div className="text-sm font-semibold text-slate-700">Povezani termini</div>
                    {call.appointments.map((appointment) => (
                      <div key={appointment.id} className="rounded-md border border-slate-200 bg-white p-3 text-sm">
                        <div className="font-semibold text-slate-950">
                          {formatDateTime(appointment.startsAt)} - {appointment.service?.name || "Bez usluge"}
                        </div>
                        <div className="mt-1 text-slate-500">
                          {appointment.customerName || "Bez imena"} - {appointment.customerPhone || "bez telefona"} - {appointment.status}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                {call.restaurantReservations.length ? (
                  <div className="grid gap-2">
                    <div className="text-sm font-semibold text-slate-700">Povezane restoranske rezervacije</div>
                    {call.restaurantReservations.map((reservation) => (
                      <div key={reservation.id} className="rounded-md border border-slate-200 bg-white p-3 text-sm">
                        <div className="font-semibold text-slate-950">
                          {formatDateTime(reservation.startsAt)} - {reservation.partySize} gostiju
                        </div>
                        <div className="mt-1 text-slate-500">
                          {reservation.customerName || "Bez imena"} - {reservation.customerPhone || "bez telefona"} - {reservation.status}
                        </div>
                        <div className="mt-1 text-xs text-slate-400">
                          {reservation.tables.length
                            ? `Stol ${reservation.tables.map((item) => item.table.name).join(" + ")}`
                            : reservation.preferredArea?.name || "Stol još nije dodijeljen"}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                <details className="rounded-md border border-slate-200 bg-white p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-slate-700">Transkript</summary>
                  <div className="mt-3 grid gap-2">
                    {transcript.map((item, index) => {
                      const line = item as { role?: string; text?: string };
                      return (
                        <div key={index} className="text-sm">
                          <span className="font-semibold text-slate-950">{line.role || "unknown"}:</span>{" "}
                          <span className="text-slate-600">{line.text || ""}</span>
                        </div>
                      );
                    })}
                    {!transcript.length ? <p className="text-sm text-slate-500">Nema transkripta.</p> : null}
                  </div>
                </details>
              </CardContent>
            </Card>
          );
        })}
        {!visibleCalls.length ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-slate-500">
              {activeFilter === "needs_review" ? "Nema poziva koji trebaju provjeru." : "Nema poziva za ovaj filter."}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function reviewReasonsForCall(call: {
  status: string;
  durationSeconds: number | null;
  summary: unknown;
  transcript: unknown;
  appointments: unknown[];
  restaurantReservations: unknown[];
}) {
  const summary = normalizeSummary(call.summary);
  const transcript = Array.isArray(call.transcript) ? call.transcript : [];
  const reasons = [];

  if (call.status !== "COMPLETED") reasons.push("poziv nije završen normalno");
  if (!summary.shortSummary) reasons.push("nema sažetka");
  if (!transcript.length) reasons.push("nema transkripta");
  if ((call.durationSeconds || 0) > 20 && bookingCount(call) === 0) {
    reasons.push("nema povezane rezervacije");
  }
  if ((call.durationSeconds || 0) > 0 && (call.durationSeconds || 0) < 10) reasons.push("vrlo kratak poziv");
  if (summary.nextStep && /jav|kontakt|provjer|naknad/i.test(summary.nextStep)) reasons.push("potreban follow-up");

  return reasons;
}

function bookingCount(call: { appointments: unknown[]; restaurantReservations: unknown[] }) {
  return call.appointments.length + call.restaurantReservations.length;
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

function defaultAppointmentNote(summary: {
  shortSummary?: string;
  reason?: string;
  desiredTime?: string;
  nextStep?: string;
}) {
  return [
    summary.reason ? `Razlog: ${summary.reason}` : "",
    summary.desiredTime ? `Željeno vrijeme iz poziva: ${summary.desiredTime}` : "",
    summary.shortSummary ? `Sažetak: ${summary.shortSummary}` : "",
    summary.nextStep ? `Sljedeći korak: ${summary.nextStep}` : ""
  ]
    .filter(Boolean)
    .join("\n");
}

function callStatusLabel(status: string) {
  const labels: Record<string, string> = {
    STARTED: "Započet",
    COMPLETED: "Završen",
    FAILED: "Greška",
    MISSED: "Propušten"
  };
  return labels[status] || status;
}

function priorityLabel(priority: string) {
  const labels: Record<string, string> = {
    LOW: "Nizak prioritet",
    NORMAL: "Normalan prioritet",
    HIGH: "Visok prioritet"
  };
  return labels[priority] || priority;
}

function priorityClass(priority: string) {
  if (priority === "HIGH") return "bg-red-50 text-red-700";
  if (priority === "LOW") return "bg-slate-100 text-slate-600";
  return "bg-blue-50 text-blue-700";
}

function filterClass(active: boolean) {
  return `rounded-md border px-3 py-2 text-sm font-semibold ${
    active
      ? "border-slate-950 bg-slate-950 text-white"
      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
  }`;
}

function callFilter(value?: string, legacyReview?: string) {
  if (legacyReview === "1") return "needs_review";
  if (value === "needs_review" || value === "reviewed" || value === "ok") return value;
  return "all";
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-sm text-slate-500">{label}</div>
        <div className="mt-1 text-2xl font-bold text-slate-950">{value}</div>
      </CardContent>
    </Card>
  );
}
