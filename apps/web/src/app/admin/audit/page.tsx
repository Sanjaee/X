"use client";

import React, { useEffect, useState } from "react";
import { AuditLog } from "@/types";
import { apiRequest } from "@/lib/api";
import { useAdminContext } from "@/components/admin/AdminContext";
import { Loader2, RefreshCw } from "lucide-react";

export default function AdminAuditPage() {
  const { refreshTrigger } = useAdminContext();
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchAuditLogs = () => {
    setLoading(true);
    apiRequest<{ audit_logs: AuditLog[] }>("/admin/audit-logs?limit=50")
      .then((res) => setAuditLogs(res.audit_logs || []))
      .catch((err) => console.error("Failed to load audit logs", err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchAuditLogs();
  }, [refreshTrigger]);

  return (
    <div className="space-y-4 animate-in fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-black">Audit Trail</h2>
          <p className="text-xs text-muted">Immutable log of all administrative and moderation actions</p>
        </div>
        <button
          onClick={fetchAuditLogs}
          className="px-3 py-1.5 rounded-xl border border-border text-xs font-semibold hover:bg-subtle flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12 text-brand">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : (
        <div className="border border-border rounded-2xl overflow-hidden bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm font-mono text-xs">
              <thead className="bg-subtle/60 border-b border-border text-[11px] uppercase tracking-wider text-muted font-bold">
                <tr>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Target</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-subtle/40 transition-colors">
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-subtle font-bold text-foreground">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-foreground font-semibold">
                      {log.actor_username || "system"}
                    </td>
                    <td className="py-3 px-4 text-muted">
                      {log.target_type}:{log.target_id.slice(0, 8)}
                    </td>
                    <td className="py-3 px-4 text-muted font-sans line-clamp-1">{log.reason}</td>
                    <td className="py-3 px-4 text-muted whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
