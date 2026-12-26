"use client";

import { ContactSalesDialog } from "@/features/landing/components/contact-sales-dialog";
import { HiringPlanFeatures } from "@/features/landing/components/hiring-plan-features";
import { useParams, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CancelSubscriptionDialog } from "@/components/cancel-subscription-dialog";
import { startOrgProCheckout } from "@/features/subscriptions/lib/org-checkout";
import {
  BILLING_CURRENCY,
  BILLING_INTERVAL_LABELS,
  BILLING_INTERVALS,
  formatInr,
  formatSeatMonthlyHeadline,
  formatSeatPriceLabel,
  formatUsd,
  getProSavingsPercent,
  type BillingInterval,
} from "@/lib/pricing";
import {
  ENTERPRISE_PLAN,
  HIRING_PLAN_NAMES,
  MAX_SEATS,
  minSeatsFor,
  periodTotal,
  type OrgPlanTier,
  type PaidHiringPlan,
} from "@/lib/hiring-plans";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldLabel, FieldTitle } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  PageHeader,
  PageSkeleton,
  QueryError,
} from "@/features/organization/components/workspace-ui";
import { getIntervalCheckoutUnavailableMessage } from "@/lib/billing";

type OrgBillingState = {
  razorpayReady: boolean;
  availableIntervals?: BillingInterval[];
  planIntervals?: Record<PaidHiringPlan, BillingInterval[]>;
  seats?: number | null;
  interval?: BillingInterval | null;
  canManageBilling: boolean;
  organization: { id: string; slug: string; name: string };
  subscription: {
    status: "ACTIVE" | "PENDING";
    cancelAtPeriodEnd: boolean;
    currentPeriodEnd: string | null;
  } | null;
  access: {
    plan: "free" | "pro";
    maxOpenJobs: number | null;
    maxOpenJobsPerWorkspace?: number | null;
    maxWorkspaces: number | null;
    canPublishMoreJobs: boolean;
    canCreateMoreWorkspaces: boolean;
    openJobCount: number;
    workspaceCount: number;
    tier?: OrgPlanTier;
    seatLimit: number | null;
    seatsUsed: number;
    activeMembers: number;
    pendingInvites: number;
    canAddSeatHolder: boolean;
  };
};

function formatBillingDate(value: string | null | undefined) {
  if (!value) return null;
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(
    new Date(value),
  );
}

/** Lowercase the first letter, but leave acronyms such as SSO alone. */
function midSentence(label: string) {
  return /^[A-Z]{2}/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1);
}

