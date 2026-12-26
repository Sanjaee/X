"use client";

import React, { useEffect, useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { apiRequest } from "@/lib/api";
import {
  adminKeys,
  fetchAdminManualPayments,
  type AdminManualPayment,
} from "@/lib/admin-queries";
import { useAdminContext } from "@/components/admin/AdminContext";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import { TierBadge } from "@/components/common/TierPresentation";
import { UserNameWithRole } from "@/components/ui/UserNameWithRole";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const EMPTY_MANUAL_PAYMENTS: AdminManualPayment[] = [];

export default function AdminManualPaymentsPage() {
  const queryClient = useQueryClient();
  const { showStatus } = useAdminContext();
  const [filter, setFilter] = useState<"pending" | "approved" | "rejected" | "all">("pending");
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const { data: payments = EMPTY_MANUAL_PAYMENTS, isLoading } = useQuery({
    queryKey: adminKeys.manualPayments(filter),
    queryFn: () => fetchAdminManualPayments(filter),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    refetchInterval: 20_000,
    refetchIntervalInBackground: false,
    retry: false,
  });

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
    onMutate: (vars) => setReviewingId(vars.id),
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
    onSettled: () => setReviewingId(null),
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Verify uploaded transfer screenshots and activate role memberships.
        </p>

        <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
          <TabsList>
            <TabsTrigger value="pending">Pending</TabsTrigger>
            <TabsTrigger value="approved">Approved</TabsTrigger>
            <TabsTrigger value="rejected">Rejected</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-64 w-full rounded-xl" />
          ))}
        </div>
      ) : payments.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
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
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar className="h-9 w-9">
                        <AvatarImage
                          src={mp.user?.avatar_url || undefined}
                          alt={mp.user?.username || "User"}
                        />
                        <AvatarFallback className="text-xs">{initial}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">
                          {mp.user?.display_name || mp.user?.username || "user"}{" "}
                          <span className="text-xs text-muted-foreground font-normal">
                            @{mp.user?.username || "user"}
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {new Date(mp.created_at).toLocaleString()}
                        </div>
                      </div>
                    </div>
                    <AdminStatusBadge status={mp.status} />
                  </div>

                  <div className="rounded-md border bg-muted/40 p-3 flex items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                        Target Upgrade
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <TierBadge tier={mp.plan_id} />
                        <span className="text-sm font-semibold uppercase">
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
                      <div className="text-xs font-mono font-semibold">
                        {(Math.max(0, Math.round(mp.amount_cents || 0)) / 100_000_000).toFixed(8)}{" "}
                        BTC
                      </div>
                      <div className="text-[11px] text-muted-foreground uppercase">
                        {mp.coin} · {mp.billing_cycle}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-md border bg-background p-3 text-xs space-y-1">
                    <div>
                      <span className="text-muted-foreground uppercase text-[10px]">
                        Contact ({mp.contact_type}):{" "}
                      </span>
                      {mp.contact_type === "email" ? (
                        <a href={`mailto:${mp.contact_value}`} className="underline">
                          {mp.contact_value}
                        </a>
                      ) : (
                        <a
                          href={`https://wa.me/${String(mp.contact_value).replace(/\D/g, "")}`}
                          target="_blank"
                          rel="noreferrer"
                          className="underline"
                        >
                          {mp.contact_value}
                        </a>
                      )}
                    </div>
                    {mp.tx_hash && (
                      <div className="font-mono text-[11px] text-muted-foreground break-all">
                        TX: {mp.tx_hash}
                      </div>
                    )}
                  </div>

                  {mp.proof_image_url && (
                    <a
                      href={mp.proof_image_url}
                      target="_blank"
                      rel="noreferrer"
                      className="group relative block rounded-md overflow-hidden border bg-background"
                    >
                      <img
                        src={mp.proof_image_url}
                        alt="Manual payment proof"
                        className="w-full max-h-56 object-contain mx-auto"
                      />
                      <span className="absolute top-2 right-2 rounded-md bg-black/75 px-2 py-1 text-[10px] font-medium text-white inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        Open <ExternalLink className="h-3 w-3" />
                      </span>
                    </a>
                  )}
                </CardContent>

                {mp.status === "pending" && (
                  <CardFooter className="gap-2 pt-0">
                    <Button
                      size="sm"
                      className="flex-1"
                      disabled={reviewingId === mp.id}
                      onClick={() => reviewMutation.mutate({ id: mp.id, status: "approved" })}
                    >
                      {reviewingId === mp.id ? "Processing..." : "Approve & Activate"}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-red-500"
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
