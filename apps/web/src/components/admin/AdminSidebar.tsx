"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  Users,
  Flag,
  Key,
  CreditCard,
  CheckCircle2,
  ShieldAlert,
  Server,
  FileText,
  Crown,
  ArrowLeft,
  RefreshCw,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Badge } from "@/components/ui/badge";
import { User } from "@/types";

export type AdminTabKey =
  | "overview"
  | "users"
  | "posts"
  | "roles"
  | "memberships"
  | "manual_payments"
  | "security"
  | "monitoring"
  | "audit";

interface AdminSidebarProps {
  activeTab: AdminTabKey;
  onSelectTab: (tab: AdminTabKey) => void;
  pendingManualCount: number;
  currentUser: User | null;
  onRefresh: () => void;
  isRefreshing: boolean;
}

export function AdminSidebar({
  activeTab,
  onSelectTab,
  pendingManualCount,
  currentUser,
  onRefresh,
  isRefreshing,
}: AdminSidebarProps) {
  const { setOpenMobile } = useSidebar();

  const handleSelect = (tab: AdminTabKey) => {
    onSelectTab(tab);
    setOpenMobile(false);
  };

  const navMain: Array<{
    id: AdminTabKey;
    title: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: "overview", title: "Overview", icon: Activity },
    { id: "users", title: "Users", icon: Users },
    { id: "posts", title: "Post Moderation", icon: Flag },
    { id: "roles", title: "Roles & RBAC", icon: Key },
    { id: "memberships", title: "Memberships & Quotas", icon: CreditCard },
    {
      id: "manual_payments",
      title: "Role Purchase Queue",
      icon: CheckCircle2,
      badge: pendingManualCount > 0 ? pendingManualCount : undefined,
    },
  ];

  const navSystem: Array<{
    id: AdminTabKey;
    title: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "security", title: "Security Events", icon: ShieldAlert },
    { id: "monitoring", title: "Infrastructure", icon: Server },
    { id: "audit", title: "Audit Trail", icon: FileText },
  ];

  return (
    <Sidebar>
      <SidebarHeader>
        <div className="flex items-center justify-between px-1 py-1">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="w-8 h-8 rounded-lg bg-subtle border border-border flex items-center justify-center p-1 group-hover:border-foreground/30 transition-colors">
              <img src="/LM.png" alt="LM" className="w-5 h-5 object-contain" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-extrabold text-foreground">Owner Console</div>
              <div className="text-[10px] text-muted">LostMedia Admin</div>
            </div>
          </Link>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-foreground px-3 py-2 text-xs font-bold text-background hover:opacity-90 transition-opacity disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
          <span>Sync Live Telemetry</span>
        </button>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Platform Management</SidebarGroupLabel>
          <SidebarMenu>
            {navMain.map((item) => {
              const Icon = item.icon;
              return (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton
                    isActive={activeTab === item.id}
                    onClick={() => handleSelect(item.id)}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="flex-1 truncate">{item.title}</span>
                    {item.badge !== undefined && (
                      <Badge
                        variant={activeTab === item.id ? "default" : "warning"}
                        className="ml-auto px-1.5 py-0 text-[10px]"
                      >
                        {item.badge}
                      </Badge>
                    )}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup className="mt-2">
          <SidebarGroupLabel>Observability & Logs</SidebarGroupLabel>
          <SidebarMenu>
            {navSystem.map((item) => {
              const Icon = item.icon;
              return (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton
                    isActive={activeTab === item.id}
                    onClick={() => handleSelect(item.id)}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="flex-1 truncate">{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup className="mt-auto pt-3">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-muted hover:bg-subtle hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to App</span>
          </Link>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <div className="flex items-center gap-2.5 rounded-xl bg-subtle/40 border border-border/70 p-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500 shrink-0">
            <Crown className="w-4 h-4 fill-current" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-foreground truncate">
              {currentUser?.display_name || currentUser?.username || "Owner"}
            </div>
            <div className="text-[10px] font-mono text-muted truncate">
              {currentUser?.email || "afrizaahmad18@gmail.com"}
            </div>
          </div>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
