import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { verifyPasswordHash } from "@/lib/password";

const COOKIE_NAME = "voxrelay_dashboard_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export type DashboardSession = {
  userId: string;
  username: string;
  role: DashboardRole;
  clientId: string | null;
  permissions: string[];
  exp: number;
};

export type DashboardRole = "OWNER" | "ADMIN" | "CLIENT";

export async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function isAuthenticated() {
  return Boolean(await getSession());
}

export async function setSession(user: {
  id: string;
  username: string;
  role: DashboardRole;
  clientId: string | null;
  permissions?: string[];
}) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, createSessionToken(user), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

export async function authenticateUser(login: string, password: string) {
  const normalizedLogin = login.trim().toLowerCase();
  if (!normalizedLogin || !password) return null;

  const user = await prisma.user.findFirst({
    where: {
      username: normalizedLogin
    }
  });

  if (user && verifyPasswordHash(password, user.passwordHash)) {
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      clientId: user.clientId,
      permissions: user.permissions
    };
  }

  return null;
}

function createSessionToken(user: {
  id: string;
  username: string;
  role: DashboardRole;
  clientId: string | null;
  permissions?: string[];
}) {
  const session: DashboardSession = {
    userId: user.id,
    username: user.username,
    role: user.role,
    clientId: user.clientId,
    permissions: user.permissions || [],
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS
  };
  const payload = base64UrlEncode(JSON.stringify(session));
  return `${payload}.${sign(payload)}`;
}

export function isPlatformAdmin(role: DashboardRole) {
  return role === "OWNER" || role === "ADMIN";
}

export function isOwner(role: DashboardRole) {
  return role === "OWNER";
}

function verifySessionToken(token: string) {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  if (!safeEqual(signature, sign(payload))) return null;

  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as DashboardSession;
    if (!session?.userId || !session?.role || !session?.exp) return null;
    if (session.exp < Math.floor(Date.now() / 1000)) return null;
    session.permissions ||= [];
    return session;
  } catch {
    return null;
  }
}

function sign(payload: string) {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function base64UrlEncode(value: string) {
  return Buffer.from(value, "utf8").toString("base64url");
}

function sessionSecret() {
  const secret = process.env.DASHBOARD_COOKIE_SECRET;
  if (!secret || secret.length < 32) throw new Error("DASHBOARD_COOKIE_SECRET mora imati najmanje 32 znaka.");
  return secret;
}
