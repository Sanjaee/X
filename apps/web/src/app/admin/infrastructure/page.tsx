"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Cpu, Database, HardDrive, Radio, RefreshCw } from "lucide-react";
import {
  adminKeys,
  fetchAdminOverview,
  formatBytes,
  formatUptime,
} from "@/lib/admin-queries";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AdminCardsSkeleton } from "@/components/ui/skeleton";

function MetricRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2 border-b border-border/60 last:border-0 text-xs">
      <span className="text-muted">{label}</span>
      <span className="font-mono font-semibold text-foreground tabular-nums">{value}</span>
    </div>
  );
}

export default function AdminInfrastructurePage() {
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Infrastructure</h1>
          <p className="text-xs text-muted mt-0.5">
            Live PostgreSQL pool telemetry, Redis memory, RabbitMQ bus, and Go runtime stats.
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

      {isLoading && !overview ? (
        <AdminCardsSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
                  <Database className="h-4 w-4" />
                </div>
                <div>
                  <CardTitle className="text-sm">PostgreSQL</CardTitle>
                  <CardDescription>Primary relational store</CardDescription>
                </div>
              </div>
              <StatusBadge status={overview?.system_health.database.status || "healthy"} />
            </CardHeader>
            <CardContent>
              <MetricRow
                label="Query Latency"
                value={`${overview?.system_health.database.ping_ms.toFixed(2) ?? "—"} ms`}
              />
              <MetricRow
                label="Open Connections"
                value={overview?.system_health.database.open_connections ?? 0}
              />
              <MetricRow
                label="In-Use Connections"
                value={
                  <span className="text-[#F7931A]">
                    {overview?.system_health.database.in_use_connections ?? 0}
                  </span>
                }
              />
              <MetricRow
                label="Idle Connections"
                value={overview?.system_health.database.idle_connections ?? 0}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400">
                  <HardDrive className="h-4 w-4" />
                </div>
                <div>
                  <CardTitle className="text-sm">Redis 7</CardTitle>
                  <CardDescription>Session cache & rate limits</CardDescription>
                </div>
              </div>
              <StatusBadge status={overview?.system_health.redis.status || "healthy"} />
            </CardHeader>
            <CardContent>
              <MetricRow
                label="Ping Latency"
                value={`${overview?.system_health.redis.ping_ms.toFixed(2) ?? "—"} ms`}
              />
              <MetricRow
                label="Memory Used"
                value={overview?.system_health.redis.used_memory_human || "Active"}
              />
              <MetricRow label="Eviction Policy" value="allkeys-lru" />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                  <Radio className="h-4 w-4" />
                </div>
                <div>
                  <CardTitle className="text-sm">RabbitMQ</CardTitle>
                  <CardDescription>Async event bus & queues</CardDescription>
                </div>
              </div>
              <StatusBadge status={overview?.system_health.rabbitmq?.status || "healthy"} />
            </CardHeader>
            <CardContent>
              <MetricRow label="Event Bus" value="Operational" />
              <MetricRow
                label="Details"
                value={overview?.system_health.rabbitmq?.message || "Connected"}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                  <Cpu className="h-4 w-4" />
                </div>
                <div>
                  <CardTitle className="text-sm">Go Runtime</CardTitle>
                  <CardDescription>API engine & background workers</CardDescription>
                </div>
              </div>
              <Badge variant="success">v1.24</Badge>
            </CardHeader>
            <CardContent>
              <MetricRow
                label="Goroutines"
                value={overview?.system_health.runtime.goroutines ?? 0}
              />
              <MetricRow
                label="Heap Allocated"
                value={formatBytes(overview?.system_health.runtime.alloc_bytes)}
              />
              <MetricRow
                label="Cumulative Alloc"
                value={formatBytes(overview?.system_health.runtime.total_alloc_bytes)}
              />
              <MetricRow
                label="Sys Memory"
                value={formatBytes(overview?.system_health.runtime.sys_bytes)}
              />
              <MetricRow
                label="GC Cycles"
                value={
                  <span className="text-emerald-400">
                    {overview?.system_health.runtime.num_gc ?? 0}
                  </span>
                }
              />
              <MetricRow
                label="Uptime"
                value={formatUptime(overview?.system_health.runtime.uptime_seconds)}
              />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
