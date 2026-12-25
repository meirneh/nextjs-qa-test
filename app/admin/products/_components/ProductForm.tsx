"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { apiClient } from "@/lib/api-client/client";
import { RequestAbortedError, RestApiError } from "@/lib/api-client/errors";
import { useAdminAuthorization } from "@/app/admin/_components/AdminAuthorizationRecovery";

export type ProductAdmin = Readonly<{
  id: string;
  name: string;
  description: string;
  priceMinor: number;
  currency: "USD";
  category: { id: string; name: string };
  imageUrl: string;
  inStock: boolean;
  rating: number;
  reviewsCount: number;
  version: number;
  archivedAt: string | null;
}>;

type Category = Readonly<{ id: string; name: string }>;
type FormValues = Readonly<{
  name: string;
  description: string;
  price: string;
  categoryId: string;
  imageUrl: string;
  rating: string;
  reviewsCount: string;
}>;

type ProductFormProps = Readonly<{
  product?: ProductAdmin;
  productId?: string;
}>;

function isAdminProduct(value: unknown): value is ProductAdmin {
  if (value === null || typeof value !== "object") return false;
  const product = value as Record<string, unknown>;
  return typeof product.version === "number" && Number.isSafeInteger(product.version) && product.version >= 0 &&
    (product.archivedAt === null || typeof product.archivedAt === "string");
}

const emptyValues: FormValues = {
  name: "", description: "", price: "", categoryId: "", imageUrl: "", rating: "0", reviewsCount: "0",
};

function messageFor(error: unknown): string {
  if (error instanceof RestApiError) return error.problem?.detail ?? error.message;
  if (error instanceof RequestAbortedError) return "The request was cancelled.";
  return "The request could not be completed.";
}

function minorUnits(value: string): number | null {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().split(".");
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(result) ? result : null;
}

