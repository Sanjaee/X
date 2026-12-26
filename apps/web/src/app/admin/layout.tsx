"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { apiRequest } from "@/lib/api";
import {
  adminKeys,
  fetchAdminManualPayments,
  isOwnerAccount,
} from "@/lib/admin-queries";
import type { User } from "@/types";
import { AdminContextProvider } from "@/components/admin/AdminContext";
import { AdminShell } from "@/components/admin/AdminShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AdminCardsSkeleton, Skeleton } from "@/components/ui/skeleton";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isFetchingAdmin = useIsFetching({ queryKey: adminKeys.all });
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  const showStatus = useCallback((type: "success" | "error", text: string) => {
    setStatusMsg({ type, text });
    window.setTimeout(() => setStatusMsg(null), 5000);
  }, []);

  const {
    data: currentUser = null,
    isLoading: checkingAuth,
    isError: authError,
  } = useQuery({
    queryKey: adminKeys.me(),
    queryFn: () => apiRequest<User>("/me"),
    retry: false,
    staleTime: 60_000,
  });

  const isOwner = isOwnerAccount(currentUser);

  const { data: pendingPayments = [] } = useQuery({
    queryKey: adminKeys.manualPayments("pending"),
    queryFn: () => fetchAdminManualPayments("pending"),
    enabled: isOwner,
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  // Redirect unauthorized visitors cleanly
  useEffect(() => {
    if (!checkingAuth && (authError || !isOwner)) {
      const timer = window.setTimeout(() => router.replace("/"), 1500);
      return () => window.clearTimeout(timer);
    }
  }, [checkingAuth, authError, isOwner, router]);

  // Event-driven cache invalidation from WebSocket (no aggressive setInterval)
  useEffect(() => {
    if (!isOwner) return;
    const onQueueSync = () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "manual-payments"] });
    };
    const onNotif = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail || detail.type === "manual_payment_submitted") {
        void queryClient.invalidateQueries({ queryKey: ["admin", "manual-payments"] });
      }
    };
    window.addEventListener("x_manual_payment_queue_updated", onQueueSync);
    window.addEventListener("x_new_notification", onNotif);
    return () => {
      window.removeEventListener("x_manual_payment_queue_updated", onQueueSync);
      window.removeEventListener("x_new_notification", onNotif);
    };
  }, [isOwner, queryClient]);

  const refreshAll = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: adminKeys.all });
  }, [queryClient]);

  if (checkingAuth) {
    return (
      <div className="admin-theme min-h-screen flex bg-[#090b10] text-[#f8fafc]">
        <aside className="hidden lg:block w-64 shrink-0 border-r border-border bg-card p-4 space-y-3">
          <Skeleton className="h-8 w-36" />
          <div className="pt-4 space-y-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-full rounded-lg" />
            ))}
          </div>
        </aside>
        <div className="flex-1 flex flex-col">
          <div className="h-14 border-b border-border bg-card px-6 flex items-center justify-between">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-8 w-24 rounded-lg" />
          </div>
          <div className="p-6 max-w-7xl w-full mx-auto space-y-6">
            <Skeleton className="h-36 w-full rounded-xl" />
            <AdminCardsSkeleton count={3} />
          </div>
        </div>
      </div>
    );
  }

  if (authError || !isOwner) {
    return (
      <div className="admin-theme min-h-screen bg-[#090b10] text-[#f8fafc] flex items-center justify-center p-4">
        <Card className="w-full max-w-md border-red-500/30">
          <CardContent className="pt-8 pb-8 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400">
              <Lock className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <Badge variant="destructive">403 Forbidden</Badge>
              <h1 className="text-lg font-semibold text-foreground">Restricted Area</h1>
              <p className="text-xs text-muted">
                Access to this console is strictly restricted to verified Platform Owners.
              </p>
            </div>
            <Link href="/" className="inline-block pt-1">
              <Button variant="primary" size="sm">
                Return to Home
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <AdminContextProvider
      value={{
        currentUser,
        isOwner,
        showStatus,
        refreshAll,
        isRefreshing: isFetchingAdmin > 0,
        pendingManualCount: pendingPayments.length,
      }}
    >
      <AdminShell
        currentUser={currentUser}
        pendingManualCount={pendingPayments.length}
        isRefreshing={isFetchingAdmin > 0}
        onRefreshAll={refreshAll}
        statusMsg={statusMsg}
        onDismissStatus={() => setStatusMsg(null)}
      >
        {children}
      </AdminShell>
    </AdminContextProvider>
  );
}
