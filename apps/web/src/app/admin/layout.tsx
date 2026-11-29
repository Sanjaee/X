"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, Lock, X } from "lucide-react";
import { User } from "@/types";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { AdminSiteHeader } from "@/components/admin/AdminSiteHeader";
import { AdminContextProvider } from "@/components/admin/AdminContext";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authStatus, setAuthStatus] = useState<"checking" | "authorized" | "denied">("checking");
  const [denialReason, setDenialReason] = useState("");
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [pendingManualCount, setPendingManualCount] = useState(0);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const showStatus = useCallback((type: "success" | "error", text: string) => {
    setStatusMsg({ type, text });
    setTimeout(() => setStatusMsg(null), 5000);
  }, []);

  const refreshPendingCount = useCallback(async () => {
    try {
      const res = await apiRequest<{ manual_payments: any[] }>(
        "/admin/manual-payments?status=pending&limit=50"
      );
      setPendingManualCount((res.manual_payments || []).length);
    } catch {}
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await apiRequest<User>("/me");
        if (!active) return;
        setCurrentUser(me);

        const isVerifiedOwner =
          me?.is_owner ||
          me?.role === "owner" ||
          me?.email?.toLowerCase() === "afrizaahmad18@gmail.com";

        if (!isVerifiedOwner) {
          setAuthStatus("denied");
          setDenialReason(
            "Access Denied: Only verified Platform Owners are authorized to access this panel."
          );
          setTimeout(() => router.replace("/"), 1500);
          return;
        }

        setAuthStatus("authorized");
        refreshPendingCount();
      } catch {
        if (!active) return;
        setAuthStatus("denied");
        setDenialReason("Authentication Required: Please sign in with an authorized Platform Owner account.");
        setTimeout(() => router.replace("/"), 1500);
      }
    })();
    return () => {
      active = false;
    };
  }, [router, refreshPendingCount]);

  // Keep sidebar pending badge synced via WebSocket + light background polling
  useEffect(() => {
    if (authStatus !== "authorized") return;

    const onSync = () => {
      refreshPendingCount();
    };
    const onNotif = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail || detail.type === "manual_payment_submitted") {
        refreshPendingCount();
      }
    };

    window.addEventListener("x_manual_payment_queue_updated", onSync);
    window.addEventListener("x_new_notification", onNotif);
    const timer = setInterval(refreshPendingCount, 6000);

    return () => {
      window.removeEventListener("x_manual_payment_queue_updated", onSync);
      window.removeEventListener("x_new_notification", onNotif);
      clearInterval(timer);
    };
  }, [authStatus, refreshPendingCount]);

  const triggerRefresh = useCallback(() => {
    setIsRefreshing(true);
    setRefreshTrigger((n) => n + 1);
    refreshPendingCount().finally(() => {
      setTimeout(() => setIsRefreshing(false), 300);
    });
  }, [refreshPendingCount]);

  if (authStatus === "checking") {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center text-muted gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-brand" />
        <p className="text-sm font-medium">Verifying Platform Owner Permissions...</p>
      </div>
    );
  }

  const isOwner =
    currentUser?.is_owner ||
    currentUser?.role === "owner" ||
    currentUser?.email?.toLowerCase() === "afrizaahmad18@gmail.com";

  if (authStatus === "denied" || !isOwner) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-subtle/40 border border-rose-500/30 rounded-2xl p-6 sm:p-8 text-center space-y-4 shadow-2xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-500">
            <Lock className="w-7 h-7" />
          </div>
          <div>
            <span className="px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-400 text-[11px] font-bold uppercase tracking-wider border border-rose-500/30 inline-block mb-2">
              403 Forbidden
            </span>
            <h1 className="text-xl font-black">Restricted Area</h1>
            <p className="text-xs text-muted mt-2">
              {denialReason || "Access to this panel is strictly restricted to verified Platform Owners."}
            </p>
          </div>
          <div className="pt-2">
            <Link
              href="/"
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-foreground text-background font-bold text-xs hover:opacity-90 transition-opacity"
            >
              Return to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AdminContextProvider
      value={{
        currentUser,
        isOwner: !!isOwner,
        showStatus,
        refreshTrigger,
        triggerRefresh,
        pendingManualCount,
        refreshPendingCount,
      }}
    >
      <SidebarProvider>
        <AdminSidebar
          pendingManualCount={pendingManualCount}
          currentUser={currentUser}
          onRefresh={triggerRefresh}
          isRefreshing={isRefreshing}
        />
        <SidebarInset>
          <AdminSiteHeader
            ownerEmail={currentUser?.email || "afrizaahmad18@gmail.com"}
            onRefresh={triggerRefresh}
            isRefreshing={isRefreshing}
          />
          <div className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
            {statusMsg && (
              <div
                className={cn(
                  "mb-4 p-3 rounded-xl border text-sm flex items-center justify-between transition-all animate-in fade-in",
                  statusMsg.type === "success"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-400"
                )}
              >
                <div className="flex items-center gap-2 font-medium">
                  {statusMsg.type === "success" ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <AlertTriangle className="w-4 h-4" />
                  )}
                  <span>{statusMsg.text}</span>
                </div>
                <button onClick={() => setStatusMsg(null)} className="p-1 hover:opacity-70">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </AdminContextProvider>
  );
}
