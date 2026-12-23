import type { Metadata } from "next";

import { loginAction } from "./actions";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Prijava | VoxRelay",
  icons: {
    icon: "/voxrelay-mark-brand.svg",
    shortcut: "/voxrelay-mark-brand.svg",
    apple: "/voxrelay-mark-brand.svg"
  }
};

export default async function LoginPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;

  return (
    <main className="min-h-screen overflow-hidden bg-[#17151f] text-white">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_18%_8%,rgba(49,93,246,0.30),transparent_28%),radial-gradient(circle_at_84%_16%,rgba(95,227,255,0.14),transparent_24%),linear-gradient(180deg,#17151f_0%,#0f1118_100%)]" />
      <div className="pointer-events-none fixed inset-0 opacity-[0.035] [background-image:linear-gradient(rgba(255,255,255,.8)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.8)_1px,transparent_1px)] [background-size:52px_52px]" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 py-6 sm:px-8">
        <header className="flex items-center justify-between gap-4">
          <img src="/voxrelay-logo-brand.svg" alt="VoxRelay" className="h-9 w-auto " />
          <span className="text-sm text-slate-300">Upravljačka ploča</span>
        </header>

        <section className="grid flex-1 place-items-center py-16">
          <div className="w-full max-w-[430px]">
            <div className="mb-7 text-center">
              <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl border border-white/12 bg-white/[0.07] shadow-[0_18px_45px_rgba(0,0,0,0.24)]">
                <img src="/voxrelay-mark-brand.svg" alt="" className="h-8 w-8" />
              </div>
              <h1 className="text-3xl font-black tracking-tight">Prijava</h1>
              <p className="mt-2 text-sm leading-6 text-[#b8b4c8]">
                Uđite u svoj VoxRelay dashboard.
              </p>
            </div>

            <div className="rounded-[28px] border border-white/12 bg-white/[0.075] p-5 shadow-[0_28px_80px_rgba(0,0,0,0.28)] backdrop-blur-xl sm:p-7">
              <form action={loginAction} className="grid gap-4">
                <label className="grid gap-2 text-sm font-black text-slate-100">
                  Korisničko ime
                  <input
                    name="username"
                    className="h-12 rounded-2xl border border-white/12 bg-white/[0.08] px-4 text-white outline-none transition placeholder:text-slate-500 focus:border-[#5fe3ff]/60 focus:bg-white/[0.11] focus:ring-4 focus:ring-[#5fe3ff]/10"
                    autoComplete="username"
                    autoFocus
                    required
                  />
                </label>
                <label className="grid gap-2 text-sm font-black text-slate-100">
                  Lozinka
                  <input
                    name="password"
                    type="password"
                    className="h-12 rounded-2xl border border-white/12 bg-white/[0.08] px-4 text-white outline-none transition placeholder:text-slate-500 focus:border-[#5fe3ff]/60 focus:bg-white/[0.11] focus:ring-4 focus:ring-[#5fe3ff]/10"
                    autoComplete="current-password"
                    required
                  />
                </label>
                {params.error ? (
                  <div className="rounded-2xl border border-red-400/20 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-100">
                    {params.error === "rate_limited"
                      ? "Previše neuspjelih pokušaja. Pričekajte 15 minuta pa pokušajte ponovno."
                      : "Pogrešno korisničko ime ili lozinka. Provjerite podatke i pokušajte ponovno."}
                  </div>
                ) : null}
                <Button
                  type="submit"
                  className="mt-2 h-12 rounded-full bg-gradient-to-r from-[#315df6] to-[#6847ff] text-sm font-black text-white shadow-[0_18px_36px_rgba(49,93,246,0.26)] transition hover:brightness-110"
                >
                  Prijavi se
                </Button>
              </form>

              <div className="mt-6 text-center text-xs leading-5 text-[#aaa6bb]">
                Za pristup se obratite administratoru sustava.
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
