"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCart } from "@/context/CartContext";
import { apiClient } from "@/lib/api-client/client";
import { NetworkError, RequestAbortedError, RestApiError } from "@/lib/api-client/errors";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CheckoutFormData } from "@/types/product";

type CheckoutFormFields = Omit<CheckoutFormData, "cardNumber" | "cardName" | "expiryDate" | "cvv">;
type PaymentScenario = "APPROVED" | "REJECTED";

interface CheckoutRequest {
  confirmationToken: string;
  customer: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
  };
  shipping: {
    address: string;
    city: string;
    state: string;
    zipCode: string;
  };
  payment: {
    scenario: PaymentScenario;
  };
}

interface CheckoutConfirmation {
  confirmationToken: string;
  expiresAt: string;
}

interface CheckoutResult {
  orderId: string;
  orderNumber: string;
  status: "CONFIRMED" | "PAYMENT_FAILED";
  createdAt: string;
  totals: {
    subtotalMinor: number;
    taxRateBps: 1000;
    taxMinor: number;
    shippingMinor: 0;
    totalMinor: number;
    currency: "USD";
  };
  payment: {
    reference: string;
    result: "APPROVED" | "REJECTED";
    amountMinor: number;
    currency: "USD";
    rejectionCode: string | null;
    processedAt: string;
  };
}

interface PendingCheckoutAttempt {
  idempotencyKey: string;
  confirmationToken?: string;
  request?: CheckoutRequest;
}

type SubmissionState = "idle" | "submitting" | "uncertain" | "completed";

function errorMessage(error: unknown): string {
  if (!(error instanceof RestApiError)) {
    if (error instanceof NetworkError) return "Unable to reach the checkout service.";
    if (error instanceof RequestAbortedError) return "The checkout request was cancelled. Retry the order request.";
    return "Unable to complete checkout.";
  }

  switch (error.problem?.code) {
    case "CONFIRMATION_EXPIRED":
      return "The checkout confirmation has expired. Review the cart and try again.";
    case "CONFIRMATION_STALE":
      return "The cart changed before checkout. Review the cart and try again.";
    case "CONFIRMATION_KEY_MISMATCH":
      return "The checkout confirmation is no longer valid. Review the cart and try again.";
    case "PRICE_CHANGED":
      return "A product price changed before checkout. Review the cart and try again.";
    case "CART_EMPTY":
      return "The cart is empty. Add products before checking out.";
    case "PRODUCT_ARCHIVED":
      return "A product in the cart is no longer available. Review the cart and try again.";
    case "CATEGORY_ARCHIVED":
      return "A product category in the cart is no longer available. Review the cart and try again.";
    case "IDEMPOTENCY_KEY_REUSED":
      return "This checkout attempt cannot be reused with different information.";
    case "STOCK_INSUFFICIENT":
      return "Some products are no longer available in the requested quantity.";
    case "MONEY_LIMIT_EXCEEDED":
      return "The cart total exceeds the supported limit.";
    case "SERVICE_UNAVAILABLE":
      return "Checkout is temporarily unavailable. Retry the order request.";
    default:
      return error.problem?.detail || "Unable to complete checkout.";
  }
}

function isDefinitiveInitialOrderRejection(error: unknown): boolean {
  if (!(error instanceof RestApiError)) return false;

  switch (error.problem?.code) {
    case "CONFIRMATION_EXPIRED":
    case "CONFIRMATION_STALE":
    case "CONFIRMATION_KEY_MISMATCH":
    case "PRICE_CHANGED":
    case "CART_EMPTY":
    case "PRODUCT_ARCHIVED":
    case "CATEGORY_ARCHIVED":
    case "STOCK_INSUFFICIENT":
    case "MONEY_LIMIT_EXCEEDED":
    case "INVALID_IDEMPOTENCY_KEY":
    case "VALIDATION_ERROR":
    case "INVALID_TYPE":
    case "OUT_OF_RANGE":
    case "REQUEST_TOO_LARGE":
      return true;
    default:
      return false;
  }
}

