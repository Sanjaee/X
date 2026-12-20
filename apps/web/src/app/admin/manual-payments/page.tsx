"use client";

import React, { useCallback, useEffect, useState } from "react";
import { TierBadge } from "@/components/common/TierPresentation";
import { UserNameWithRole } from "@/components/ui/UserNameWithRole";
import { useAdminContext } from "@/components/admin/AdminContext";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

export default function AdminManualPaymentsPage() {
  const { refreshTrigger, refreshPendingCount, showStatus } = useAdminContext();
  const [manualPayments, setManualPayments] = useState<any[]>([]);
  const [manualFilter, setManualFilter] = useState<"pending" | "approved" | "rejected" | "all">("pending");
  const [loading, setLoading] = useState(true);
  const [reviewingManualId, setReviewingManualId] = useState<string | null>(null);

  const fetchManualPayments = useCallback(
    async (status: string = manualFilter) => {
      try {
        const res = await apiRequest<{ manual_payments: any[] }>(
          `/admin/manual-payments?status=${encodeURIComponent(status)}&limit=50`
        );
        setManualPayments(res.manual_payments || []);
      } catch (err: any) {
        console.error("Failed to load manual payments", err);
      } finally {
        setLoading(false);
      }
    },
    [manualFilter]
  );

  useEffect(() => {
    fetchManualPayments(manualFilter);
  }, [manualFilter, refreshTrigger, fetchManualPayments]);

  useEffect(() => {
    const onQueueUpdate = () => {
      fetchManualPayments(manualFilter);
    };
    const onNewNotif = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail || detail.type === "manual_payment_submitted") {
        fetchManualPayments(manualFilter);
      }
    };

    window.addEventListener("x_manual_payment_queue_updated", onQueueUpdate);
    window.addEventListener("x_new_notification", onNewNotif);
    const timer = setInterval(() => {
      fetchManualPayments(manualFilter);
    }, 3000);

    return () => {
      window.removeEventListener("x_manual_payment_queue_updated", onQueueUpdate);
      window.removeEventListener("x_new_notification", onNewNotif);
      clearInterval(timer);
    };
  }, [manualFilter, fetchManualPayments]);

  const handleReviewManualPayment = async (id: string, status: "approved" | "rejected") => {
    setReviewingManualId(id);
    try {
      await apiRequest(`/admin/manual-payments/${id}/review`, {
        method: "POST",
        body: JSON.stringify({
          status,
          review_note:
            status === "approved"
              ? "Payment verified and membership activated by owner."
              : "Payment proof could not be verified.",
        }),
      });
      await Promise.all([fetchManualPayments(manualFilter), refreshPendingCount()]);
      showStatus(
        "success",
        status === "approved" ? "Purchase approved & role activated!" : "Payment proof rejected."
      );
    } catch (err: any) {
      showStatus("error", err?.message || "Failed to review manual payment");
    } finally {
      setReviewingManualId(null);
    }
  };

  return (
    <div className="space-y-5 animate-in fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black">Manual Crypto Payment Proofs</h2>
          <p className="text-xs text-muted">
            Review uploaded transfer screenshots, contact buyers via Email/WhatsApp, and activate role memberships.
          </p>
        </div>
        <div className="flex items-center gap-1.5 bg-subtle/60 border border-border rounded-xl p-1">
          {(["pending", "approved", "rejected", "all"] as const).map((st) => (
            <button
              key={st}
              onClick={() => {
                setManualFilter(st);
                setLoading(true);
              }}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition-all",
                manualFilter === st ? "bg-brand text-white" : "text-muted hover:text-foreground"
              )}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12 text-brand">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : manualPayments.length === 0 ? (
        <div className="border border-border rounded-2xl p-10 text-center text-sm text-muted">
          No manual payment proofs found for filter &ldquo;{manualFilter}&rdquo;.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {manualPayments.map((mp) => (
            <div
              key={mp.id}
              className="border border-border rounded-2xl p-4 bg-subtle/20 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={
                        mp.user?.avatar_url ||
                        "https://abs.twimg.com/sticky/default_profile_images/default_profile_400x400.png"
                      }
                      alt={mp.user?.username || "User"}
                      className="w-9 h-9 rounded-full object-cover border border-border shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-foreground flex items-center gap-1.5 flex-wrap">
                        <span>{mp.user?.display_name || mp.user?.username || "user"}</span>
                        <span className="text-xs text-muted font-normal">
                          @{mp.user?.username || "user"}
                        </span>
                        {mp.user?.role && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-subtle border border-border text-muted uppercase font-bold">
                            Current: {mp.user.role}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-muted mt-0.5">
                        Submitted {new Date(mp.created_at).toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <span
                    className={cn(
                      "text-[10px] font-extrabold uppercase px-2.5 py-1 rounded-full shrink-0",
                      mp.status === "approved"
                        ? "bg-emerald-500/15 text-emerald-400"
                        : mp.status === "rejected"
                        ? "bg-red-500/15 text-red-400"
                        : "bg-amber-500/15 text-amber-400"
                    )}
                  >
                    {mp.status}
                  </span>
                </div>

                {/* Highlighted Target Role Purchase Box */}
                <div className="rounded-xl border border-brand/30 bg-brand/[0.06] p-3 flex items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-brand">
                      Purchasing Role Upgrade
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <TierBadge tier={mp.plan_id} />
                      <span className="text-base font-black text-foreground uppercase tracking-tight">
                        {mp.plan_name || String(mp.plan_id).toUpperCase()}
                      </span>
                      <span className="text-xs text-muted">→</span>
                      <UserNameWithRole
                        displayName={mp.user?.display_name || mp.user?.username || "user"}
                        role={mp.plan_id}
                        className="text-xs font-bold"
                      />
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-extrabold text-cyan-400">
                      {(Math.max(0, Math.round(mp.amount_cents || 0)) / 100_000_000).toFixed(8)} BTC
                    </div>
                    <div className="text-[11px] font-semibold text-muted uppercase">
                      {mp.coin} · {mp.billing_cycle}
                    </div>
                  </div>
                </div>

                <div className="bg-background/60 border border-border rounded-xl p-2.5 text-xs space-y-1">
                  <div>
                    <span className="text-muted font-semibold uppercase text-[10px]">
                      Contact ({mp.contact_type}):
                    </span>{" "}
                    {mp.contact_type === "email" ? (
                      <a
                        href={`mailto:${mp.contact_value}`}
                        className="text-brand font-semibold hover:underline"
                      >
                        {mp.contact_value}
                      </a>
                    ) : (
                      <a
                        href={`https://wa.me/${String(mp.contact_value).replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-emerald-400 font-semibold hover:underline"
                      >
                        {mp.contact_value}
                      </a>
                    )}
                  </div>
                  {mp.tx_hash && (
                    <div className="break-all font-mono text-[11px] text-muted">
                      TX: {mp.tx_hash}
                    </div>
                  )}
                </div>

                {mp.proof_image_url && (
                  <a
                    href={mp.proof_image_url}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-xl overflow-hidden border border-border bg-black/40"
                  >
                    <img
                      src={mp.proof_image_url}
                      alt="Manual payment proof"
                      className="w-full max-h-56 object-contain mx-auto"
                    />
                  </a>
                )}
              </div>

              {mp.status === "pending" && (
                <div className="flex items-center gap-2 pt-2 border-t border-border">
                  <button
                    onClick={() => handleReviewManualPayment(mp.id, "approved")}
                    disabled={reviewingManualId === mp.id}
                    className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    {reviewingManualId === mp.id ? "Processing..." : "Approve & Activate"}
                  </button>
                  <button
                    onClick={() => handleReviewManualPayment(mp.id, "rejected")}
                    disabled={reviewingManualId === mp.id}
                    className="py-2 px-3 rounded-xl border border-red-500/40 text-red-400 hover:bg-red-500/10 text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