export default function CompanyBillingPage() {
  const params = useParams<{ orgSlug: string }>();
  const orgSlug = params.orgSlug;
  const searchParams = useSearchParams();
  const returning = searchParams.has("return");
  const cancelled = searchParams.has("cancelled");

  const [billing, setBilling] = useState<OrgBillingState | null>(null);
  const [loading, setLoading] = useState(true);
  const [subscribing, setSubscribing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [razorpayLoaded, setRazorpayLoaded] = useState(false);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [billingInterval, setBillingInterval] =
    useState<BillingInterval>("yearly");
  const [selectedPlan, setSelectedPlan] = useState<PaidHiringPlan>("pro");
  const [seatCount, setSeatCount] = useState(1);
  const [seatTarget0, setSeatTarget] = useState<number | null>(null);
  const [changingSeats, setChangingSeats] = useState(false);
  const [checkoutIntervals, setCheckoutIntervals] = useState<BillingInterval[]>([
    "monthly",
  ]);

  const loadBilling = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/org-billing/me?orgSlug=${encodeURIComponent(orgSlug)}`,
        { cache: "no-store" },
      );
      const data = await res.json();
      if (!res.ok) {
        setBilling(null);
        setError(data.error ?? "Failed to load billing");
        return;
      }
      setError(null);
      setBilling(data);
      const intervals =
        data.availableIntervals?.length > 0
          ? data.availableIntervals
          : (["monthly"] as BillingInterval[]);
      setCheckoutIntervals(intervals);
    } catch {
      setBilling(null);
      setError("Failed to load billing");
    } finally {
      setLoading(false);
    }
  }, [orgSlug]);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  useEffect(() => {
    if (!returning) return;
    if (billing?.access?.plan === "pro") return;
    if (billing?.subscription?.status !== "PENDING") return;
    const interval = window.setInterval(() => {
      void loadBilling();
    }, 3000);
    return () => window.clearInterval(interval);
  }, [returning, billing, loadBilling]);

  useEffect(() => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => setRazorpayLoaded(true);
    document.body.appendChild(script);
    return () => {
      document.body.removeChild(script);
    };
  }, []);

  async function subscribe() {
    setError(null);
    setSubscribing(true);
    try {
      await startOrgProCheckout({
        orgSlug,
        interval: billingInterval,
        plan: selectedPlan,
        seats: Math.max(
          seatCount,
          minSeatsFor(selectedPlan),
          billing?.access.seatsUsed ?? 1,
        ),
        razorpayLoaded,
        onError: setError,
        onDismiss: loadBilling,
      });
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSubscribing(false);
    }
  }

  async function changeSeats(seats: number) {
    setError(null);
    setChangingSeats(true);
    try {
      const res = await fetch("/api/org-billing/seats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgSlug, seats }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        effective?: string;
      };
      if (!res.ok) {
        setError(body.error ?? "Could not change seats.");
        return;
      }
      toast.success(
        body.effective === "cycle_end"
          ? "Seats reduced. Billing changes at the end of this period."
          : "Seats updated.",
      );
      setSeatTarget(null);
      await loadBilling();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setChangingSeats(false);
    }
  }

  async function cancelSubscription() {
    setError(null);
    setCancelling(true);
    try {
      const res = await fetch("/api/org-billing/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgSlug }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? "Failed to cancel subscription.");
        setCancelling(false);
        setShowCancelDialog(false);
        return;
      }
      window.location.href = `/company/${orgSlug}/billing?cancelled=true`;
    } catch {
      setError("Something went wrong. Please try again.");
      setCancelling(false);
      setShowCancelDialog(false);
    }
  }

  if (loading) {
    return <PageSkeleton className="max-w-3xl" />;
  }

  if (!billing) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-6 p-4 md:p-8">
        <header className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">Organization plan</h1>
        </header>
        <p className="rounded-[var(--radius-md)] bg-danger-bg px-4 py-3 text-body-sm text-danger">
          {error ?? "Failed to load billing"}
        </p>
        <Button
          variant="outline"
          onClick={() => {
            setLoading(true);
            setError(null);
            void loadBilling();
          }}
        >
          Try again
        </Button>
      </div>
    );
  }

  const isPaid = billing.access.plan === "pro";
  const tier = billing.access.tier ?? (isPaid ? "pro" : "free");
  const paymentsReady = billing.razorpayReady;
  const canManage = billing.canManageBilling;
  const isPending = billing.subscription?.status === "PENDING";
  const cancelAtPeriodEnd =
    billing.subscription?.status === "ACTIVE" &&
    billing.subscription.cancelAtPeriodEnd;
  const currentPeriodEnd = formatBillingDate(
    billing.subscription?.currentPeriodEnd,
  );
  const planIntervals =
    billing.planIntervals?.[selectedPlan] ?? checkoutIntervals;
  const intervalCheckoutReady = planIntervals.includes(billingInterval);
  const seatLimit = billing.access.seatLimit;
  const seatsInUse = billing.access.seatsUsed ?? 0;
  const minSeats = Math.max(minSeatsFor(selectedPlan), seatsInUse || 1);
  const checkoutSeats = Math.max(seatCount, minSeats);
  const perSeatPlan = tier !== "free";
  const paidSeats = billing.seats ?? seatLimit ?? 0;
  const seatTarget = Math.max(seatTarget0 ?? paidSeats, 1);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 md:p-8">
      <PageHeader
        title="Hiring plan"
        description="Proof-based ranking, references, compare, the gap report and pipeline are on every plan. Talent search starts on Pro. Paid plans are priced per seat."
      />

      {returning && isPending ? (
        <Alert>
          <AlertDescription>
            Payment is being processed. This page updates when your plan activates.
          </AlertDescription>
        </Alert>
      ) : null}

      {cancelled && cancelAtPeriodEnd ? (
        <Alert>
          <CheckCircle2 className="h-4 w-4 text-success" />
          <AlertDescription>
            Subscription cancelled. Your plan stays active
            {currentPeriodEnd ? ` through ${currentPeriodEnd}` : " through the current billing cycle"}.
          </AlertDescription>
        </Alert>
      ) : null}

      {error ? <QueryError error={new Error(error)} /> : null}

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{HIRING_PLAN_NAMES[tier]} plan</h2>
          </CardTitle>
          {currentPeriodEnd && isPaid ? (
            <CardDescription>Current period ends {currentPeriodEnd}.</CardDescription>
          ) : null}
          <CardAction>
            <Badge variant={isPaid ? "brand" : "neutral"}>
              {cancelAtPeriodEnd ? "Cancels at period end" : isPaid ? "Active" : "Free"}
            </Badge>
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between text-body-sm">
              <span className="text-text-secondary">Seats used</span>
              <span className="tabular-nums text-text-primary">
                {seatsInUse}
                {seatLimit != null ? ` / ${seatLimit}` : " · unlimited"}
              </span>
            </div>
            {seatLimit != null ? (
              <Progress
                value={Math.min(100, (seatsInUse / Math.max(seatLimit, 1)) * 100)}
                className="h-1.5 bg-surface-sunken [&>[data-slot=progress-indicator]]:bg-brand-primary"
                aria-label="Seats used"
              />
            ) : null}
            <p className="text-xs text-text-muted">
              {billing.access.activeMembers ?? 0} member
              {(billing.access.activeMembers ?? 0) === 1 ? "" : "s"} ·{" "}
              {billing.access.pendingInvites ?? 0} pending invite
              {(billing.access.pendingInvites ?? 0) === 1 ? "" : "s"}. Pending invites hold a seat.
            </p>
          </div>

          <div className="divide-y divide-border-default border-y border-border-default text-body-sm">
            <div className="flex justify-between py-2">
              <span className="text-text-secondary">Open jobs</span>
              <span className="tabular-nums text-text-primary">
                {billing.access.openJobCount}
                {billing.access.maxOpenJobs != null
                  ? ` / ${billing.access.maxOpenJobs}`
                  : billing.access.maxOpenJobsPerWorkspace != null
                    ? ` · up to ${billing.access.maxOpenJobsPerWorkspace} per workspace`
                    : " · unlimited"}
              </span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-text-secondary">Workspaces</span>
              <span className="tabular-nums text-text-primary">
                {billing.access.workspaceCount}
                {billing.access.maxWorkspaces != null ? ` / ${billing.access.maxWorkspaces}` : " · unlimited"}
              </span>
            </div>
          </div>

          {perSeatPlan && canManage && !cancelAtPeriodEnd ? (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-text-primary">Change seats</h2>
              <div className="flex flex-wrap items-center gap-2">
                <SeatStepper
                  value={seatTarget}
                  min={Math.max(minSeatsFor(tier as PaidHiringPlan), seatsInUse || 1)}
                  onChange={setSeatTarget}
                />
                <Button
                  size="sm"
                  disabled={changingSeats || seatTarget === paidSeats}
                  onClick={() => void changeSeats(seatTarget)}
                >
                  {changingSeats
                    ? "Updating…"
                    : seatTarget > paidSeats
                      ? `Add ${seatTarget - paidSeats} seat${seatTarget - paidSeats === 1 ? "" : "s"}`
                      : seatTarget < paidSeats
                        ? `Remove ${paidSeats - seatTarget} seat${paidSeats - seatTarget === 1 ? "" : "s"}`
                        : "No change"}
                </Button>
              </div>
              <p className="text-xs text-text-muted">
                {formatSeatPriceLabel(tier as PaidHiringPlan, (billing.interval ?? "monthly") as BillingInterval)}.
                Added seats apply now; removed seats stop renewing at the end of the period.
                You can&apos;t go below the seats in use.
              </p>
            </div>
          ) : null}

          {isPaid && canManage && !cancelAtPeriodEnd ? (
            <Button
              variant="outline"
              className="self-start"
              disabled={cancelling}
              onClick={() => setShowCancelDialog(true)}
            >
              Cancel subscription
            </Button>
          ) : null}

          {!canManage ? (
            <p className="text-body-sm text-text-muted">
              Only owners and admins can manage organization billing.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {!isPaid && canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Upgrade</h2>
            </CardTitle>
            <CardDescription>
              Pick a plan, billing period and seats. You can add seats later.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <RadioGroup
              value={selectedPlan}
              onValueChange={(next) => {
                const plan = next as PaidHiringPlan;
                setSelectedPlan(plan);
                setSeatCount((n) => Math.max(n, minSeatsFor(plan)));
              }}
              className="sm:grid-cols-2"
              aria-label="Plan"
            >
              {(["pro", "business"] as const).map((plan) => (
                <FieldLabel key={plan} htmlFor={`plan-${plan}`}>
                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldTitle>{HIRING_PLAN_NAMES[plan]}</FieldTitle>
                      <FieldDescription>
                        {formatSeatMonthlyHeadline(plan, billingInterval)} per seat, per month
                      </FieldDescription>
                      <HiringPlanFeatures plan={plan} compact className="mt-2 font-normal" />
                    </FieldContent>
                    <RadioGroupItem value={plan} id={`plan-${plan}`} />
                  </Field>
                </FieldLabel>
              ))}
            </RadioGroup>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={billingInterval}
              onValueChange={(next) => {
                if (next) setBillingInterval(next as BillingInterval);
              }}
              aria-label="Billing period"
            >
              {BILLING_INTERVALS.map((interval) => {
                const savings = getProSavingsPercent(interval);
                return (
                  <ToggleGroupItem key={interval} value={interval} className="px-3">
                    {BILLING_INTERVAL_LABELS[interval]}
                    {savings ? <span className="text-success">−{savings}%</span> : null}
                  </ToggleGroupItem>
                );
              })}
            </ToggleGroup>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="text-body-sm text-text-secondary">Seats</span>
                <SeatStepper value={checkoutSeats} min={minSeats} onChange={setSeatCount} />
              </div>
              <p className="text-body-sm text-text-secondary">
                <span className="tabular-nums text-text-primary">
                  {formatPeriodTotal(selectedPlan, billingInterval, checkoutSeats)}
                </span>{" "}
                / {billingInterval === "monthly" ? "month" : billingInterval === "quarterly" ? "quarter" : "year"}
              </p>
            </div>
            {seatsInUse > minSeatsFor(selectedPlan) ? (
              <p className="text-xs text-text-muted">
                Your team already uses {seatsInUse} seats, so that&apos;s the minimum.
              </p>
            ) : null}
            {!paymentsReady || !intervalCheckoutReady ? (
              <p className="text-body-sm text-text-muted">
                {getIntervalCheckoutUnavailableMessage(billingInterval)}
              </p>
            ) : null}
            <Button
              className="w-full"
              disabled={subscribing || isPending || !paymentsReady || !intervalCheckoutReady}
              onClick={() => {
                void subscribe().catch((err) => {
                  toast.error(err instanceof Error ? err.message : "Checkout failed");
                });
              }}
            >
              {subscribing
                ? "Opening checkout…"
                : isPending
                  ? "Payment pending…"
                  : `Subscribe to ${HIRING_PLAN_NAMES[selectedPlan]} · ${checkoutSeats} seat${checkoutSeats === 1 ? "" : "s"}`}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>
                {ENTERPRISE_PLAN.name}, {ENTERPRISE_PLAN.priceLabel}
              </h2>
            </CardTitle>
            <CardDescription>
              {ENTERPRISE_PLAN.note}. Everything in Business, plus{" "}
              {ENTERPRISE_PLAN.features.map((f) => midSentence(f.label)).join(", ")}.
            </CardDescription>
            <CardAction>
              <ContactSalesDialog size="sm" />
            </CardAction>
          </CardHeader>
        </Card>
      ) : null}

      <CancelSubscriptionDialog
        open={showCancelDialog}
        onOpenChange={setShowCancelDialog}
        onConfirm={() => void cancelSubscription()}
        cancelling={cancelling}
      />
    </div>
  );
}

function SeatStepper({
  value,
  min,
  onChange,
}: {
  value: number;
  min: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="inline-flex items-center rounded-[var(--radius-md)] border border-border-default">
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-8 w-8"
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        aria-label="Remove a seat"
      >
        <Minus className="h-3.5 w-3.5" />
      </Button>
      <span className="w-10 text-center text-sm tabular-nums text-text-primary" aria-live="polite">
        {value}
      </span>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-8 w-8"
        disabled={value >= MAX_SEATS}
        onClick={() => onChange(Math.min(MAX_SEATS, value + 1))}
        aria-label="Add a seat"
      >
        <Plus className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

function formatPeriodTotal(plan: PaidHiringPlan, interval: BillingInterval, seats: number) {
  const total = periodTotal(plan, interval, seats, BILLING_CURRENCY);
  return BILLING_CURRENCY === "usd" ? formatUsd(total) : formatInr(total);
}
