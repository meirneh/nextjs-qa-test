"use client";

import Link from "next/link";

type PaginationControlsProps = Readonly<{ page: number; totalPages: number; buildHref: (page: number) => string }>;

export function PaginationControls({ page, totalPages, buildHref }: PaginationControlsProps) {
  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center justify-between">
      {page <= 1 ? <button type="button" disabled data-testid="admin-pagination-previous" className="rounded-md border px-3 py-2 text-sm opacity-50">Previous</button> : <Link data-testid="admin-pagination-previous" className="rounded-md border px-3 py-2 text-sm" href={buildHref(page - 1)}>Previous</Link>}
      <span data-testid="admin-pagination-status" className="text-sm text-muted-foreground">Page {page} of {totalPages}</span>
      {page >= totalPages ? <button type="button" disabled data-testid="admin-pagination-next" className="rounded-md border px-3 py-2 text-sm opacity-50">Next</button> : <Link data-testid="admin-pagination-next" className="rounded-md border px-3 py-2 text-sm" href={buildHref(page + 1)}>Next</Link>}
    </nav>
  );
}
