import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

const allowedOrigins = new Set((process.env.LEAD_FORM_ORIGINS || "").split(",").map(value => value.trim()).filter(Boolean));

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(request)
  });
}

export async function POST(request: Request) {
  if (!allowedOrigins.has(request.headers.get("origin") || "")) return new NextResponse(null, {status: 403});
  try {
    const payload = await request.json();
    const name = cleanString(payload.name);
    const email = cleanString(payload.email);
    const company = cleanString(payload.company);
    const phone = cleanString(payload.phone);
    const message = cleanString(payload.message);

    if (!name || !email || !email.includes("@")) {
      return NextResponse.json({ ok: false, error: "invalid_lead" }, { status: 400, headers: corsHeaders(request) });
    }

    await prisma.lead.create({
      data: {
        name,
        email,
        company: company || null,
        phone: phone || null,
        message: message || null,
        source: "landing"
      }
    });

    return NextResponse.json({ ok: true }, { headers: corsHeaders(request) });
  } catch {
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500, headers: corsHeaders(request) });
  }
}

function cleanString(value: unknown) {
  return String(value || "").trim().slice(0, 2000);
}

function corsHeaders(request: Request) {
  const origin = request.headers.get("origin") || "";
  const allowedOrigin = allowedOrigins.has(origin) ? origin : "null";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}
