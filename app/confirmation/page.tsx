"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { apiClient } from "@/lib/api-client/client";
import { NetworkError, RequestAbortedError, RestApiError } from "@/lib/api-client/errors";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CheckCircle, Info, XCircle } from "lucide-react";

type OrderStatus = "CONFIRMED" | "PAYMENT_FAILED" | "COMPLETED" | "CANCELLED";
type PaymentResult = "APPROVED" | "REJECTED";
type PaymentStatus = "APPROVED" | "REJECTED" | "VOIDED";

interface Order {
  id: string;
  orderNumber: string;
  userId: string | null;
  status: OrderStatus;
  totals: {
    subtotalMinor: number;
    taxRateBps: number;
    taxMinor: number;
    shippingMinor: number;
    totalMinor: number;
    currency: "USD";
  };
  payment: {
    reference: string;
    result: PaymentResult;
    status: PaymentStatus;
    amountMinor: number;
    currency: "USD";
    rejectionCode: string | null;
    processedAt: string;
    voidedAt: string | null;
  };
  createdAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
}

function LoadingState() {
  return (
    <div className="container mx-auto px-4 py-16 text-center" data-testid="confirmation-loading">
      Loading order...
    </div>
  );
}

function ErrorState({ message, testId = "confirmation-error" }: { message: string; testId?: string }) {
  return (
    <div className="container mx-auto px-4 py-16 text-center" data-testid={testId}>
      <p className="text-destructive text-lg mb-6">{message}</p>
      <Link href="/products">
        <Button data-testid="back-to-catalog-button">Back to Catalog</Button>
      </Link>
    </div>
  );
}

function requestErrorMessage(error: unknown): string {
  if (error instanceof RestApiError) {
    if (error.status === 404) return "The order could not be found.";
    if (error.status === 401 || error.status === 403) return "You are not authorized to view this order.";
    if (error.status === 503 || error.problem?.code === "SERVICE_UNAVAILABLE") {
      return "The order service is temporarily unavailable.";
    }
    return error.problem?.detail || "Unable to load the order.";
  }
  if (error instanceof NetworkError) return "Unable to reach the order service.";
  return "Unable to load the order.";
}

function formatMoney(amountMinor: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(amountMinor / 100);
}

function formatStatus(status: string): string {
  return status.replaceAll("_", " ");
}