function requireOrderId(result: CheckoutResult): string {
  if (typeof result?.orderId !== "string" || result.orderId.length === 0) {
    throw new Error("The checkout response did not identify an order.");
  }
  return result.orderId;
}

export default function CheckoutPage() {
  const router = useRouter();
  const {
    cart,
    summary,
    isLoading,
    isMutating,
    cartAvailable,
    pendingMergeStatus,
    pendingMergeLoading,
    pendingMergeMutating,
    mutationError,
    refreshCart,
  } = useCart();
  const items = cart?.items ?? [];
  const [errors, setErrors] = useState<Partial<Record<keyof CheckoutFormFields, string>>>({});
  const [checkoutError, setCheckoutError] = useState<string>();
  const [submissionState, setSubmissionState] = useState<SubmissionState>("idle");
  const [paymentScenario, setPaymentScenario] = useState<PaymentScenario>("APPROVED");
  const pendingAttemptRef = useRef<PendingCheckoutAttempt | undefined>(undefined);
  const submissionInFlightRef = useRef(false);

  const pendingMergeBlocksCheckout = pendingMergeLoading
    || pendingMergeMutating
    || (pendingMergeStatus !== "NOT_APPLICABLE" && pendingMergeStatus !== "NONE");
  const pendingMergeCheckoutMessage = pendingMergeLoading
    || pendingMergeStatus === "INITIALIZING"
    || pendingMergeStatus === "SYNCHRONIZING"
    ? "Checkout is unavailable while the pending cart merge is being confirmed."
    : pendingMergeStatus === "PENDING"
      ? "Resolve the pending cart merge before checking out."
      : pendingMergeStatus === "UNAVAILABLE"
        ? "Checkout is unavailable because the pending cart merge could not be confirmed."
        : undefined;

  const [formData, setFormData] = useState<CheckoutFormFields>({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    zipCode: "",
  });

  const validateForm = (): boolean => {
    const newErrors: Partial<Record<keyof CheckoutFormFields, string>> = {};

    // Personal Information Validation
    if (!formData.firstName.trim()) {
      newErrors.firstName = "First name is required";
    }

    if (!formData.lastName.trim()) {
      newErrors.lastName = "Last name is required";
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!formData.email.trim()) {
      newErrors.email = "Email is required";
    } else if (!emailRegex.test(formData.email)) {
      newErrors.email = "Invalid email format";
    }

    const phoneRegex = /^\d{10}$/;
    if (!formData.phone.trim()) {
      newErrors.phone = "Phone number is required";
    } else if (!phoneRegex.test(formData.phone.replace(/\D/g, ""))) {
      newErrors.phone = "Phone must be 10 digits";
    }

    // Address Validation
    if (!formData.address.trim()) {
      newErrors.address = "Address is required";
    }

    if (!formData.city.trim()) {
      newErrors.city = "City is required";
    }

    if (!formData.state.trim()) {
      newErrors.state = "State is required";
    }

    const zipRegex = /^\d{5}$/;
    if (!formData.zipCode.trim()) {
      newErrors.zipCode = "ZIP code is required";
    } else if (!zipRegex.test(formData.zipCode)) {
      newErrors.zipCode = "ZIP code must be 5 digits";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleChange = (field: keyof CheckoutFormFields, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    // Clear error when user starts typing
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (submissionInFlightRef.current || submissionState === "completed") {
      return;
    }

    const existingAttempt = pendingAttemptRef.current;
    const recoveringAttempt = Boolean(existingAttempt?.request);
    if (existingAttempt && !existingAttempt.request) {
      return;
    }
    if (!existingAttempt && (
      isLoading ||
      isMutating ||
      !cartAvailable ||
      pendingMergeBlocksCheckout ||
      items.length === 0 ||
      !summary?.totals ||
      !summary.checkoutEligible ||
      !summary.summaryToken
    )) {
      setCheckoutError("Checkout is unavailable until the cart is confirmed and eligible.");
      return;
    }
    if (!existingAttempt && !validateForm()) return;

    submissionInFlightRef.current = true;
    setSubmissionState("submitting");
    setCheckoutError(undefined);
    let finalState: SubmissionState = "idle";

    try {
      let attempt = existingAttempt;
      if (attempt?.confirmationToken && attempt.request) {
        const result = await apiClient.request<CheckoutResult>("/orders", {
          method: "POST",
          headers: { "Idempotency-Key": attempt.idempotencyKey },
          body: attempt.request,
        });
        const orderId = requireOrderId(result);

        pendingAttemptRef.current = undefined;
        finalState = "completed";
        setSubmissionState("completed");
        try {
          await refreshCart();
        } catch {
          // The order result remains authoritative if cart synchronization fails.
        }
        router.push(`/confirmation?orderId=${encodeURIComponent(orderId)}`);
        return;
      }

      const idempotencyKey = attempt?.idempotencyKey ?? crypto.randomUUID();
      attempt = { idempotencyKey };
      pendingAttemptRef.current = attempt;

      if (!summary || !summary.summaryToken) {
        throw new Error("Checkout summary is unavailable.");
      }

      const confirmation = await apiClient.request<CheckoutConfirmation>("/cart/checkout-confirmation", {
        method: "POST",
        body: {
          summaryToken: summary.summaryToken,
          idempotencyKey,
        },
      });

      const request: CheckoutRequest = {
        confirmationToken: confirmation.confirmationToken,
        customer: {
          firstName: formData.firstName.trim(),
          lastName: formData.lastName.trim(),
          email: formData.email.trim().toLowerCase(),
          phone: formData.phone.replace(/\D/g, ""),
        },
        shipping: {
          address: formData.address.trim(),
          city: formData.city.trim(),
          state: formData.state.trim(),
          zipCode: formData.zipCode.trim(),
        },
        payment: { scenario: paymentScenario },
      };

      pendingAttemptRef.current = {
        idempotencyKey,
        confirmationToken: confirmation.confirmationToken,
        request,
      };

      const result = await apiClient.request<CheckoutResult>("/orders", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: request,
      });
      const orderId = requireOrderId(result);

      pendingAttemptRef.current = undefined;
      finalState = "completed";
      setSubmissionState("completed");
      try {
        await refreshCart();
      } catch {
        // The order result remains authoritative if cart synchronization fails.
      }
      router.push(`/confirmation?orderId=${encodeURIComponent(orderId)}`);
    } catch (error) {
      const orderRequestWasSent = Boolean(pendingAttemptRef.current?.request);
      const definitiveInitialRejection =
        orderRequestWasSent &&
        !recoveringAttempt &&
        isDefinitiveInitialOrderRejection(error);

      if (orderRequestWasSent && !definitiveInitialRejection) {
        finalState = "uncertain";
        setSubmissionState("uncertain");
        setCheckoutError("The order result could not be confirmed. Retry the order request using the same attempt.");
      } else {
        pendingAttemptRef.current = undefined;
        finalState = "idle";
        setSubmissionState("idle");
        setCheckoutError(errorMessage(error));
        try {
          await refreshCart();
        } catch {
          // Preserve the checkout error when cart synchronization fails.
        }
      }
    } finally {
      submissionInFlightRef.current = false;
      setSubmissionState(finalState);
    }
  };

  const canRecoverPendingAttempt =
    (submissionState === "uncertain" || submissionState === "submitting") &&
    Boolean(pendingAttemptRef.current?.request);
  const checkoutUnavailable = !cartAvailable
    || pendingMergeBlocksCheckout
    || items.length === 0
    || !summary?.totals
    || !summary.checkoutEligible
    || !summary.summaryToken;

  if (canRecoverPendingAttempt) {
    return (
      <div className="container mx-auto px-4 py-16 text-center" data-testid="checkout-recovery">
        <p className="text-destructive text-lg mb-6">The order result could not be confirmed.</p>
        <p className="mb-6 text-sm text-muted-foreground">Retry the order request to resolve this checkout attempt.</p>
        {checkoutError && <p className="mb-6 text-sm text-destructive" data-testid="checkout-error">{checkoutError}</p>}
        <form onSubmit={handleSubmit}>
          <Button type="submit" disabled={submissionState === "submitting"} data-testid="retry-order-button">
            {submissionState === "submitting" ? "Retrying Order Request..." : "Retry Order Request"}
          </Button>
        </form>
      </div>
    );
  }

  if (submissionState === "submitting") {
    return (
      <div className="container mx-auto px-4 py-16 text-center" role="status">
        Processing your order...
      </div>
    );
  }

  if (submissionState === "completed") {
    return (
      <div className="container mx-auto px-4 py-16 text-center" role="status">
        Redirecting to order confirmation...
      </div>
    );
  }

  if (isLoading) {
    return <div className="container mx-auto px-4 py-16 text-center" data-testid="checkout-loading">Loading cart...</div>;
  }

  if (checkoutUnavailable) {
    return (
      <div className="container mx-auto px-4 py-16 text-center" data-testid="checkout-unavailable">
        <p className="text-destructive text-lg mb-6">{pendingMergeCheckoutMessage ?? "Checkout is unavailable until the cart is confirmed and eligible."}</p>
        <Link href="/cart"><Button>Back to Cart</Button></Link>
      </div>
    );
  }

  if (!summary || !summary.totals || !summary.summaryToken) {
    return null;
  }

  const totals = summary.totals;

  const formatMoney = (valueMinor: number | null) => {
    if (valueMinor === null) return "Unavailable";
    return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: totals.currency,
    }).format(valueMinor / 100);
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12">
      <h1 className="text-4xl md:text-5xl font-bold mb-8 md:mb-10" data-testid="checkout-title">
        Checkout
      </h1>
      {Boolean(checkoutError || mutationError) && <p className="mb-6 text-sm text-destructive" data-testid="checkout-error">{checkoutError ?? "Unable to update the cart."}</p>}

      <form onSubmit={handleSubmit}>
        <div className="grid gap-8 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6 md:space-y-8">
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="text-xl">Personal Information</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 md:space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="firstName">
                      First Name <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="firstName"
                      value={formData.firstName}
                      onChange={(e) => handleChange("firstName", e.target.value)}
                      data-testid="first-name-input"
                    />
                    {errors.firstName && (
                      <p className="text-sm text-destructive mt-1" data-testid="first-name-error">
                        {errors.firstName}
                      </p>
                    )}
                  </div>

                  <div>
                    <Label htmlFor="lastName">
                      Last Name <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="lastName"
                      value={formData.lastName}
                      onChange={(e) => handleChange("lastName", e.target.value)}
                      data-testid="last-name-input"
                    />
                    {errors.lastName && (
                      <p className="text-sm text-destructive mt-1" data-testid="last-name-error">
                        {errors.lastName}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <Label htmlFor="email">
                    Email <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => handleChange("email", e.target.value)}
                    data-testid="email-input"
                  />
                  {errors.email && (
                    <p className="text-sm text-destructive mt-1" data-testid="email-error">
                      {errors.email}
                    </p>
                  )}
                </div>

                <div>
                  <Label htmlFor="phone">
                    Phone Number <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="phone"
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => handleChange("phone", e.target.value)}
                    data-testid="phone-input"
                  />
                  {errors.phone && (
                    <p className="text-sm text-destructive mt-1" data-testid="phone-error">
                      {errors.phone}
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="text-xl">Shipping Address</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 md:space-y-5">
                <div>
                  <Label htmlFor="address">
                    Street Address <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="address"
                    value={formData.address}
                    onChange={(e) => handleChange("address", e.target.value)}
                    data-testid="address-input"
                  />
                  {errors.address && (
                    <p className="text-sm text-destructive mt-1" data-testid="address-error">
                      {errors.address}
                    </p>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <Label htmlFor="city">
                      City <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="city"
                      value={formData.city}
                      onChange={(e) => handleChange("city", e.target.value)}
                      data-testid="city-input"
                    />
                    {errors.city && (
                      <p className="text-sm text-destructive mt-1" data-testid="city-error">
                        {errors.city}
                      </p>
                    )}
                  </div>

                  <div>
                    <Label htmlFor="state">
                      State <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="state"
                      value={formData.state}
                      onChange={(e) => handleChange("state", e.target.value)}
                      data-testid="state-input"
                    />
                    {errors.state && (
                      <p className="text-sm text-destructive mt-1" data-testid="state-error">
                        {errors.state}
                      </p>
                    )}
                  </div>

                  <div>
                    <Label htmlFor="zipCode">
                      ZIP Code <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="zipCode"
                      value={formData.zipCode}
                      onChange={(e) => handleChange("zipCode", e.target.value)}
                      data-testid="zip-input"
                    />
                    {errors.zipCode && (
                      <p className="text-sm text-destructive mt-1" data-testid="zip-error">
                        {errors.zipCode}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="text-xl">Payment Information</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 md:space-y-5">
                <p className="text-sm text-muted-foreground" data-testid="payment-info">
                  ShopHub uses simulated payments. No real payment will be processed.
                </p>
                <fieldset className="space-y-3">
                  <legend className="text-sm font-medium">Payment scenario</legend>
                  <label className="flex items-center gap-2" htmlFor="payment-approved">
                    <input
                      id="payment-approved"
                      type="radio"
                      name="paymentScenario"
                      value="APPROVED"
                      checked={paymentScenario === "APPROVED"}
                      onChange={() => setPaymentScenario("APPROVED")}
                      data-testid="payment-approved-option"
                    />
                    <span>Approved</span>
                  </label>
                  <label className="flex items-center gap-2" htmlFor="payment-rejected">
                    <input
                      id="payment-rejected"
                      type="radio"
                      name="paymentScenario"
                      value="REJECTED"
                      checked={paymentScenario === "REJECTED"}
                      onChange={() => setPaymentScenario("REJECTED")}
                      data-testid="payment-rejected-option"
                    />
                    <span>Rejected</span>
                  </label>
                </fieldset>
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-1">
            <Card className="sticky top-24">
              <CardHeader className="pb-4">
                <CardTitle className="text-xl">Order Summary</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 md:space-y-5">
                <div className="space-y-2">
                  {items.map((item) => (
                    <div
                      key={item.product.id}
                      className="flex justify-between text-sm"
                    >
                      <span>
                        {item.product.name} x {item.quantity}
                      </span>
                      <span>{formatMoney(item.lineTotal)}</span>
                    </div>
                  ))}
                </div>

                <div className="border-t pt-4 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span data-testid="checkout-subtotal">{formatMoney(totals.subtotalMinor)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Tax (10%)</span>
                    <span data-testid="checkout-tax">{formatMoney(totals.taxMinor)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-lg pt-2 border-t">
                    <span>Total</span>
                    <span data-testid="checkout-total">{formatMoney(totals.totalMinor)}</span>
                  </div>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={isLoading || isMutating || !cartAvailable || pendingMergeBlocksCheckout || items.length === 0 || !summary?.totals || !summary.checkoutEligible || !summary.summaryToken}
                  data-testid="place-order-button"
                >
                  {submissionState === "uncertain" ? "Retry Order Request" : "Place Order"}
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </form>
    </div>
  );
}
