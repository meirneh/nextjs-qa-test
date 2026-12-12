import { ProductForm } from "@/app/admin/products/_components/ProductForm";

export default function NewProductPage() {
  return <main aria-labelledby="new-product-title"><h1 id="new-product-title" className="mb-6 text-3xl font-bold">Create Product</h1><ProductForm /></main>;
}
