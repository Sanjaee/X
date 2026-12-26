"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { useIsFetching } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { adminKeys } from "@/lib/admin-queries";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { useRealtime } from "@/lib/useRealtime";
import { cn } from "@/lib/utils";

const ROUTE_TITLES: Record<string, string> = {
  "/admin": "Dashboard",
  "/admin/users": "Users",
  "/admin/posts": "Post Moderation",
  "/admin/roles": "Roles & RBAC",
  "/admin/memberships": "Memberships & Quotas",
  "/admin/manual-payments": "Role Queue",
  "/admin/security": "Security Events",
  "/admin/infrastructure": "Infrastructure",
  "/admin/audit": "Audit Trail",
};

export function AdminSiteHeader({
  onRefreshAll,
}: {
  onRefreshAll: () => void;
}) {
  const pathname = usePathname() || "/admin";
  const title = ROUTE_TITLES[pathname] || "Admin";
  const { isConnected } = useRealtime();
  const isRefreshing = useIsFetching({ queryKey: adminKeys.all }) > 0;

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-[[data-collapsible=icon]]/sidebar-wrapper:h-12">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mx-2 h-4" />
        <h1 className="text-base font-medium">{title}</h1>

        <div className="ml-auto flex items-center gap-3">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                isConnected ? "bg-emerald-500" : "bg-amber-500 animate-pulse"
              )}
            />
            {isConnected ? "Realtime Live" : "Reconnecting"}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRefreshAll}
            disabled={isRefreshing}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
