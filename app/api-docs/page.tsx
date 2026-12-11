import { SwaggerUiClient } from "./SwaggerUiClient";

export const metadata = {
  title: "ShopHub API Documentation",
  description: "Interactive documentation for the ShopHub REST API.",
};

export default function ApiDocsPage() {
  return (
    <main aria-labelledby="api-docs-title">
      <h1 id="api-docs-title" className="sr-only">
        ShopHub API Documentation
      </h1>
      <SwaggerUiClient />
    </main>
  );
}
