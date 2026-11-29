"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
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
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { User } from "@/types";

interface AdminSidebarProps {
  pendingManualCount: number;
  currentUser: User | null;
  onRefresh: () => void;
  isRefreshing: boolean;
}

export function AdminSidebar({
  pendingManualCount,
  currentUser,
  onRefresh,
  isRefreshing,
}: AdminSidebarProps) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  const navMain = [
    { href: "/admin", title: "Overview", icon: Activity },
    { href: "/admin/users", title: "Users", icon: Users },
    { href: "/admin/posts", title: "Post Moderation", icon: Flag },
    { href: "/admin/roles", title: "Roles & RBAC", icon: Key },
    { href: "/admin/memberships", title: "Memberships & Quotas", icon: CreditCard },
    {
      href: "/admin/manual-payments",
      title: "Role Purchase Queue",
      icon: CheckCircle2,
      badge: pendingManualCount > 0 ? pendingManualCount : undefined,
    },
  ];

  const navSystem = [
    { href: "/admin/security", title: "Security Events", icon: ShieldAlert },
    { href: "/admin/infrastructure", title: "Infrastructure", icon: Server },
    { href: "/admin/audit", title: "Audit Trail", icon: FileText },
  ];

  const isRouteActive = (href: string) =>
    href === "/admin" ? pathname === "/admin" : pathname?.startsWith(href);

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
              const active = isRouteActive(item.href);
              return (
                <SidebarMenuItem key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setOpenMobile(false)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-all",
                      active
                        ? "bg-foreground text-background font-bold shadow-sm"
                        : "text-muted hover:bg-subtle hover:text-foreground"
                    )}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="flex-1 truncate">{item.title}</span>
                    {item.badge !== undefined && (
                      <Badge
                        variant={active ? "default" : "warning"}
                        className="ml-auto px-1.5 py-0 text-[10px]"
                      >
                        {item.badge}
                      </Badge>
                    )}
                  </Link>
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
              const active = isRouteActive(item.href);
              return (
                <SidebarMenuItem key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setOpenMobile(false)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-all",
                      active
                        ? "bg-foreground text-background font-bold shadow-sm"
                        : "text-muted hover:bg-subtle hover:text-foreground"
                    )}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="flex-1 truncate">{item.title}</span>
                  </Link>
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
