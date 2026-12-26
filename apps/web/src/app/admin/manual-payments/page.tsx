"use client";

import React, { useEffect, useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ExternalLink, RefreshCw } from "lucide-react";
import { apiRequest } from "@/lib/api";
import {
  adminKeys,
  fetchAdminManualPayments,
  type AdminManualPayment,
} from "@/lib/admin-queries";
import { useAdminContext } from "@/components/admin/AdminContext";
import { TierBadge } from "@/components/common/TierPresentation";
import { UserNameWithRole } from "@/components/ui/UserNameWithRole";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { AdminCardsSkeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function AdminManualPaymentsPage() {
  const queryClient = useQueryClient();
  const { showStatus } = useAdminContext();
  const [filter, setFilter] = useState<"pending" | "approved" | "rejected" | "all">("pending");
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const {
    data: payments = [],
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: adminKeys.manualPayments(filter),
    queryFn: () => fetchAdminManualPayments(filter),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    refetchInterval: 20_000,
    refetchIntervalInBackground: false,
  });

  // Event-driven updates via WebSocket (no aggressive 3s polling)
  useEffect(() => {
    const onQueueUpdate = () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "manual-payments"] });
    };
    const onNewNotif = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail || detail.type === "manual_payment_submitted") {
        void queryClient.invalidateQueries({ queryKey: ["admin", "manual-payments"] });
      }
    };
    window.addEventListener("x_manual_payment_queue_updated", onQueueUpdate);
    window.addEventListener("x_new_notification", onNewNotif);
    return () => {
      window.removeEventListener("x_manual_payment_queue_updated", onQueueUpdate);
      window.removeEventListener("x_new_notification", onNewNotif);
    };
  }, [queryClient]);

  const reviewMutation = useMutation({
    mutationFn: (payload: { id: string; status: "approved" | "rejected" }) =>
      apiRequest(`/admin/manual-payments/${payload.id}/review`, {
        method: "POST",
        body: JSON.stringify({
          status: payload.status,
          review_note:
            payload.status === "approved"
              ? "Payment verified and membership activated by owner."
              : "Payment proof could not be verified.",
        }),
      }),
    onMutate: (vars) => {
      setReviewingId(vars.id);
    },
    onSuccess: (_, vars) => {
      showStatus(
        "success",
        vars.status === "approved"
          ? "Purchase approved & role activated!"
          : "Payment proof rejected."
      );
      void queryClient.invalidateQueries({ queryKey: ["admin", "manual-payments"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      void queryClient.invalidateQueries({ queryKey: adminKeys.overview() });
    },
    onError: (err: any) => {
      showStatus("error", err?.message || "Failed to review manual payment");
    },
    onSettled: () => {
      setReviewingId(null);
    },
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Role Purchase Queue</h1>
          <p className="text-xs text-muted mt-0.5">
            Verify uploaded transfer screenshots and activate role memberships.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
            <TabsList>
              <TabsTrigger value="pending">Pending</TabsTrigger>
              <TabsTrigger value="approved">Approved</TabsTrigger>
              <TabsTrigger value="rejected">Rejected</TabsTrigger>
              <TabsTrigger value="all">All</TabsTrigger>
            </TabsList>
          </Tabs>

          <Button
            type="button"
            variant="outline"
            size="icon"
            title="Refresh queue"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      {isLoading ? (
        <AdminCardsSkeleton count={2} />
      ) : payments.length === 0 ? (
        <Card>
          <CardContent className="py-14 text-center text-sm text-muted">
            No manual payment proofs found for &ldquo;{filter}&rdquo;.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {payments.map((mp: AdminManualPayment) => {
            const initial = (mp.user?.display_name || mp.user?.username || "U")
              .trim()
              .charAt(0)
              .toUpperCase();
            return (
              <Card key={mp.id} className="flex flex-col justify-between">
                <CardContent className="p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-9 w-9 rounded-full border border-border bg-subtle flex items-center justify-center text-xs font-semibold text-foreground overflow-hidden shrink-0">
                        {mp.user?.avatar_url ? (
                          <img
                            src={mp.user.avatar_url}
                            alt={mp.user.username || "User"}
                            className="h-full w-full object-cover"
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                            }}
                          />
                        ) : (
                          initial
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-foreground truncate">
                          {mp.user?.display_name || mp.user?.username || "user"}{" "}
                          <span className="text-xs font-normal text-muted">
                            @{mp.user?.username || "user"}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted mt-0.5">
                          Submitted {new Date(mp.created_at).toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <StatusBadge status={mp.status} />
                  </div>

                  {/* Upgrade summary box */}
                  <div className="rounded-lg border border-[#F7931A]/30 bg-[#F7931A]/[0.06] p-3 flex items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#F7931A]">
                        Target Upgrade
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <TierBadge tier={mp.plan_id} />
                        <span className="text-sm font-bold text-foreground uppercase">
                          {mp.plan_name || String(mp.plan_id).toUpperCase()}
                        </span>
                        <UserNameWithRole
                          displayName={mp.user?.display_name || mp.user?.username || "user"}
                          role={mp.plan_id}
                          className="text-xs font-semibold"
                        />
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-bold text-emerald-400">
                        {(Math.max(0, Math.round(mp.amount_cents || 0)) / 100_000_000).toFixed(8)}{" "}
                        BTC
                      </div>
                      <div className="text-[11px] text-muted uppercase">
                        {mp.coin} · {mp.billing_cycle}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-background/60 p-3 text-xs space-y-1">
                    <div>
                      <span className="text-muted uppercase text-[10px] font-semibold">
                        Contact ({mp.contact_type}):{" "}
                      </span>
                      {mp.contact_type === "email" ? (
                        <a
                          href={`mailto:${mp.contact_value}`}
                          className="text-[#F7931A] hover:underline font-medium"
                        >
                          {mp.contact_value}
                        </a>
                      ) : (
                        <a
                          href={`https://wa.me/${String(mp.contact_value).replace(/\D/g, "")}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-emerald-400 hover:underline font-medium"
                        >
                          {mp.contact_value}
                        </a>
                      )}
                    </div>
                    {mp.tx_hash && (
                      <div className="font-mono text-[11px] text-muted break-all">
                        TX: {mp.tx_hash}
                      </div>
                    )}
                  </div>

                  {mp.proof_image_url && (
                    <a
                      href={mp.proof_image_url}
                      target="_blank"
                      rel="noreferrer"
                      className="group relative block rounded-lg overflow-hidden border border-border bg-background"
                    >
                      <img
                        src={mp.proof_image_url}
                        alt="Manual payment proof"
                        className="w-full max-h-56 object-contain mx-auto"
                      />
                      <span className="absolute top-2 right-2 rounded-md bg-black/70 px-2 py-1 text-[10px] font-medium text-white inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        Open <ExternalLink className="h-3 w-3" />
                      </span>
                    </a>
                  )}
                </CardContent>

                {mp.status === "pending" && (
                  <CardFooter className="border-t border-border/80 pt-3 pb-3 justify-end gap-2">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      className="flex-1"
                      disabled={reviewingId === mp.id}
                      onClick={() => reviewMutation.mutate({ id: mp.id, status: "approved" })}
                    >
                      {reviewingId === mp.id ? "Processing..." : "Approve & Activate"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-red-400 hover:text-red-300"
                      disabled={reviewingId === mp.id}
                      onClick={() => reviewMutation.mutate({ id: mp.id, status: "rejected" })}
                    >
                      Reject
                    </Button>
                  </CardFooter>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
