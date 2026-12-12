"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiClient } from "@/lib/api-client/client";
import { RequestAbortedError, RestApiError } from "@/lib/api-client/errors";
import { AdminAccessUnavailable } from "@/app/admin/_components/AdminAccessUnavailable";
import { ProductForm } from "@/app/admin/products/_components/ProductForm";
import type { ProductAdmin } from "@/app/admin/products/_components/ProductForm";

function isAdminProduct(value: unknown): value is ProductAdmin {
  if (value === null || typeof value !== "object") return false;
  const product = value as Record<string, unknown>;
  return typeof product.id === "string" && typeof product.version === "number" && Number.isSafeInteger(product.version) && product.version >= 0 && (product.archivedAt === null || typeof product.archivedAt === "string");
}

function errorText(error: unknown): string { return error instanceof RestApiError ? error.problem?.detail ?? error.message : "The request could not be completed."; }

export default function EditProductPage() {
  const params = useParams<{ productId: string }>();
  const productId = params.productId;
  const [product, setProduct] = useState<ProductAdmin | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [representationUnavailable, setRepresentationUnavailable] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true); setProduct(null); setNotFound(false); setRepresentationUnavailable(false); setAccessError(null); setError(null);
    void apiClient.request<unknown>(`/products/${encodeURIComponent(productId)}`, { signal: controller.signal })
      .then((value) => { if (!active || controller.signal.aborted) return; if (isAdminProduct(value)) setProduct(value); else setRepresentationUnavailable(true); })
      .catch((reason) => {
        if (!active || controller.signal.aborted || reason instanceof RequestAbortedError) return;
        if (reason instanceof RestApiError && (reason.status === 401 || reason.status === 403)) setAccessError(reason.problem?.code ?? `HTTP_${reason.status}`);
        else if (reason instanceof RestApiError && reason.status === 404) setNotFound(true);
        else setError(errorText(reason));
      })
      .finally(() => { if (active && !controller.signal.aborted) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [productId]);

  if (loading) return <main><p>Loading product...</p></main>;
  if (accessError) return <main><AdminAccessUnavailable code={accessError} /></main>;
  if (notFound) return <main><p role="alert">Product not found.</p></main>;
  if (representationUnavailable) return <main><p role="alert" className="text-sm text-destructive">The administrative product representation is unavailable.</p></main>;
  if (error) return <main><p role="alert" className="text-sm text-destructive"><span data-testid="admin-error-code">{error}</span></p></main>;
  if (!product) return <main><p role="alert">The product could not be loaded.</p></main>;
  return <main aria-labelledby="edit-product-title"><h1 id="edit-product-title" className="mb-6 text-3xl font-bold">Edit Product</h1><ProductForm key={productId} product={product} productId={productId} /></main>;
}
