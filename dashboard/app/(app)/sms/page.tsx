import Link from "next/link";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { markSmsReadAction, markSmsUnreadAction } from "./actions";

export const dynamic = "force-dynamic";

type SearchParams = {
  filter?: string;
};

export default async function SmsInboxPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const filter = params.filter || "unread";

  const messages = await prisma.smsMessage.findMany({
    take: 150,
    where: {
      ...(filter === "unread" ? { direction: "INBOUND", readAt: null } : {}),
      ...(filter === "inbound" ? { direction: "INBOUND" } : {}),
      ...(filter === "outbound" ? { direction: "OUTBOUND" } : {})
    },
    include: { lead: true },
    orderBy: { createdAt: "desc" }
  });

  const unreadCount = await prisma.smsMessage.count({
    where: { direction: "INBOUND", readAt: null }
  });

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">SMS inbox</h1>
          <p className="text-sm text-slate-500">
            Ovdje vidiš odgovore na poruke koje šalješ leadovima preko Infobipa.
          </p>
        </div>
        <span className="rounded-full bg-blue-100 px-3 py-1 text-sm font-semibold text-blue-800">
          Nepročitano: {unreadCount}
        </span>
      </div>

      <Card>
        <CardContent className="flex flex-wrap gap-2 py-4 text-sm">
          <FilterLink label="Nepročitano" href="/sms?filter=unread" active={filter === "unread"} />
          <FilterLink label="Dolazne" href="/sms?filter=inbound" active={filter === "inbound"} />
          <FilterLink label="Odlazne" href="/sms?filter=outbound" active={filter === "outbound"} />
          <FilterLink label="Sve" href="/sms?filter=all" active={filter === "all"} />
        </CardContent>
      </Card>

      <div className="grid gap-4">
        {messages.map((message) => {
          const isInbound = message.direction === "INBOUND";
          const markRead = markSmsReadAction.bind(null, message.id);
          const markUnread = markSmsUnreadAction.bind(null, message.id);

          return (
            <Card
              key={message.id}
              className={isInbound && !message.readAt ? "border-blue-200 bg-blue-50/40" : ""}
            >
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>
                        {isInbound ? "Odgovor" : "Poslana poruka"}
                      </CardTitle>
                      <span className={messageStatusClassName(message.status)}>
                        {messageStatusLabel(message.status)}
                      </span>
                      {isInbound && !message.readAt ? (
                        <span className="rounded-full bg-blue-100 px-2 py-1 text-xs font-semibold text-blue-700">
                          Novo
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-slate-500">
                      {isInbound ? `Od: ${message.from || "-"}` : `Za: ${message.to || "-"}`}
                      {" · "}
                      {formatDateTime(message.receivedAt || message.sentAt || message.createdAt)}
                    </p>
                    {message.lead ? (
                      <p className="mt-1 text-sm text-slate-600">
                        Lead:{" "}
                        <Link href="/leads" className="font-medium text-blue-700 hover:underline">
                          {message.lead.company || message.lead.name}
                        </Link>
                      </p>
                    ) : (
                      <p className="mt-1 text-sm text-amber-700">Nije automatski povezan s leadom.</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {isInbound && !message.readAt ? (
                      <form action={markRead}>
                        <Button type="submit" variant="outline" className="h-8 px-3 text-xs">
                          Označi pročitano
                        </Button>
                      </form>
                    ) : isInbound ? (
                      <form action={markUnread}>
                        <Button type="submit" variant="outline" className="h-8 px-3 text-xs">
                          Vrati kao nepročitano
                        </Button>
                      </form>
                    ) : null}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="grid gap-3">
                <div className="rounded-md border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-800">
                  {message.text}
                </div>
                {message.error ? (
                  <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                    Greška: {message.error}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          );
        })}

        {!messages.length ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-slate-500">
              Nema SMS poruka za ovaj filter.
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function FilterLink({ label, href, active }: { label: string; href: string; active: boolean }) {
  return (
    <a
      href={href}
      className={`rounded-full px-3 py-1 font-medium ${
        active ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
      }`}
    >
      {label}
    </a>
  );
}

function messageStatusLabel(status: string) {
  const labels: Record<string, string> = {
    PENDING: "U obradi",
    SENT: "Poslano",
    DELIVERED: "Dostavljeno",
    FAILED: "Neuspjelo",
    RECEIVED: "Primljeno"
  };
  return labels[status] || status;
}

function messageStatusClassName(status: string) {
  if (status === "FAILED") return "rounded-full bg-red-100 px-2 py-1 text-xs font-semibold text-red-700";
  if (status === "RECEIVED") return "rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-700";
  return "rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700";
}
