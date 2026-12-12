"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function AdminAccessUnavailable({ code }: Readonly<{ code: string }>) {
  return (
    <Card data-testid="admin-access-unavailable">
      <CardHeader><CardTitle>Admin access is unavailable</CardTitle></CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">ShopHub could not confirm the required administrative access.</p>
        <p role="alert" className="mt-2 text-sm text-destructive">Error code: <span data-testid="admin-error-code">{code}</span></p>
        <Link data-testid="admin-back-to-store" className="mt-4 inline-flex text-sm font-medium text-primary hover:underline" href="/">Back to Store</Link>
      </CardContent>
    </Card>
  );
}
