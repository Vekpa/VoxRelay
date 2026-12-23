import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdminPermission } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  await requireAdminPermission("AUDIT");
  const logs = await prisma.auditLog.findMany({
    take: 150,
    orderBy: { createdAt: "desc" }
  });

  const grouped = groupLogsByDay(logs);

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">Audit log</h1>
          <p className="text-sm text-slate-500">
            Pregled važnih promjena u sustavu: klijenti, termini, postavke, admini i pozivi.
          </p>
        </div>
        <div className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
          {logs.length} zapisa
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Zadnje aktivnosti</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-6">
          {grouped.map((group) => (
            <div key={group.day} className="grid gap-3">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-400">{group.day}</div>
              <div className="relative grid gap-3 border-l border-slate-200 pl-4">
                {group.logs.map((log) => {
                  const meta = auditMeta(log.action);
                  const rows = detailRows(log.details);

                  return (
                    <div key={log.id} className="relative rounded-md border border-slate-200 bg-white p-4 shadow-sm">
                      <span className={`absolute -left-[25px] top-5 h-4 w-4 rounded-full border-2 border-white ${meta.dotClass}`} />
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`rounded-full px-2 py-1 text-xs font-semibold ${meta.badgeClass}`}>
                              {meta.category}
                            </span>
                            <span className="font-semibold text-slate-950">{meta.label}</span>
                          </div>
                          <div className="mt-2 text-sm text-slate-600">
                            {entityText(log.entityType, log.entityLabel, log.entityId)}
                          </div>
                          <div className="mt-1 text-xs text-slate-500">
                            {log.actorName ? `Napravio: ${log.actorName}` : "Sustav"} {log.actorRole ? `(${roleLabel(log.actorRole)})` : ""}
                          </div>
                        </div>
                        <span className="shrink-0 text-xs font-medium text-slate-500">{formatDateTime(log.createdAt)}</span>
                      </div>

                      {rows.length ? (
                        <div className="mt-3 grid gap-2 rounded-md bg-slate-50 p-3 text-xs text-slate-600 md:grid-cols-2">
                          {rows.map((row) => (
                            <div key={row.label} className="min-w-0">
                              <span className="font-semibold text-slate-700">{row.label}: </span>
                              <span className="break-words">{row.value}</span>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {!logs.length ? <p className="py-8 text-center text-sm text-slate-500">Još nema audit zapisa.</p> : null}
        </CardContent>
      </Card>
    </div>
  );
}

function groupLogsByDay<T extends { createdAt: Date }>(logs: T[]) {
  const map = new Map<string, T[]>();
  for (const log of logs) {
    const day = new Intl.DateTimeFormat("hr-HR", {
      dateStyle: "full",
      timeZone: "Europe/Zagreb"
    }).format(log.createdAt);
    const existing = map.get(day) || [];
    existing.push(log);
    map.set(day, existing);
  }
  return Array.from(map.entries()).map(([day, groupLogs]) => ({ day, logs: groupLogs }));
}

function auditMeta(action: string) {
  const labels: Record<string, { label: string; category: string; badgeClass: string; dotClass: string }> = {
    "client.created": green("Klijent kreiran", "Klijent"),
    "client.updated": blue("Klijent ažuriran", "Klijent"),
    "client.status_updated": amber("Status klijenta promijenjen", "Klijent"),
    "client.deleted": red("Klijent obrisan", "Klijent"),
    "client_user.updated": blue("Klijentski pristup promijenjen", "Pristup"),
    "service.created": green("Usluga dodana", "Usluge"),
    "service.updated": blue("Usluga ažurirana", "Usluge"),
    "service.deleted": red("Usluga obrisana", "Usluge"),
    "availability.created": green("Radno vrijeme dodano", "Radno vrijeme"),
    "availability.updated": blue("Radno vrijeme ažurirano", "Radno vrijeme"),
    "availability.deleted": red("Radno vrijeme obrisano", "Radno vrijeme"),
    "blocked_time.created": amber("Blokirano vrijeme dodano", "Blokade"),
    "blocked_time.updated": amber("Blokirano vrijeme ažurirano", "Blokade"),
    "blocked_time.deleted": red("Blokirano vrijeme obrisano", "Blokade"),
    "admin.created": green("Admin kreiran", "Admin"),
    "admin.deleted": red("Admin obrisan", "Admin"),
    "admin_password.updated": amber("Admin lozinka promijenjena", "Admin"),
    "call.reviewed": green("Poziv označen pregledanim", "Poziv"),
    "call.unreviewed": amber("Poziv vraćen u provjeru", "Poziv"),
    "call_review.updated": blue("Review poziva ažuriran", "Poziv"),
    "lead.updated": blue("Lead ažuriran", "Lead"),
    "lead.deleted": red("Lead obrisan", "Lead"),
    "appointment.created": green("Termin dodan", "Termin"),
    "appointment.updated": blue("Termin ažuriran", "Termin"),
    "appointment.deleted": red("Termin obrisan", "Termin")
  };
  return labels[action] || blue(action, "Sustav");
}

function green(label: string, category: string) {
  return {
    label,
    category,
    badgeClass: "bg-emerald-50 text-emerald-700",
    dotClass: "bg-emerald-500"
  };
}

function blue(label: string, category: string) {
  return {
    label,
    category,
    badgeClass: "bg-blue-50 text-blue-700",
    dotClass: "bg-blue-500"
  };
}

function amber(label: string, category: string) {
  return {
    label,
    category,
    badgeClass: "bg-amber-50 text-amber-700",
    dotClass: "bg-amber-500"
  };
}

function red(label: string, category: string) {
  return {
    label,
    category,
    badgeClass: "bg-red-50 text-red-700",
    dotClass: "bg-red-500"
  };
}

function entityText(entityType: string, entityLabel: string | null, entityId: string | null) {
  if (entityLabel) return entityLabel;
  if (entityId) return `${entityType} (${entityId.slice(0, 8)})`;
  return entityType;
}

function roleLabel(role: string) {
  const labels: Record<string, string> = {
    OWNER: "owner",
    ADMIN: "admin",
    CLIENT: "klijent"
  };
  return labels[role] || role;
}

function detailRows(details: unknown) {
  if (!details || typeof details !== "object" || Array.isArray(details)) return [];
  const detailObject = details as Record<string, unknown>;

  return Object.entries(detailObject)
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .slice(0, 6)
    .map(([key, value]) => ({
      label: detailLabel(key),
      value: detailValue(value)
    }));
}

function detailLabel(key: string) {
  const labels: Record<string, string> = {
    businessName: "Naziv firme",
    phoneNumber: "Telefon",
    status: "Status",
    isActive: "Aktivan",
    username: "Korisničko ime",
    clientId: "Klijent ID",
    dayOfWeek: "Dan",
    startTime: "Od",
    endTime: "Do",
    startsAt: "Početak",
    endsAt: "Kraj",
    priority: "Prioritet",
    hasNote: "Ima bilješku",
    source: "Izvor",
    title: "Naziv",
    name: "Ime",
    email: "Email"
  };
  return labels[key] || key;
}

function detailValue(value: unknown) {
  if (value instanceof Date) return formatDateTime(value);
  if (typeof value === "boolean") return value ? "Da" : "Ne";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return formatDateTime(date);
  }
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
