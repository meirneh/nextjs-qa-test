import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const navigation = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/categories", label: "Categories" },
  { href: "/admin/inventory", label: "Inventory" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/orders", label: "Orders" },
];

export default function AdminLayout({
  children: _children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="min-h-[calc(100vh-4rem)] bg-muted/20">
      <div className="container mx-auto px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-muted-foreground">ShopHub Admin</p>
            <nav aria-label="Breadcrumbs" className="mt-1 text-sm">
              <Link className="text-muted-foreground hover:underline" href="/">
                Store
              </Link>
              <span aria-hidden="true" className="mx-2">/</span>
              <span>Admin</span>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">Administrator unavailable</span>
            <Link className={buttonVariants({ variant: "outline" })} data-testid="admin-back-to-store" href="/">
              Back to Store
            </Link>
          </div>
        </div>

        <nav aria-label="Admin navigation" data-testid="admin-navigation" className="mb-6 overflow-x-auto">
          <div className="flex min-w-max gap-2">
            {navigation.map((item) => (
              <Link className={buttonVariants({ variant: "ghost" })} href={item.href} key={item.href}>
                {item.label}
              </Link>
            ))}
          </div>
        </nav>

        <Card data-testid="admin-access-unavailable">
          <CardHeader>
            <CardTitle>Admin access is temporarily unavailable</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              ShopHub could not confirm an administrator identity. Administrative content is unavailable until authentication is implemented.
            </p>
          </CardContent>
        </Card>

      </div>
    </div>
  );
}
