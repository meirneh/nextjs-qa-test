import "server-only";

import { cookies } from "next/headers";

import { getRuntimeConfig } from "@/server/config/index.ts";
import { getDatabase } from "@/server/database/index.ts";
import { createRepositoryReadContext } from "@/server/database/repository-context.ts";
import { resolveSession, SessionInfrastructureError } from "@/server/modules/identity/session.service.ts";
import { readSecurityCookie } from "@/server/security/cookies.ts";

export type AdminEntryResolution =
  | Readonly<{ kind: "GUEST" }>
  | Readonly<{ kind: "CUSTOMER" }>
  | Readonly<{ kind: "ADMIN" }>
  | Readonly<{ kind: "UNAVAILABLE" }>;

export async function resolveAdminEntry(): Promise<AdminEntryResolution> {
  const runtimeConfig = getRuntimeConfig();
  const cookieStore = await cookies();
  const cookieHeader = cookieStore.getAll().map(({ name, value }) => `${name}=${value}`).join("; ");
  const request = new Request(runtimeConfig.general.appOrigin, {
    headers: cookieHeader === "" ? undefined : { Cookie: cookieHeader },
  });
  const cookie = readSecurityCookie(request, runtimeConfig.general, "session");
  if (cookie.status !== "present") return { kind: "GUEST" };

  try {
    const context = createRepositoryReadContext(getDatabase());
    const resolution = resolveSession(context, cookie.value);
    if (resolution.status !== "VALID") return { kind: "GUEST" };
    return { kind: resolution.user.role === "ADMIN" ? "ADMIN" : "CUSTOMER" };
  } catch (error) {
    if (error instanceof SessionInfrastructureError) return { kind: "UNAVAILABLE" };
    throw error;
  }
}
