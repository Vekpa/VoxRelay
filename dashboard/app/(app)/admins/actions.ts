"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSession, isOwner } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { generatePassword, hashPassword } from "@/lib/password";
import { ADMIN_PERMISSIONS, DEFAULT_STAFF_PERMISSIONS, type AdminPermission } from "@/lib/permissions";

export async function createAdminAction(formData: FormData) {
  const session = await requireOwner();

  const username = normalizeUsername(requiredString(formData, "username"));
  const password = stringValue(formData, "password") || generatePassword();
  const permissions = selectedPermissions(formData, DEFAULT_STAFF_PERMISSIONS);

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    redirect(`/admins?error=username_exists&username=${encodeURIComponent(username)}`);
  }

  const admin = await prisma.user.create({
    data: {
      username,
      passwordHash: hashPassword(password),
      role: "ADMIN",
      clientId: null,
      permissions,
      mustChangePassword: true
    }
  });

  await writeAuditLog({
    session,
    action: "admin.created",
    entityType: "User",
    entityId: admin.id,
    entityLabel: admin.username,
    details: { permissions }
  });

  revalidatePath("/admins");
  redirect(`/admins?created=1&username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`);
}

export async function updateAdminPasswordAction(userId: string, formData: FormData) {
  const session = await requireOwner();
  const password = stringValue(formData, "password");
  const permissions = selectedPermissions(formData);

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.role !== "ADMIN" || user.id === session.userId) redirect("/admins?error=not_allowed");

  await prisma.user.update({
    where: { id: userId },
    data: {
      permissions,
      ...(password
        ? {
            passwordHash: hashPassword(password),
            portalPassword: null,
            mustChangePassword: true
          }
        : {})
    }
  });

  await writeAuditLog({
    session,
    action: "admin_password.updated",
    entityType: "User",
    entityId: user.id,
    entityLabel: user.username,
    details: { passwordChanged: Boolean(password), permissions }
  });

  revalidatePath("/admins");
  const passwordParam = password ? `&password=${encodeURIComponent(password)}` : "";
  redirect(`/admins?updated=1&username=${encodeURIComponent(user.username)}${passwordParam}`);
}

export async function deleteAdminAction(userId: string) {
  const session = await requireOwner();

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.role !== "ADMIN" || user.id === session.userId) redirect("/admins?error=not_allowed");

  await prisma.user.delete({ where: { id: userId } });

  await writeAuditLog({
    session,
    action: "admin.deleted",
    entityType: "User",
    entityId: user.id,
    entityLabel: user.username
  });

  revalidatePath("/admins");
  redirect("/admins?deleted=1");
}

async function requireOwner() {
  const session = await getSession();
  if (!session || !isOwner(session.role)) redirect("/overview");
  return session;
}

function requiredString(formData: FormData, key: string) {
  const value = stringValue(formData, key);
  if (!value) throw new Error(`Missing ${key}`);
  return value;
}

function stringValue(formData: FormData, key: string) {
  return String(formData.get(key) || "").trim();
}

function normalizeUsername(value: string) {
  return value.toLowerCase().replace(/\s+/g, "");
}

function selectedPermissions(formData: FormData, fallback: readonly AdminPermission[] = []) {
  const selected = formData.getAll("permissions").map(String);
  const allowed = new Set<string>(ADMIN_PERMISSIONS);
  const permissions = selected.filter((permission): permission is AdminPermission => allowed.has(permission));
  return permissions.length ? permissions : [...fallback];
}
