import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { AdminAccessUnavailable } from "@/app/admin/_components/AdminAccessUnavailable";
import { AdminShell } from "@/app/admin/_components/AdminShell";
import { safeReturnTo } from "@/lib/auth-navigation";
import { resolveAdminEntry } from "@/server/modules/identity/admin-entry.service.ts";

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const entry = await resolveAdminEntry();
  const requestHeaders = await headers();
  const returnTo = safeReturnTo(requestHeaders.get("x-shophub-path") ?? "/admin");

  if (entry.kind === "GUEST") redirect(`/login?returnTo=${encodeURIComponent(returnTo)}`);
  if (entry.kind === "CUSTOMER") return <AdminAccessUnavailable code="FORBIDDEN" />;
  if (entry.kind === "UNAVAILABLE") return <AdminAccessUnavailable code="SERVICE_UNAVAILABLE" />;

  return <AdminShell>{children}</AdminShell>;
}
