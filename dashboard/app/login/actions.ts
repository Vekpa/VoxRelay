"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authenticateUser, setSession } from "@/lib/auth";
import { clearLoginFailures, loginAllowed, recordLoginFailure } from "@/lib/login-rate-limit";

export async function loginAction(formData: FormData) {
  const username = String(formData.get("username") || "");
  const password = String(formData.get("password") || "");
  const requestHeaders = await headers();
  const forwardedFor = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  const remoteAddress = forwardedFor || requestHeaders.get("x-real-ip") || "unknown";
  const rateLimitKey = `${remoteAddress}:${username.trim().toLowerCase()}`;

  if (!loginAllowed(rateLimitKey)) {
    redirect("/login?error=rate_limited");
  }

  const user = await authenticateUser(username, password);
  if (!user) {
    recordLoginFailure(rateLimitKey);
    redirect("/login?error=1");
  }

  clearLoginFailures(rateLimitKey);
  await setSession(user);
  redirect(user.role === "CLIENT" ? "/client" : "/overview");
}