export function ProductForm({ product, productId }: ProductFormProps) {
  const router = useRouter();
  const [values, setValues] = useState<FormValues>(() => product ? {
    name: product.name,
    description: product.description,
    price: (product.priceMinor / 100).toFixed(2),
    categoryId: product.category.id,
    imageUrl: product.imageUrl,
    rating: String(product.rating),
    reviewsCount: String(product.reviewsCount),
  } : emptyValues);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [expectedVersion, setExpectedVersion] = useState(product?.version);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [conflictProduct, setConflictProduct] = useState<ProductAdmin | null>(null);
  const [conflictLoading, setConflictLoading] = useState(false);
  const submitLockRef = useRef(false);
  const originalValues = useRef<FormValues>(values);
  const { reportAuthorizationError } = useAdminAuthorization();

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void apiClient.request<{ items: Category[] }>("/categories", {
      query: { visibility: "ACTIVE", page: 1, pageSize: 100 }, signal: controller.signal,
    }).then((result) => { if (active && !controller.signal.aborted) setCategories(result.items); }).catch((reason: unknown) => {
      if (!active || controller.signal.aborted || reason instanceof RequestAbortedError) return;
      if (reason instanceof RestApiError && (reason.status === 401 || reason.status === 403)) { reportAuthorizationError(reason); setError(messageFor(reason)); }
      else setError(messageFor(reason));
    }).finally(() => {
      if (active && !controller.signal.aborted) setLoadingCategories(false);
    });
    return () => { active = false; controller.abort(); };
  }, [reportAuthorizationError]);

  function update(field: keyof FormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function recoverConflict() {
    if (!productId || conflictLoading) return;
    setConflictLoading(true);
    setError(null);
    try {
      const currentValue = await apiClient.request<unknown>(`/products/${encodeURIComponent(productId)}`);
      if (!isAdminProduct(currentValue)) throw new Error("The administrative product representation is unavailable.");
      setConflictProduct(currentValue);
      setExpectedVersion(currentValue.version);
      setError("The current product was recovered. Review the current values and submit your preserved draft again.");
    } catch (reason) {
      if (reason instanceof RestApiError && (reason.status === 401 || reason.status === 403)) { reportAuthorizationError(reason); setError(messageFor(reason)); }
      else setError(messageFor(reason));
    } finally {
      setConflictLoading(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLockRef.current || conflictLoading) return;
    setError(null);
    setSuccess(null);
    const priceMinor = minorUnits(values.price);
    const rating = Number(values.rating);
    const reviewsCount = Number(values.reviewsCount);
    let imageIsValid = false;
    try {
      const image = new URL(values.imageUrl);
      imageIsValid = image.protocol === "https:" && image.hostname === "images.unsplash.com" && image.port === "" && image.username === "" && image.password === "" && !values.imageUrl.includes("#") && /^\/photo-[^/]*$/.test(image.pathname) && image.search === "?w=500&h=500&fit=crop" && values.imageUrl.length <= 2048 && !/[\s\u0000-\u001f\u007f\\]/u.test(values.imageUrl);
    } catch { imageIsValid = false; }
    if (priceMinor === null || priceMinor < 1 || !Number.isFinite(rating) || rating < 0 || rating > 5 || !Number.isSafeInteger(reviewsCount) || reviewsCount < 0 || values.name.trim().length > 160 || values.description.trim().length > 5000 || !imageIsValid) {
      setError("Enter valid product values.");
      return;
    }
    if (values.name.trim().length < 1 || values.description.trim().length < 1 || !values.categoryId || loadingCategories || categories.length === 0 || !categories.some((category) => category.id === values.categoryId)) {
      setError("Name, description, and category are required.");
      return;
    }
    if (productId && (expectedVersion === undefined || !Number.isSafeInteger(expectedVersion))) {
      setError("The administrative product version is unavailable.");
      return;
    }
    const changedFields = (Object.keys(values) as Array<keyof FormValues>).filter((field) => values[field] !== originalValues.current[field]);
    if (productId && changedFields.length === 0) {
      setError("No changes to save.");
      return;
    }
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const body = { name: values.name, description: values.description, priceMinor, categoryId: values.categoryId, imageUrl: values.imageUrl, rating, reviewsCount };
      if (productId && product) {
        const patchBody = Object.fromEntries(changedFields.map((field) => [field === "price" ? "priceMinor" : field === "reviewsCount" ? "reviewsCount" : field, field === "price" ? priceMinor : field === "rating" ? rating : field === "reviewsCount" ? reviewsCount : values[field]]));
        await apiClient.request(`/products/${encodeURIComponent(productId)}`, { method: "PATCH", body: { ...patchBody, expectedVersion } });
      } else {
        await apiClient.request("/products", { method: "POST", body });
      }
      setSuccess("Product saved successfully.");
      router.push(`/admin/products?success=${encodeURIComponent("Product saved successfully.")}`);
    } catch (reason) {
      if (productId && reason instanceof RestApiError && reason.status === 409 && reason.problem?.code === "REVISION_CONFLICT") {
        setExpectedVersion(undefined);
        setConflictProduct(null);
        try {
          const currentValue = await apiClient.request<unknown>(`/products/${encodeURIComponent(productId)}`);
          if (!isAdminProduct(currentValue)) throw new Error("The administrative product representation is unavailable.");
          setConflictProduct(currentValue);
          setExpectedVersion(currentValue.version);
          setError("The product was modified. Review the current version and submit again to apply your draft.");
        } catch (refreshReason) {
          if (refreshReason instanceof RestApiError && (refreshReason.status === 401 || refreshReason.status === 403)) {
            reportAuthorizationError(refreshReason);
            setError(messageFor(refreshReason));
          } else {
            setError(messageFor(refreshReason));
          }
        }
      } else {
        if (reason instanceof RestApiError && (reason.status === 401 || reason.status === 403)) reportAuthorizationError(reason);
        setError(messageFor(reason));
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form data-testid="admin-product-form" onSubmit={submit} className="max-w-2xl space-y-5">
      {conflictProduct && <section className="rounded-xl border border-amber-500 p-4" aria-label="Revision conflict"><h2 className="font-semibold">Product changed by another administrator</h2><p className="mt-2 text-sm text-muted-foreground">Your draft is preserved. Current backend values:</p><dl className="mt-3 grid gap-1 text-sm"><div><dt className="inline font-medium">Name: </dt><dd className="inline">{conflictProduct.name}</dd></div><div><dt className="inline font-medium">Description: </dt><dd className="inline">{conflictProduct.description}</dd></div><div><dt className="inline font-medium">Price: </dt><dd className="inline">{(conflictProduct.priceMinor / 100).toFixed(2)} {conflictProduct.currency}</dd></div><div><dt className="inline font-medium">Category: </dt><dd className="inline">{conflictProduct.category.name}</dd></div><div><dt className="inline font-medium">Image URL: </dt><dd className="inline break-all">{conflictProduct.imageUrl}</dd></div><div><dt className="inline font-medium">Rating: </dt><dd className="inline">{conflictProduct.rating}</dd></div><div><dt className="inline font-medium">Reviews: </dt><dd className="inline">{conflictProduct.reviewsCount}</dd></div><div><dt className="inline font-medium">Version: </dt><dd className="inline">{conflictProduct.version}</dd></div></dl><button type="button" className="mt-4 rounded-md border px-4 py-2 text-sm" onClick={recoverConflict} disabled={conflictLoading}>{conflictLoading ? "Recovering..." : "Recover current product"}</button></section>}
      {error && <p role="alert" className="text-sm text-destructive"><span data-testid="admin-error-code">{error}</span></p>}
      {success && <p data-testid="admin-success-message" className="text-sm text-green-700">{success}</p>}
      <div><Label htmlFor="product-name">Name</Label><Input id="product-name" data-testid="admin-product-name" value={values.name} onChange={(event) => update("name", event.target.value)} required /></div>
      <div><Label htmlFor="product-description">Description</Label><textarea id="product-description" data-testid="admin-product-description" className="min-h-32 w-full rounded-md border bg-transparent p-3 text-sm" value={values.description} onChange={(event) => update("description", event.target.value)} required /></div>
      <div><Label htmlFor="product-price">Price (USD)</Label><Input id="product-price" data-testid="admin-product-price" inputMode="decimal" value={values.price} onChange={(event) => update("price", event.target.value)} required /></div>
      <div><Label htmlFor="product-category">Category</Label><Select id="product-category" data-testid="admin-product-category" value={values.categoryId} onChange={(event) => update("categoryId", event.target.value)} disabled={loadingCategories} required><option value="">Select a category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</Select></div>
      <div><Label htmlFor="product-image-url">Image URL</Label><Input id="product-image-url" data-testid="admin-product-image-url" type="url" value={values.imageUrl} onChange={(event) => update("imageUrl", event.target.value)} required /></div>
      <div><Label htmlFor="product-rating">Rating</Label><Input id="product-rating" data-testid="admin-product-rating" type="number" min="0" max="5" step="any" value={values.rating} onChange={(event) => update("rating", event.target.value)} /></div>
      <div><Label htmlFor="product-reviews-count">Reviews Count</Label><Input id="product-reviews-count" data-testid="admin-product-reviews-count" type="number" min="0" step="1" value={values.reviewsCount} onChange={(event) => update("reviewsCount", event.target.value)} /></div>
      <div className="flex gap-3"><button type="submit" data-testid="admin-product-submit" disabled={submitting || loadingCategories || (productId !== undefined && expectedVersion === undefined)} className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">{submitting ? "Saving..." : productId ? "Save Changes" : "Create Product"}</button><button type="button" onClick={() => router.push("/admin/products")} className="rounded-md border px-4 py-2 text-sm">Cancel</button></div>
    </form>
  );
}
