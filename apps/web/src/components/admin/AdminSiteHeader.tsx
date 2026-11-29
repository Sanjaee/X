"use client";

import React from "react";
import Link from "next/link";
import { Crown, RefreshCw, ChevronLeft } from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AdminTabKey } from "./AdminSidebar";

const TAB_TITLES: Record<AdminTabKey, string> = {
  overview: "Overview & Live Telemetry",
  users: "Users Directory",
  posts: "Post Moderation",
  roles: "Roles & RBAC Matrix",
  memberships: "Memberships & Quotas",
  manual_payments: "Role Purchase Queue",
  security: "Security Events",
  monitoring: "Infrastructure Health",
  audit: "Audit Trail",
};

interface AdminSiteHeaderProps {
  activeTab: AdminTabKey;
  ownerEmail?: string;
  onRefresh: () => void;
  isRefreshing: boolean;
}

export function AdminSiteHeader({
  activeTab,
  ownerEmail,
  onRefresh,
  isRefreshing,
}: AdminSiteHeaderProps) {
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/95 backdrop-blur-md px-4 lg:px-6">
      <div className="flex w-full items-center gap-2">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mx-1 h-4" />
        <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">
          {TAB_TITLES[activeTab] || "Admin Console"}
        </h1>

        <div className="ml-auto flex items-center gap-2">
          <Badge variant="warning" className="hidden sm:inline-flex gap-1.5 py-1">
            <Crown className="w-3 h-3 fill-current" />
            <span className="font-mono text-[11px]">{ownerEmail || "Owner"}</span>
          </Badge>

          <Link href="/" className="md:hidden">
            <Button variant="outline" size="sm" className="h-8 gap-1">
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>App</span>
            </Button>
          </Link>

          <Button
            variant="outline"
            size="icon"
            onClick={onRefresh}
            disabled={isRefreshing}
            title="Refresh live data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>
    </header>
  );
}
