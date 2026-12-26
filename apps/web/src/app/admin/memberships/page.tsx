"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Sliders } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { adminKeys, fetchAdminMemberships } from "@/lib/admin-queries";
import { useAdminContext } from "@/components/admin/AdminContext";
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
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { AdminCardsSkeleton } from "@/components/ui/skeleton";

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

  const { data: plans = [], isLoading } = useQuery({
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
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Memberships & Quotas
        </h1>
        <p className="text-xs text-muted mt-0.5">
          Configure USD tier pricing, daily post allowances, and media limits.
        </p>
      </div>

      {isLoading ? (
        <AdminCardsSkeleton count={3} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans.map((plan) => (
            <Card key={plan.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
                    {plan.key} Tier
                  </span>
                  <TierBadge tier={plan.key} />
                </div>
                <CardTitle className="text-lg">{plan.name}</CardTitle>
                <CardDescription>{plan.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-lg bg-background/60 border border-border/80 px-3 py-2 flex items-center gap-2 text-xs text-muted">
                  <span>Preview:</span>
                  <UserNameWithRole
                    displayName={currentUser?.display_name || currentUser?.username || plan.name}
                    role={plan.key === "free" ? "member" : plan.key}
                    className="text-sm"
                  />
                </div>

                <div className="rounded-lg bg-subtle border border-border/80 p-3 flex items-center justify-between">
                  <div className="flex items-baseline gap-1 whitespace-nowrap">
                    <span className="text-lg font-bold tracking-tight tabular-nums text-emerald-400">
                      {formatPlanPrice(plan.price_amount_cents, plan.currency)}
                    </span>
                    <span className="text-xs text-muted">/ {plan.billing_interval}</span>
                  </div>
                  {plan.key !== "free" && <Badge variant="accent">Active</Badge>}
                </div>

                <div className="space-y-2 text-xs">
                  {plan.entitlements?.map((ent) => (
                    <div key={ent.id} className="flex items-center justify-between text-muted">
                      <span>{ent.entitlement_key}</span>
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {ent.limit_value} {ent.unit}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
              <CardFooter className="border-t border-border/80 pt-3 pb-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => openEditor(plan)}
                >
                  <Sliders className="h-3.5 w-3.5 text-[#F7931A]" />
                  <span>Configure Price & Quotas</span>
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={Boolean(selectedPlan)}
        onClose={() => !saveMutation.isPending && setSelectedPlan(null)}
        maxWidthClass="max-w-lg"
        closeDisabled={saveMutation.isPending}
      >
        <DialogHeader
          title={`Configure · ${selectedPlan?.name || ""}`}
          description="Adjust display metadata, USD pricing, and quota entitlements."
          icon={<Sliders className="h-4 w-4 text-[#F7931A]" />}
          onClose={() => setSelectedPlan(null)}
        />
        <DialogContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="plan-name">Display Name</Label>
              <Input
                id="plan-name"
                value={planPriceForm.name}
                onChange={(e) => setPlanPriceForm({ ...planPriceForm, name: e.target.value })}
              />
            </div>
            <div>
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
              <span className="text-[11px] text-muted mt-1 block">
                {formatPlanPrice(
                  Math.round(parseFloat(planPriceForm.price_usd || "0") * 100),
                  "USD"
                )}{" "}
                (auto-converted at checkout)
              </span>
            </div>
          </div>

          <div>
            <Label htmlFor="plan-desc">Description</Label>
            <Input
              id="plan-desc"
              value={planPriceForm.description}
              onChange={(e) =>
                setPlanPriceForm({ ...planPriceForm, description: e.target.value })
              }
            />
          </div>

          <div className="pt-3 border-t border-border">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-3">
              Quota Entitlements
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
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
              <div>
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
                <span className="text-[11px] text-muted mt-1 block">
                  API enforces a hard cap of 1,000 characters.
                </span>
              </div>
              <div>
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
              <div>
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
              <div>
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
              <div>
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
        </DialogContent>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSelectedPlan(null)}
            disabled={saveMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={saveMutation.isPending}
            onClick={() => selectedPlan && saveMutation.mutate(selectedPlan)}
          >
            {saveMutation.isPending ? "Saving..." : "Save Price & Quotas"}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
