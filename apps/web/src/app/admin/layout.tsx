"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Lock, TriangleAlert, X } from "lucide-react";
import { apiRequest } from "@/lib/api";
import {
  adminKeys,
  fetchAdminManualPayments,
  isOwnerAccount,
} from "@/lib/admin-queries";
import type { User } from "@/types";
import { AdminContextProvider } from "@/components/admin/AdminContext";
import { AdminAppSidebar } from "@/components/admin/AdminAppSidebar";
import { AdminSiteHeader } from "@/components/admin/AdminSiteHeader";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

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

  useEffect(() => {
    if (!checkingAuth && (authError || !isOwner)) {
      const timer = window.setTimeout(() => router.replace("/"), 1500);
      return () => window.clearTimeout(timer);
    }
  }, [checkingAuth, authError, isOwner, router]);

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
      <div className="admin-theme min-h-screen flex bg-sidebar text-foreground">
        <aside className="hidden md:block w-64 shrink-0 p-4 space-y-3">
          <Skeleton className="h-8 w-36" />
          <div className="pt-4 space-y-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-full rounded-md" />
            ))}
          </div>
        </aside>
        <div className="flex-1 p-2">
          <div className="h-full rounded-xl border bg-background p-6 space-y-6">
            <Skeleton className="h-8 w-48" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-32 w-full rounded-xl" />
              ))}
            </div>
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  if (authError || !isOwner) {
    return (
      <div className="admin-theme min-h-screen bg-background text-foreground flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="pt-8 pb-8 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-lg border bg-muted flex items-center justify-center">
              <Lock className="w-5 h-5 text-muted-foreground" />
            </div>
            <div className="space-y-2">
              <Badge variant="destructive">403 Forbidden</Badge>
              <h1 className="text-lg font-semibold">Restricted Area</h1>
              <p className="text-sm text-muted-foreground">
                Access to this console is strictly restricted to verified Platform Owners.
              </p>
            </div>
            <Button asChild size="sm">
              <Link href="/">Return to Home</Link>
            </Button>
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
      <div className="admin-theme min-h-screen bg-sidebar text-foreground">
        <SidebarProvider>
          <AdminAppSidebar
            variant="inset"
            currentUser={currentUser}
            pendingManualCount={pendingPayments.length}
            isRefreshing={isFetchingAdmin > 0}
            onRefreshAll={refreshAll}
          />
          <SidebarInset>
            <AdminSiteHeader
              isRefreshing={isFetchingAdmin > 0}
              onRefreshAll={refreshAll}
            />
            <div className="flex flex-1 flex-col gap-4 p-4 md:gap-6 md:p-6">
              {statusMsg && (
                <div
                  className={cn(
                    "rounded-lg border px-4 py-3 text-sm flex items-center justify-between gap-3",
                    statusMsg.type === "success"
                      ? "bg-muted/50 text-foreground"
                      : "border-destructive/50 bg-destructive/15 text-red-200"
                  )}
                >
                  <div className="flex items-center gap-2">
                    {statusMsg.type === "success" ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    ) : (
                      <TriangleAlert className="h-4 w-4 text-red-500 shrink-0" />
                    )}
                    <span>{statusMsg.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStatusMsg(null)}
                    aria-label="Dismiss"
                    className="p-1 rounded hover:bg-accent"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              {children}
            </div>
          </SidebarInset>
        </SidebarProvider>
      </div>
    </AdminContextProvider>
  );
}
