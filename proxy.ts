import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { validateProductImageUrl } from "./server/modules/catalog/product.validation.ts";
import { createContentSecurityPolicy, setBrowserSecurityHeaders } from "./server/security/browser-security.ts";

export function proxy(request: NextRequest): NextResponse {
  const pathname = request.nextUrl.pathname;
  if (pathname === "/_next/image" || pathname === "/_next/image/") {
    const urls = request.nextUrl.searchParams.getAll("url");
    try {
      if (urls.length !== 1 || urls[0] === "") throw new Error("Invalid image URL.");
      validateProductImageUrl(urls[0]);
    } catch {
      const response = new NextResponse("Invalid image URL.", { status: 400 });
      setBrowserSecurityHeaders(response.headers);
      return response;
    }
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-shophub-path", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  requestHeaders.delete("x-nonce");
  requestHeaders.delete("content-security-policy");
  requestHeaders.delete("content-security-policy-report-only");
  const isPage = !pathname.startsWith("/_next/") &&
    pathname !== "/api" && !pathname.startsWith("/api/") &&
    !["/favicon.ico", "/window.svg", "/vercel.svg", "/next.svg", "/globe.svg", "/file.svg"].includes(pathname);
  const csp = isPage ? createContentSecurityPolicy() : undefined;
  if (csp !== undefined) {
    requestHeaders.set("x-nonce", csp.nonce);
    requestHeaders.set("Content-Security-Policy", csp.policy);
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  setBrowserSecurityHeaders(response.headers);
  if (csp !== undefined) {
    response.headers.set("Content-Security-Policy", csp.policy);
    response.headers.set("Cache-Control", "private, no-store");
  }
  return response;
}

export const config = { matcher: "/:path*" };
