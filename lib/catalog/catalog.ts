export interface CatalogCategory {
  id: string;
  name: string;
}

export interface CatalogProduct {
  id: string;
  name: string;
  description: string;
  priceMinor: number;
  currency: "USD";
  category: CatalogCategory;
  imageUrl: string;
  inStock: boolean;
  rating: number;
  reviewsCount: number;
}

export interface Pagination {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface Page<T> {
  items: T[];
  pagination: Pagination;
}