function OrderConfirmation({ orderId }: { orderId: string }) {
  const { status, identityRevision } = useAuth();
  const [order, setOrder] = useState<Order>();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [resultKey, setResultKey] = useState<{ orderId: string; identityRevision: number }>();

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const requestIdentityRevision = identityRevision;
    const identityReady = status === "GUEST" || status === "AUTHENTICATED";

    setOrder(undefined);
    setError(undefined);
    setResultKey(undefined);
    setIsLoading(identityReady);

    if (!identityReady) {
      return () => {
        active = false;
        controller.abort();
      };
    }

    apiClient.request<Order>(`/orders/${encodeURIComponent(orderId)}`, {
      signal: controller.signal,
    }).then((nextOrder) => {
      if (!controller.signal.aborted && active) {
        setOrder(nextOrder);
        setResultKey({ orderId, identityRevision: requestIdentityRevision });
        setIsLoading(false);
      }
    }).catch((requestError) => {
      if (controller.signal.aborted || !active || requestError instanceof RequestAbortedError) return;
      setError(requestErrorMessage(requestError));
      setResultKey({ orderId, identityRevision: requestIdentityRevision });
      setIsLoading(false);
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [identityRevision, orderId, status]);

  const resultIsCurrent = resultKey?.orderId === orderId && resultKey.identityRevision === identityRevision;
  const activeOrder = resultIsCurrent ? order : undefined;
  const activeError = resultIsCurrent ? error : undefined;
  const identityReady = status === "GUEST" || status === "AUTHENTICATED";
  const activeIsLoading = status === "INITIALIZING" || (identityReady && (!resultIsCurrent || isLoading));

  if (activeIsLoading) return <LoadingState />;
  if (activeError || !activeOrder) return <ErrorState message={activeError ?? "Unable to load the order."} />;

  const paymentFailed = activeOrder.status === "PAYMENT_FAILED" && activeOrder.payment.result === "REJECTED";
  const isConfirmed = activeOrder.status === "CONFIRMED" && activeOrder.payment.result === "APPROVED";
  const StatusIcon = isConfirmed ? CheckCircle : paymentFailed ? XCircle : Info;
  const statusIconTestId = isConfirmed ? "success-icon" : paymentFailed ? "payment-failed-icon" : "order-status-icon";
  const statusIconClassName = isConfirmed ? "text-green-600" : paymentFailed ? "text-destructive" : "text-muted-foreground";
  const title = paymentFailed ? "Payment Failed" : isConfirmed ? "Order Confirmed" : `Order ${formatStatus(activeOrder.status)}`;
  const description = paymentFailed
    ? "The simulated payment was rejected. The order was recorded and you can return to your cart."
    : isConfirmed
      ? "Thank you for your purchase."
      : "The order was retrieved from the backend.";

  return (
    <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24">
      <div className="max-w-2xl mx-auto">
        <Card>
          <CardContent className="p-8 md:p-12 text-center">
            <StatusIcon
              className={`mx-auto h-20 w-20 mb-6 ${statusIconClassName}`}
              data-testid={statusIconTestId}
            />
            <h1 className="text-4xl font-bold mb-4" data-testid="confirmation-title">
              {title}
            </h1>
            <p className="text-lg text-muted-foreground mb-6">{description}</p>

            <div className="mb-8 p-6 bg-muted rounded-lg border-2 border-primary/20">
              <p className="text-sm text-muted-foreground mb-2">Your Order Number</p>
              <p className="text-3xl md:text-4xl font-bold font-mono text-primary" data-testid="order-number">
                {activeOrder.orderNumber}
              </p>
            </div>

            <div className="space-y-4 mb-8 text-left bg-muted p-6 rounded-lg">
              <h2 className="font-semibold text-lg">Order Details</h2>
              <p className="flex justify-between gap-4 text-sm">
                <span className="text-muted-foreground">Order Status</span>
                <span data-testid="order-status">{formatStatus(activeOrder.status)}</span>
              </p>
              <p className="flex justify-between gap-4 text-sm">
                <span className="text-muted-foreground">Payment Result</span>
                <span data-testid="payment-result">{activeOrder.payment.result}</span>
              </p>
              <p className="flex justify-between gap-4 text-sm">
                <span className="text-muted-foreground">Payment Reference</span>
                <span data-testid="payment-reference">{activeOrder.payment.reference}</span>
              </p>
              <p className="flex justify-between gap-4 text-sm">
                <span className="text-muted-foreground">Order Total</span>
                <span data-testid="order-total">{formatMoney(activeOrder.totals.totalMinor, activeOrder.totals.currency)}</span>
              </p>
              <p className="flex justify-between gap-4 text-sm">
                <span className="text-muted-foreground">Created</span>
                <span data-testid="creation-date">{new Date(activeOrder.createdAt).toLocaleString("en-US")}</span>
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              {paymentFailed && (
                <Link href="/cart">
                  <Button size="lg" data-testid="back-to-cart-button">Back to Cart</Button>
                </Link>
              )}
              <Link href="/products">
                <Button size="lg" variant={paymentFailed ? "outline" : "default"} data-testid="continue-shopping-button">
                  Continue Shopping
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ConfirmationContent() {
  const searchParams = useSearchParams();
  const orderId = searchParams.get("orderId")?.trim() ?? "";

  if (!orderId) {
    return <ErrorState message="The order identifier is missing." testId="confirmation-missing-order" />;
  }

  return <OrderConfirmation key={orderId} orderId={orderId} />;
}

export default function ConfirmationPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <ConfirmationContent />
    </Suspense>
  );
}
