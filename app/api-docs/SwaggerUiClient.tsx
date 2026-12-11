"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import "swagger-ui-react/swagger-ui.css";

const SwaggerUI = dynamic(() => import("swagger-ui-react"), {
  ssr: false,
});

type SwaggerUIComponentProps = ComponentProps<typeof SwaggerUI>;
type SwaggerRequest = Parameters<
  NonNullable<SwaggerUIComponentProps["requestInterceptor"]>
>[0];

function requestInterceptor(request: SwaggerRequest): SwaggerRequest {
  let targetUrl: URL;

  try {
    targetUrl = new URL(String(request.url), window.location.origin);
  } catch {
    return request;
  }

  if (targetUrl.origin !== window.location.origin) {
    return request;
  }

  return {
    ...request,
    headers: {
      ...(request.headers ?? {}),
      "X-ShopHub-Request": "1",
    },
  };
}

export function SwaggerUiClient() {
  const swaggerUiProps: SwaggerUIComponentProps & { validatorUrl: null } = {
    url: "/api/openapi",
    tryItOutEnabled: true,
    withCredentials: true,
    showMutatedRequest: true,
    displayOperationId: true,
    validatorUrl: null,
    requestInterceptor,
  };

  return (
    <SwaggerUI {...swaggerUiProps} />
  );
}
