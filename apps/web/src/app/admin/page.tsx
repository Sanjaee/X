"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowUpRight,
  Cpu,
  Database,
  HardDrive,
  Radio,
  RefreshCw,
} from "lucide-react";
import {
  adminKeys,
  fetchAdminOverview,
  formatBytes,
} from "@/lib/admin-queries";
import { useAdminContext } from "@/components/admin/AdminContext";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AdminCardsSkeleton, Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/utils";

const TAB_REDIRECT_MAP: Record<string, string> = {
  users: "/admin/users",
  posts: "/admin/posts",
  roles: "/admin/roles",
  memberships: "/admin/memberships",
  manual_payments: "/admin/manual-payments",
  security: "/admin/security",
  monitoring: "/admin/infrastructure",
  audit: "/admin/audit",
};

export default function AdminOverviewPage() {
  const router = useRouter();
  const { pendingManualCount } = useAdminContext();

  // Preserve legacy ?tab=... query links
  useEffect(() => {
    if (typeof window === "undefined") return;
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab && TAB_REDIRECT_MAP[tab]) {
      router.replace(TAB_REDIRECT_MAP[tab]);
    }
  }, [router]);

  const {
    data: overview,
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: adminKeys.overview(),
    queryFn: fetchAdminOverview,
    staleTime: 10_000,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  if (isLoading && !overview) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <Skeleton className="h-7 w-36" />
            <Skeleton className="h-4 w-72" />
          </div>
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>
        <Skeleton className="h-44 w-full rounded-xl" />
        <AdminCardsSkeleton count={3} />
      </div>
    );
  }

  const dbStatus = overview?.system_health.database.status || "healthy";
  const redisStatus = overview?.system_health.redis.status || "healthy";
  const mqStatus = overview?.system_health.rabbitmq?.status || "healthy";
  const flaggedCount = overview?.flagged_posts_count || 0;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Overview</h1>
          <p className="text-xs text-muted mt-0.5">
            Platform telemetry, moderation queue, and live infrastructure health.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </Button>
      </div>

      {/* Hero Summary Card (matches Zacrypt balance card) */}
      <Card>
        <CardContent className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Badge variant="accent">
                <Activity className="h-3 w-3" /> Platform Pulse
              </Badge>
              <StatusBadge status={dbStatus === "healthy" ? "operational" : "degraded"} />
            </div>
            <div className="flex items-center gap-2">
              <Link href="/admin/manual-payments">
                <Button variant="secondary" size="sm">
                  Role Queue ({pendingManualCount})
                </Button>
              </Link>
              <Link href="/admin/users">
                <Button variant="primary" size="sm">
                  Manage Users
                </Button>
              </Link>
            </div>
          </div>

          <div>
            <div className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground tabular-nums">
              {formatNumber(overview?.total_users || 0)}{" "}
              <span className="text-lg sm:text-xl font-medium text-muted">Registered Users</span>
            </div>
            <p className="text-xs text-muted mt-1">
              {formatNumber(overview?.total_posts || 0)} total posts ·{" "}
              {formatNumber(overview?.total_media_count || 0)} media objects (
              {formatBytes(overview?.estimated_storage_bytes)})
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-border">
            <div>
              <div className="text-xs text-muted">Active Users (24h)</div>
              <div className="text-sm font-semibold text-emerald-400 tabular-nums mt-0.5">
                {formatNumber(overview?.active_users_24h || 0)} online
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">Total Posts</div>
              <div className="text-sm font-semibold text-[#F7931A] tabular-nums mt-0.5">
                {formatNumber(overview?.total_posts || 0)} posts
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">Pending Role Queue</div>
              <div className="text-sm font-semibold text-foreground tabular-nums mt-0.5">
                {pendingManualCount} requests
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">Estimated Storage</div>
              <div className="text-sm font-semibold text-foreground tabular-nums mt-0.5">
                {formatBytes(overview?.estimated_storage_bytes)}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 3-Column KPI Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-muted">New Users Today</div>
              <div className="text-2xl font-bold tabular-nums text-foreground mt-1">
                {formatNumber(overview?.new_users_today || 0)}
              </div>
            </div>
            <Badge variant="info">Signups</Badge>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-muted">Posts Today</div>
              <div className="text-2xl font-bold tabular-nums text-emerald-400 mt-1">
                {formatNumber(overview?.posts_today || 0)}
              </div>
            </div>
            <Badge variant="success">Published</Badge>
          </CardContent>
        </Card>

        <Link href="/admin/posts" className="block group">
          <Card className="transition-colors group-hover:border-border/80 group-hover:bg-subtle/30">
            <CardContent className="p-5 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs text-muted">Flagged Content</div>
                <div
                  className={`text-2xl font-bold tabular-nums mt-1 ${
                    flaggedCount > 0 ? "text-amber-400" : "text-foreground"
                  }`}
                >
                  {formatNumber(flaggedCount)}
                </div>
              </div>
              <Badge variant={flaggedCount > 0 ? "destructive" : "success"}>
                {flaggedCount > 0 ? "Needs Review" : "Clean"}
              </Badge>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Bottom 2-Column Activity + Infrastructure */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Recent Audit Activity</CardTitle>
              <CardDescription>Latest administrative & security operations</CardDescription>
            </div>
            <Link
              href="/admin/audit"
              className="text-xs font-medium text-[#F7931A] hover:underline shrink-0"
            >
              View all
            </Link>
          </CardHeader>
          <CardContent>
            {overview?.recent_audit_logs && overview.recent_audit_logs.length > 0 ? (
              <div className="space-y-2.5">
                {overview.recent_audit_logs.slice(0, 5).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-background/60 px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {log.action}
                        </Badge>
                        <span className="text-[11px] text-muted truncate">
                          {log.actor_username || "system"}
                        </span>
                      </div>
                      <p className="text-xs text-muted truncate mt-1">{log.reason || "—"}</p>
                    </div>
                    <span className="text-[11px] font-mono text-muted shrink-0">
                      {new Date(log.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-muted">
                No recent audit operations recorded yet.
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Live Infrastructure Status</CardTitle>
              <CardDescription>PostgreSQL, Redis 7, RabbitMQ & Go runtime</CardDescription>
            </div>
            <Link
              href="/admin/infrastructure"
              className="text-xs font-medium text-[#F7931A] hover:underline inline-flex items-center gap-1 shrink-0"
            >
              Details <ArrowUpRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <div className="flex items-center justify-between rounded-lg border border-border/80 bg-background/60 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Database className="h-4 w-4 text-sky-400 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-foreground">PostgreSQL</div>
                  <div className="text-[11px] text-muted font-mono">
                    {overview?.system_health.database.ping_ms.toFixed(2)} ms ·{" "}
                    {overview?.system_health.database.in_use_connections}/
                    {overview?.system_health.database.open_connections} pool
                  </div>
                </div>
              </div>
              <StatusBadge status={dbStatus} />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border/80 bg-background/60 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <HardDrive className="h-4 w-4 text-rose-400 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-foreground">Redis 7</div>
                  <div className="text-[11px] text-muted font-mono">
                    {overview?.system_health.redis.ping_ms.toFixed(2)} ms ·{" "}
                    {overview?.system_health.redis.used_memory_human || "Active"}
                  </div>
                </div>
              </div>
              <StatusBadge status={redisStatus} />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border/80 bg-background/60 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Radio className="h-4 w-4 text-amber-400 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-foreground">RabbitMQ</div>
                  <div className="text-[11px] text-muted font-mono">Event Bus Operational</div>
                </div>
              </div>
              <StatusBadge status={mqStatus} />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border/80 bg-background/60 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Cpu className="h-4 w-4 text-emerald-400 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-foreground">Go Runtime</div>
                  <div className="text-[11px] text-muted font-mono">
                    {overview?.system_health.runtime.goroutines || 0} goroutines ·{" "}
                    {formatBytes(overview?.system_health.runtime.alloc_bytes)}
                  </div>
                </div>
              </div>
              <Badge variant="success">v1.24</Badge>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
