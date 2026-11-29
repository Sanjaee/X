"use client";

import React, { useEffect, useState } from "react";
import { AdminOverview } from "@/types";
import { apiRequest } from "@/lib/api";
import { useAdminContext } from "@/components/admin/AdminContext";
import { Cpu, Database, Loader2 } from "lucide-react";

export default function AdminInfrastructurePage() {
  const { refreshTrigger } = useAdminContext();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest<AdminOverview>("/admin/overview")
      .then((data) => setOverview(data))
      .catch((err) => console.error("Failed to load infrastructure telemetry", err))
      .finally(() => setLoading(false));
  }, [refreshTrigger]);

  return (
    <div className="space-y-6 animate-in fade-in">
      <div>
        <h2 className="text-lg font-black">Technical System Telemetry</h2>
        <p className="text-xs text-muted">PostgreSQL connection metrics, Redis memory, and Go runtime stats</p>
      </div>

      {loading && !overview ? (
        <div className="flex justify-center py-12 text-brand">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-5 rounded-2xl bg-card border border-border">
            <h3 className="font-bold text-sm uppercase text-muted tracking-wider mb-4 flex items-center gap-2">
              <Database className="w-4 h-4 text-brand" /> Database Pool Metrics
            </h3>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between py-1 border-b border-border/50">
                <span className="text-muted">Connection Health:</span>
                <span className="font-bold text-emerald-400">
                  {overview?.system_health.database.status || "healthy"}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/50">
                <span className="text-muted">Roundtrip Latency:</span>
                <span className="font-mono font-bold">
                  {overview?.system_health.database.ping_ms.toFixed(2)} ms
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/50">
                <span className="text-muted">Active Open Connections:</span>
                <span className="font-mono font-bold">
                  {overview?.system_health.database.open_connections}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-muted">Connections In-Use:</span>
                <span className="font-mono font-bold text-brand">
                  {overview?.system_health.database.in_use_connections}
                </span>
              </div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-card border border-border">
            <h3 className="font-bold text-sm uppercase text-muted tracking-wider mb-4 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-cyan-400" /> Go Runtime Heap & Engine
            </h3>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between py-1 border-b border-border/50">
                <span className="text-muted">Active Goroutines:</span>
                <span className="font-mono font-bold">
                  {overview?.system_health.runtime.goroutines || 0}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/50">
                <span className="text-muted">Memory Allocated:</span>
                <span className="font-mono font-bold">
                  {overview
                    ? (overview.system_health.runtime.alloc_bytes / 1024 / 1024).toFixed(2) + " MB"
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/50">
                <span className="text-muted">Total Cumulative Alloc:</span>
                <span className="font-mono font-bold">
                  {overview
                    ? (overview.system_health.runtime.total_alloc_bytes / 1024 / 1024).toFixed(2) + " MB"
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-muted">GC Cycles Executed:</span>
                <span className="font-mono font-bold text-emerald-400">
                  {overview?.system_health.runtime.num_gc || 0}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
