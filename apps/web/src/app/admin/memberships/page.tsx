"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Sliders } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { adminKeys, fetchAdminMemberships } from "@/lib/admin-queries";
import { useAdminContext } from "@/components/admin/AdminContext";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import { TierBadge } from "@/components/common/TierPresentation";
import { UserNameWithRole } from "@/components/ui/UserNameWithRole";
import type { MembershipPlan } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

const formatPlanPrice = (amountCents: number, currency?: string): string => {
  const safeVal = Math.max(0, Number.isFinite(amountCents) ? amountCents : 0);
  if ((currency || "USD").toUpperCase() === "BTC") {
    return `${(Math.round(safeVal) / 100_000_000).toFixed(8)} BTC`;
  }
  return `$${(safeVal / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} USD`;
};

const EMPTY_PLANS: MembershipPlan[] = [];

export default function AdminMembershipsPage() {
  const queryClient = useQueryClient();
  const { currentUser, showStatus } = useAdminContext();

  const [selectedPlan, setSelectedPlan] = useState<MembershipPlan | null>(null);
  const [entitlementsForm, setEntitlementsForm] = useState<Record<string, number>>({});
  const [planPriceForm, setPlanPriceForm] = useState({
    name: "",
    description: "",
    price_usd: "1.00",
  });

  const { data: plans = EMPTY_PLANS, isLoading } = useQuery({
    queryKey: adminKeys.memberships(),
    queryFn: fetchAdminMemberships,
    staleTime: 60_000,
  });

  const saveMutation = useMutation({
    mutationFn: async (plan: MembershipPlan) => {
      const priceCents =
        plan.key === "free"
          ? 0
          : Math.max(0, Math.round(parseFloat(planPriceForm.price_usd || "0") * 100));

      await apiRequest(`/admin/memberships/${plan.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: planPriceForm.name || plan.name,
          description: planPriceForm.description || plan.description,
          price_amount_cents: priceCents,
          currency: "USD",
          billing_interval: plan.billing_interval || "monthly",
          is_active: true,
        }),
      });

      const unitMap: Record<string, string> = {
        posts_per_day: "count",
        max_post_length: "characters",
        max_images_per_post: "count",
        max_videos_per_post: "count",
        max_video_minutes: "minutes",
        max_file_size_mb: "megabytes",
        can_manage_colors: "boolean",
        can_view_analytics: "boolean",
      };
      plan.entitlements?.forEach((e) => {
        unitMap[e.entitlement_key] = e.unit;
      });

      const entitlements = Object.entries(entitlementsForm).map(([key, value]) => ({
        entitlement_key: key,
        limit_value: Number(value),
        unit: unitMap[key] || "count",
      }));

      await apiRequest(`/admin/plans/${plan.id}/entitlements`, {
        method: "PUT",
        body: JSON.stringify({ entitlements }),
      });
    },
    onSuccess: (_, plan) => {
      showStatus("success", `Updated price & quotas for ${planPriceForm.name || plan.name}`);
      setSelectedPlan(null);
      void queryClient.invalidateQueries({ queryKey: adminKeys.memberships() });
    },
    onError: (err: any) => {
      showStatus("error", err?.message || "Failed to update membership plan");
    },
  });

  const openEditor = (plan: MembershipPlan) => {
    setSelectedPlan(plan);
    setPlanPriceForm({
      name: plan.name,
      description: plan.description,
      price_usd:
        (plan.currency || "USD").toUpperCase() === "USD"
          ? ((plan.price_amount_cents || 0) / 100).toFixed(2)
          : "1.00",
    });
    const formVals: Record<string, number> = {};
    plan.entitlements?.forEach((e) => {
      formVals[e.entitlement_key] = e.limit_value;
    });
    setEntitlementsForm(formVals);
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Configure USD tier pricing, daily post allowances, and media limits.
      </p>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-72 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans.map((plan) => (
            <Card
              key={plan.id}
              className="bg-gradient-to-t from-primary/5 to-card shadow-xs flex flex-col justify-between"
            >
              <CardHeader>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <Badge variant="outline" className="font-mono uppercase text-[10px] font-normal">
                    {plan.key}
                  </Badge>
                  <TierBadge tier={plan.key} />
                </div>
                <CardTitle>{plan.name}</CardTitle>
                <CardDescription>{plan.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-md border bg-background px-3 py-2 flex items-center gap-2 text-xs text-muted-foreground">
                  <span>Preview:</span>
                  <UserNameWithRole
                    displayName={currentUser?.display_name || currentUser?.username || plan.name}
                    role={plan.key === "free" ? "member" : plan.key}
                    className="text-sm"
                  />
                </div>

                <div className="rounded-md border bg-muted/40 p-3 flex items-center justify-between">
                  <div className="flex items-baseline gap-1 whitespace-nowrap">
                    <span className="text-lg font-semibold tracking-tight tabular-nums">
                      {formatPlanPrice(plan.price_amount_cents, plan.currency)}
                    </span>
                    <span className="text-xs text-muted-foreground">/ {plan.billing_interval}</span>
                  </div>
                  {plan.key !== "free" && <AdminStatusBadge status="active" />}
                </div>

                <div className="space-y-2 text-xs">
                  {plan.entitlements?.map((ent) => (
                    <div key={ent.id} className="flex items-center justify-between">
                      <span className="text-muted-foreground">{ent.entitlement_key}</span>
                      <span className="font-mono font-medium tabular-nums">
                        {ent.limit_value} {ent.unit}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
              <CardFooter className="pt-0">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => openEditor(plan)}
                >
                  <Sliders className="h-3.5 w-3.5" />
                  Configure Price & Quotas
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={Boolean(selectedPlan)} onOpenChange={(o) => !o && setSelectedPlan(null)}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Configure · {selectedPlan?.name}</DialogTitle>
            <DialogDescription>
              Adjust display metadata, USD pricing, and quota entitlements.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="plan-name">Display Name</Label>
                <Input
                  id="plan-name"
                  value={planPriceForm.name}
                  onChange={(e) => setPlanPriceForm({ ...planPriceForm, name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="plan-usd">Monthly Price (USD)</Label>
                <Input
                  id="plan-usd"
                  type="number"
                  step="0.01"
                  min="0"
                  className="font-mono"
                  disabled={selectedPlan?.key === "free"}
                  value={planPriceForm.price_usd}
                  onChange={(e) =>
                    setPlanPriceForm({ ...planPriceForm, price_usd: e.target.value })
                  }
                />
                <p className="text-[11px] text-muted-foreground">
                  {formatPlanPrice(
                    Math.round(parseFloat(planPriceForm.price_usd || "0") * 100),
                    "USD"
                  )}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="plan-desc">Description</Label>
              <Input
                id="plan-desc"
                value={planPriceForm.description}
                onChange={(e) =>
                  setPlanPriceForm({ ...planPriceForm, description: e.target.value })
                }
              />
            </div>

            <Separator />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="q-posts">Daily Posts Limit</Label>
                <Input
                  id="q-posts"
                  type="number"
                  className="font-mono"
                  value={entitlementsForm["posts_per_day"] ?? 2}
                  onChange={(e) =>
                    setEntitlementsForm({
                      ...entitlementsForm,
                      posts_per_day: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="q-len">Max Post Length (max 1,000)</Label>
                <Input
                  id="q-len"
                  type="number"
                  className="font-mono"
                  max={1000}
                  value={entitlementsForm["max_post_length"] ?? 280}
                  onChange={(e) =>
                    setEntitlementsForm({
                      ...entitlementsForm,
                      max_post_length: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="q-img">Max Images per Post</Label>
                <Input
                  id="q-img"
                  type="number"
                  className="font-mono"
                  value={entitlementsForm["max_images_per_post"] ?? 2}
                  onChange={(e) =>
                    setEntitlementsForm({
                      ...entitlementsForm,
                      max_images_per_post: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="q-vid">Max Videos per Post</Label>
                <Input
                  id="q-vid"
                  type="number"
                  className="font-mono"
                  value={entitlementsForm["max_videos_per_post"] ?? 0}
                  onChange={(e) =>
                    setEntitlementsForm({
                      ...entitlementsForm,
                      max_videos_per_post: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="q-vmin">Max Video Length (min)</Label>
                <Input
                  id="q-vmin"
                  type="number"
                  className="font-mono"
                  value={entitlementsForm["max_video_minutes"] ?? 0}
                  onChange={(e) =>
                    setEntitlementsForm({
                      ...entitlementsForm,
                      max_video_minutes: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="q-mb">Max File Size (MB)</Label>
                <Input
                  id="q-mb"
                  type="number"
                  className="font-mono"
                  value={entitlementsForm["max_file_size_mb"] ?? 5}
                  onChange={(e) =>
                    setEntitlementsForm({
                      ...entitlementsForm,
                      max_file_size_mb: Number(e.target.value),
                    })
                  }
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setSelectedPlan(null)}
              disabled={saveMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              disabled={saveMutation.isPending}
              onClick={() => selectedPlan && saveMutation.mutate(selectedPlan)}
            >
              {saveMutation.isPending ? "Saving..." : "Save Price & Quotas"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
