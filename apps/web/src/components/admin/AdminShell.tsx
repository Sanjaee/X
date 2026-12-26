"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Coins,
  CreditCard,
  FileText,
  KeyRound,
  LayoutDashboard,
  Menu,
  RefreshCw,
  Server,
  ShieldCheck,
  TriangleAlert,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useRealtime } from "@/lib/useRealtime";
import { cn } from "@/lib/utils";
import type { User } from "@/types";

interface AdminShellProps {
  currentUser: User | null;
  pendingManualCount: number;
  isRefreshing: boolean;
  onRefreshAll: () => void;
  statusMsg: { type: "success" | "error"; text: string } | null;
  onDismissStatus: () => void;
  children: React.ReactNode;
}

export function AdminShell({
  currentUser,
  pendingManualCount,
  isRefreshing,
  onRefreshAll,
  statusMsg,
  onDismissStatus,
  children,
}: AdminShellProps) {
  const pathname = usePathname() || "/admin";
  const { isConnected } = useRealtime();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
    { href: "/admin/users", label: "Users", icon: Users },
    { href: "/admin/posts", label: "Posts", icon: FileText },
    { href: "/admin/roles", label: "Roles & RBAC", icon: KeyRound },
    { href: "/admin/memberships", label: "Memberships", icon: CreditCard },
    {
      href: "/admin/manual-payments",
      label: "Role Queue",
      icon: Coins,
      badge: pendingManualCount > 0 ? pendingManualCount : undefined,
    },
    { href: "/admin/security", label: "Security", icon: ShieldCheck },
    { href: "/admin/infrastructure", label: "Infrastructure", icon: Server },
    { href: "/admin/audit", label: "Audit Logs", icon: Activity },
  ];

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-5 h-14 border-b border-border shrink-0">
        <Link href="/admin" className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-full bg-[#F7931A]/15 border border-[#F7931A]/30 flex items-center justify-center shrink-0">
            <img src="/LM.png" alt="LM" className="h-5 w-5 object-contain" />
          </div>
          <div className="leading-none">
            <span className="text-sm font-semibold text-foreground tracking-tight">LostMedia</span>
            <span className="block text-[10px] text-muted mt-0.5">Admin Console</span>
          </div>
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const active = isActive(item.href, item.exact);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
                active
                  ? "bg-[#F7931A]/15 text-[#F7931A] font-medium"
                  : "text-muted hover:bg-subtle hover:text-foreground"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1 truncate">{item.label}</span>
              {item.badge !== undefined && (
                <Badge variant="accent" className="px-1.5 py-0 text-[10px]">
                  {item.badge}
                </Badge>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border p-4 shrink-0">
        <div className="flex items-center justify-between gap-2 rounded-lg bg-subtle px-3 py-2">
          <div className="min-w-0">
            <div className="truncate text-xs font-medium text-foreground">
              {currentUser?.display_name || currentUser?.username || "Owner"}
            </div>
            <div className="truncate text-[11px] text-muted">
              {currentUser?.email || "owner@lostmedia.pro"}
            </div>
          </div>
          <Link
            href="/"
            title="Back to App"
            aria-label="Back to App"
            className="rounded-md p-1.5 text-muted hover:bg-card hover:text-foreground transition-colors shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <div className="admin-theme min-h-screen flex bg-[#090b10] text-[#f8fafc]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-border bg-card">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 bg-card border-r border-border h-full relative">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-3.5 p-1.5 rounded-md text-muted hover:text-foreground hover:bg-subtle"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
          <div
            className="flex-1 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-card/90 backdrop-blur px-4 lg:px-8 h-14">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden rounded-md p-1.5 text-muted hover:bg-subtle hover:text-foreground"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Badge variant="accent">OWNER</Badge>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-muted">
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  isConnected ? "bg-emerald-400" : "bg-amber-400 animate-pulse"
                )}
              />
              {isConnected ? "Realtime Sync Live" : "Reconnecting..."}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link href="/">
              <Button variant="ghost" size="sm">
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Back to App</span>
              </Button>
            </Link>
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
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto">
          {statusMsg && (
            <div
              className={cn(
                "mb-5 rounded-xl border px-4 py-3 text-xs flex items-center justify-between gap-3",
                statusMsg.type === "success"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                  : "border-red-500/30 bg-red-500/10 text-red-200"
              )}
            >
              <div className="flex items-center gap-2 font-medium">
                {statusMsg.type === "success" ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : (
                  <TriangleAlert className="h-4 w-4 text-red-400 shrink-0" />
                )}
                <span>{statusMsg.text}</span>
              </div>
              <button
                type="button"
                onClick={onDismissStatus}
                aria-label="Dismiss notification"
                className="p-1 rounded hover:bg-white/10 transition-colors shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
