"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { apiClient } from "@/lib/api-client/client";
import { RequestAbortedError, RestApiError } from "@/lib/api-client/errors";
import { type CatalogCategory, type CatalogProduct, type Page } from "@/lib/catalog/catalog";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useCart } from "@/context/CartContext";
import { Search, Star } from "lucide-react";

const PAGE_SIZE = 20;
type SortValue = "name" | "-name" | "priceMinor" | "-priceMinor" | "-rating";
type AvailabilityValue = "IN_STOCK" | "OUT_OF_STOCK" | "";

function toMinorUnits(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return undefined;
  return Math.round(amount * 100);
}

export default function ProductsPage() {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [availability, setAvailability] = useState<AvailabilityValue>("");
  const [sortBy, setSortBy] = useState<SortValue>("name");
  const [page, setPage] = useState(1);
  const [productsPage, setProductsPage] = useState<Page<CatalogProduct>>();
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCategoriesLoading, setIsCategoriesLoading] = useState(true);
  const [productsError, setProductsError] = useState<string>();
  const [categoriesError, setCategoriesError] = useState<string>();
  const { addToCart, cartAvailable, isLoading: isCartLoading, isMutating, mutationError } = useCart();

  useEffect(() => {
    const controller = new AbortController();

    async function loadCategories() {
      try {
        const response = await apiClient.request<Page<CatalogCategory>>("/categories", {
          query: { page: 1, pageSize: 100, sort: "name" },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setCategories(response.items);
      } catch (requestError) {
        if (controller.signal.aborted || requestError instanceof RequestAbortedError) return;
        setCategoriesError(requestError instanceof RestApiError ? requestError.message : "Unable to load categories.");
      } finally {
        if (!controller.signal.aborted) setIsCategoriesLoading(false);
      }
    }

    void loadCategories();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadProducts() {
      if (controller.signal.aborted) return;
      setIsLoading(true);
      setProductsError(undefined);
      try {
        const response = await apiClient.request<Page<CatalogProduct>>("/products", {
          query: {
            page,
            pageSize: PAGE_SIZE,
            search: searchTerm.trim() || undefined,
            categoryId: selectedCategory || undefined,
            minPriceMinor: toMinorUnits(minPrice),
            maxPriceMinor: toMinorUnits(maxPrice),
            availability: availability || undefined,
            sort: sortBy,
          },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setProductsPage(response);
      } catch (requestError) {
        if (controller.signal.aborted || requestError instanceof RequestAbortedError) return;
        setProductsPage(undefined);
        setProductsError(requestError instanceof RestApiError ? requestError.message : "Unable to load products.");
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    void loadProducts();
    return () => controller.abort();
  }, [availability, maxPrice, minPrice, page, searchTerm, selectedCategory, sortBy]);

  const resetPage = () => setPage(1);
  const products = productsPage?.items ?? [];
  const pagination = productsPage?.pagination;

  const handleAddToCart = async (product: CatalogProduct) => {
    await addToCart(product.id);
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12">
      <div className="mb-8 md:mb-10">
        <h1 className="text-4xl md:text-5xl font-bold mb-3" data-testid="page-title">Products</h1>
        <p className="text-muted-foreground text-lg">Browse our collection of quality products</p>
      </div>

      <div className="mb-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search products..."
            className="pl-9"
            value={searchTerm}
            onChange={(event) => { setSearchTerm(event.target.value); resetPage(); }}
            data-testid="search-input"
          />
        </div>

        <Select
          value={selectedCategory}
          onChange={(event) => { setSelectedCategory(event.target.value); resetPage(); }}
          disabled={isCategoriesLoading}
          data-testid="category-filter"
        >
          <option value="">All Categories</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </Select>
        {categoriesError && <p className="text-sm text-destructive" data-testid="categories-error">{categoriesError}</p>}

        <Select
          value={availability}
          onChange={(event) => { setAvailability(event.target.value as AvailabilityValue); resetPage(); }}
          data-testid="availability-filter"
        >
          <option value="">All Availability</option>
          <option value="IN_STOCK">In Stock</option>
          <option value="OUT_OF_STOCK">Out of Stock</option>
        </Select>

        <Input
          type="number"
          min="0"
          step="0.01"
          placeholder="Min price"
          value={minPrice}
          onChange={(event) => { setMinPrice(event.target.value); resetPage(); }}
          data-testid="min-price-filter"
        />

        <Input
          type="number"
          min="0"
          step="0.01"
          placeholder="Max price"
          value={maxPrice}
          onChange={(event) => { setMaxPrice(event.target.value); resetPage(); }}
          data-testid="max-price-filter"
        />

        <Select
          value={sortBy}
          onChange={(event) => { setSortBy(event.target.value as SortValue); resetPage(); }}
          data-testid="sort-select"
        >
          <option value="name">Name (A-Z)</option>
          <option value="-name">Name (Z-A)</option>
          <option value="priceMinor">Price (Low to High)</option>
          <option value="-priceMinor">Price (High to Low)</option>
          <option value="-rating">Rating</option>
        </Select>
      </div>

      {isLoading && <div className="text-center py-16 md:py-20" data-testid="loading-state"><p className="text-muted-foreground text-lg">Loading products...</p></div>}
      {!isLoading && productsError && <div className="text-center py-16 md:py-20" data-testid="request-error"><p className="text-destructive text-lg">{productsError}</p></div>}
      {!isCartLoading && !cartAvailable && <p className="mb-6 text-center text-sm text-destructive" data-testid="cart-unavailable-message">Shopping cart is currently unavailable.</p>}
      {!isLoading && Boolean(mutationError) && <p className="mb-6 text-center text-sm text-destructive" data-testid="cart-mutation-error">Unable to update the cart. Please try again.</p>}
      {!isLoading && !productsError && products.length === 0 && <div className="text-center py-16 md:py-20" data-testid="no-products"><p className="text-muted-foreground text-lg">No products found</p></div>}

      {!isLoading && !productsError && products.length > 0 && (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {products.map((product) => (
            <Card key={product.id} className="flex flex-col" data-testid={`product-card-${product.id}`}>
              <CardHeader className="p-0">
                <div className="relative aspect-square overflow-hidden rounded-t-xl">
                  <Image src={product.imageUrl} alt={product.name} fill className="object-cover transition-transform hover:scale-105" data-testid={`product-image-${product.id}`} />
                  {!product.inStock && <Badge variant="secondary" className="absolute right-2 top-2" data-testid={`out-of-stock-badge-${product.id}`}>Out of Stock</Badge>}
                </div>
              </CardHeader>
              <CardContent className="flex-1 p-4">
                <CardTitle className="mb-2 text-lg" data-testid={`product-name-${product.id}`}>{product.name}</CardTitle>
                <p className="text-sm text-muted-foreground mb-3 line-clamp-2">{product.description}</p>
                <div className="flex items-center gap-1 mb-2">
                  <Star className="h-4 w-4 fill-primary text-primary" />
                  <span className="text-sm font-medium" data-testid={`product-rating-${product.id}`}>{product.rating}</span>
                  <span className="text-sm text-muted-foreground">({product.reviewsCount})</span>
                </div>
                <p className="text-2xl font-bold" data-testid={`product-price-${product.id}`}>${(product.priceMinor / 100).toFixed(2)}</p>
              </CardContent>
              <CardFooter className="p-4 pt-0 flex gap-2">
                <Link href={`/products/${product.id}`} className="flex-1">
                  <Button variant="outline" className="w-full" data-testid={`view-details-${product.id}`}>View Details</Button>
                </Link>
                <Button onClick={() => void handleAddToCart(product)} disabled={!product.inStock || !cartAvailable || isCartLoading || isMutating} className="flex-1" data-testid={`add-to-cart-${product.id}`}>Add to Cart</Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      {!isLoading && !productsError && pagination && (
        <>
          <div className="mt-10 md:mt-12 text-center text-sm text-muted-foreground" data-testid="product-count">Showing {products.length} of {pagination.totalItems} products</div>
          {pagination.totalPages > 1 && (
            <div className="mt-6 flex items-center justify-center gap-4" data-testid="pagination-controls">
              <Button variant="outline" disabled={pagination.page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} data-testid="pagination-previous">Previous</Button>
              <span className="text-sm" data-testid="pagination-status">Page {pagination.page} of {pagination.totalPages}</span>
              <Button variant="outline" disabled={pagination.page >= pagination.totalPages} onClick={() => setPage((current) => Math.min(pagination.totalPages, current + 1))} data-testid="pagination-next">Next</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
