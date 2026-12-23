import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSession, isOwner } from "@/lib/auth";
import { buttonClassName } from "@/components/ui/button-variants";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createAdminAction, deleteAdminAction, updateAdminPasswordAction } from "./actions";
import { DeleteAdminForm } from "./DeleteAdminForm";
import { ADMIN_PERMISSIONS, ADMIN_PERMISSION_LABELS, DEFAULT_STAFF_PERMISSIONS } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  searchParams
}: {
  searchParams: Promise<{ created?: string; updated?: string; deleted?: string; error?: string; username?: string; password?: string }>;
}) {
  const session = await getSession();
  if (!session || !isOwner(session.role)) redirect("/overview");

  const params = await searchParams;
  const admins = await prisma.user.findMany({
    where: { role: { in: ["OWNER", "ADMIN"] } },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }]
  });

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">Admini</h1>
        <p className="text-sm text-slate-500">
          Samo owner račun može dodavati admin račune i ograničiti što smiju vidjeti ili raditi.
        </p>
      </div>

      <StatusMessage params={params} />

      <div className="grid gap-5 xl:grid-cols-[.9fr_1.1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Dodaj admina</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={createAdminAction} className="grid gap-4">
              <Field label="Korisničko ime" name="username" placeholder="admin2" required />
              <Field label="Lozinka" name="password" placeholder="Ostavi prazno za automatsku lozinku" />
              <PermissionChecklist defaultPermissions={DEFAULT_STAFF_PERMISSIONS} />
              <button className={buttonClassName()} type="submit">
                Kreiraj admina
              </button>
            </form>
            <p className="mt-3 text-xs leading-5 text-slate-500">
              Novi admin vidi samo stranice i radnje koje mu označiš. Owner račun uvijek ima sve permissione.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Postojeći admini</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {admins.map((admin) => {
              const resetPassword = updateAdminPasswordAction.bind(null, admin.id);
              const deleteAdmin = deleteAdminAction.bind(null, admin.id);
              const canManage = admin.role === "ADMIN" && admin.id !== session.userId;

              return (
                <div key={admin.id} className="rounded-md border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold text-slate-950">{admin.username}</div>
                      <div className="mt-1 flex flex-wrap gap-2 text-xs">
                        <span className="rounded-full bg-slate-100 px-2 py-1 font-semibold text-slate-700">{admin.role}</span>
                        {admin.id === session.userId ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-1 font-semibold text-emerald-700">trenutni login</span>
                        ) : null}
                      </div>
                    </div>
                    {canManage ? <DeleteAdminForm action={deleteAdmin} username={admin.username} /> : null}
                  </div>

                  {canManage ? (
                    <form action={resetPassword} className="mt-4 grid gap-4">
                      <div className="grid gap-2 md:grid-cols-[1fr_auto]">
                        <input
                          className="rounded-md border border-slate-200 px-3 py-2 text-sm"
                          name="password"
                          placeholder="Nova lozinka ako je želiš promijeniti"
                        />
                        <button className={buttonClassName("outline")} type="submit">
                          Spremi promjene
                        </button>
                      </div>
                      <PermissionChecklist defaultPermissions={admin.permissions} />
                    </form>
                  ) : (
                    <p className="mt-4 text-sm text-slate-500">Owner račun se ne briše iz ove stranice i uvijek ima sve permissione.</p>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function PermissionChecklist({ defaultPermissions }: { defaultPermissions: readonly string[] }) {
  return (
    <fieldset className="grid gap-3 rounded-md border border-slate-200 bg-slate-50 p-3">
      <legend className="px-1 text-sm font-semibold text-slate-800">Permissioni</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {ADMIN_PERMISSIONS.map((permission) => (
          <label key={permission} className="flex items-start gap-2 text-sm text-slate-700">
            <input
              className="mt-1"
              type="checkbox"
              name="permissions"
              value={permission}
              defaultChecked={defaultPermissions.includes(permission)}
            />
            <span>{ADMIN_PERMISSION_LABELS[permission]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function StatusMessage({
  params
}: {
  params: { created?: string; updated?: string; deleted?: string; error?: string; username?: string; password?: string };
}) {
  if (params.error === "username_exists") {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
        Korisničko ime {params.username} već postoji.
      </div>
    );
  }

  if (params.error === "not_allowed") {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
        Tu radnju nije moguće napraviti za taj račun.
      </div>
    );
  }

  if (params.created || params.updated) {
    return (
      <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
        <div className="font-semibold">{params.created ? "Admin je kreiran." : "Admin je ažuriran."}</div>
        <div className="mt-2 grid gap-1">
          <div>Korisničko ime: <span className="font-mono font-semibold">{params.username}</span></div>
          {params.password ? <div>Lozinka: <span className="font-mono font-semibold">{params.password}</span></div> : null}
        </div>
      </div>
    );
  }

  if (params.deleted) {
    return <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">Admin je obrisan.</div>;
  }

  return null;
}

function Field({
  label,
  name,
  placeholder,
  required
}: {
  label: string;
  name: string;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <label className="grid gap-1 text-sm font-medium text-slate-700">
      {label}
      <input
        className="rounded-md border border-slate-200 px-3 py-2 text-sm"
        name={name}
        placeholder={placeholder}
        required={required}
      />
    </label>
  );
}
