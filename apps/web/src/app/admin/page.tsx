"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Cpu, Database, HardDrive, Loader2, Radio, ShieldAlert } from "lucide-react";
import { AdminOverview } from "@/types";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAdminContext } from "@/components/admin/AdminContext";
import { AdminSectionCards, AdminAreaChart } from "@/components/admin/AdminOverviewWidgets";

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
  const { refreshTrigger } = useAdminContext();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);

  // Support legacy ?tab=... query links seamlessly
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    if (tab && TAB_REDIRECT_MAP[tab]) {
      router.replace(TAB_REDIRECT_MAP[tab]);
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<AdminOverview>("/admin/overview")
      .then((data) => {
        if (active) setOverview(data);
      })
      .catch((err) => console.error("Failed to load overview", err))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTrigger]);

  if (loading && !overview) {
    return (
      <div className="flex justify-center py-16 text-brand">
        <Loader2 className="w-7 h-7 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in">
      <AdminSectionCards overview={overview} />
      <AdminAreaChart overview={overview} />

      <div>
        <h3 className="text-sm font-bold uppercase tracking-wider text-muted mb-3">
          Live Infrastructure Status
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-card border border-border">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-brand" />
                <span className="font-bold text-sm">PostgreSQL</span>
              </div>
              <span
                className={cn(
                  "px-2 py-0.5 rounded-full text-[11px] font-bold uppercase",
                  overview?.system_health.database.status === "healthy"
                    ? "bg-emerald-500/10 text-emerald-400"
                    : "bg-rose-500/10 text-rose-400"
                )}
              >
                {overview?.system_health.database.status || "Active"}
              </span>
            </div>
            <div className="mt-3 text-xs text-muted space-y-1">
              <div className="flex justify-between">
                <span>Query Latency:</span>
                <span className="font-mono text-foreground font-semibold">
                  {overview?.system_health.database.ping_ms.toFixed(2)} ms
                </span>
              </div>
              <div className="flex justify-between">
                <span>Connection Pool:</span>
                <span className="font-mono text-foreground">
                  {overview?.system_health.database.in_use_connections}/
                  {overview?.system_health.database.open_connections} in-use
                </span>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-card border border-border">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-rose-400" />
                <span className="font-bold text-sm">Redis 7</span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase bg-emerald-500/10 text-emerald-400">
                {overview?.system_health.redis.status || "Active"}
              </span>
            </div>
            <div className="mt-3 text-xs text-muted space-y-1">
              <div className="flex justify-between">
                <span>Ping Latency:</span>
                <span className="font-mono text-foreground font-semibold">
                  {overview?.system_health.redis.ping_ms.toFixed(2)} ms
                </span>
              </div>
              <div className="flex justify-between">
                <span>Memory Used:</span>
                <span className="font-mono text-foreground">
                  {overview?.system_health.redis.used_memory_human || "Active"}
                </span>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-card border border-border">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-amber-400" />
                <span className="font-bold text-sm">RabbitMQ</span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase bg-emerald-500/10 text-emerald-400">
                Healthy
              </span>
            </div>
            <div className="mt-3 text-xs text-muted space-y-1">
              <div className="flex justify-between">
                <span>Event Bus:</span>
                <span className="font-mono text-foreground font-semibold">Active</span>
              </div>
              <div className="flex justify-between">
                <span>Queue Status:</span>
                <span className="font-mono text-foreground">Operational</span>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-card border border-border">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-cyan-400" />
                <span className="font-bold text-sm">Go Runtime</span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase bg-emerald-500/10 text-emerald-400">
                v1.24
              </span>
            </div>
            <div className="mt-3 text-xs text-muted space-y-1">
              <div className="flex justify-between">
                <span>Goroutines:</span>
                <span className="font-mono text-foreground font-semibold">
                  {overview?.system_health.runtime.goroutines || 0}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Heap Alloc:</span>
                <span className="font-mono text-foreground">
                  {overview ? (overview.system_health.runtime.alloc_bytes / 1024 / 1024).toFixed(1) + " MB" : "—"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="p-5 rounded-2xl bg-card border border-border">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-400" />
            <h3 className="font-bold text-base">Recent Critical Operations</h3>
          </div>
          <Link
            href="/admin/audit"
            className="text-xs text-brand hover:underline font-semibold flex items-center gap-1"
          >
            View All Audit Logs <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="divide-y divide-border">
          {overview?.recent_audit_logs && overview.recent_audit_logs.length > 0 ? (
            overview.recent_audit_logs.slice(0, 5).map((log) => (
              <div key={log.id} className="py-2.5 flex items-center justify-between text-xs gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="px-2 py-0.5 rounded bg-subtle font-mono text-[11px] font-bold text-foreground shrink-0">
                    {log.action}
                  </span>
                  <span className="text-muted truncate">{log.reason}</span>
                </div>
                <span className="text-muted shrink-0 font-mono">
                  {new Date(log.created_at).toLocaleTimeString()}
                </span>
              </div>
            ))
          ) : (
            <div className="py-6 text-center text-muted text-xs">No recent audit activity</div>
          )}
        </div>
      </div>
    </div>
  );
}
