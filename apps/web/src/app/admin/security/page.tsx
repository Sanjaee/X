"use client";

import React, { useEffect, useState } from "react";
import { AuditLog } from "@/types";
import { apiRequest } from "@/lib/api";
import { useAdminContext } from "@/components/admin/AdminContext";
import { Loader2 } from "lucide-react";

export default function AdminSecurityPage() {
  const { refreshTrigger } = useAdminContext();
  const [securityEvents, setSecurityEvents] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiRequest<{ security_events: AuditLog[] }>("/admin/security/events?limit=50")
      .then((res) => setSecurityEvents(res.security_events || []))
      .catch((err) => console.error("Failed to load security events", err))
      .finally(() => setLoading(false));
  }, [refreshTrigger]);

  return (
    <div className="space-y-6 animate-in fade-in">
      <div>
        <h2 className="text-lg font-black">Security Threat & Anomaly Monitoring</h2>
        <p className="text-xs text-muted">
          Live detection of unauthorized elevation attempts, authentication anomalies, and sensitive operations
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center py-12 text-brand">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : (
        <div className="border border-border rounded-2xl overflow-hidden bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-subtle/60 border-b border-border text-xs uppercase tracking-wider text-muted font-bold">
                <tr>
                  <th className="py-3 px-4">Event / Action</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Target Entity</th>
                  <th className="py-3 px-4">Justification / Reason</th>
                  <th className="py-3 px-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono text-xs">
                {securityEvents.map((evt) => (
                  <tr key={evt.id} className="hover:bg-subtle/40 transition-colors">
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-400 font-bold">
                        {evt.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-foreground font-semibold">
                      {evt.actor_username || "system"}
                    </td>
                    <td className="py-3 px-4 text-muted">
                      {evt.target_type}:{evt.target_id.slice(0, 8)}
                    </td>
                    <td className="py-3 px-4 text-muted line-clamp-1 font-sans">{evt.reason}</td>
                    <td className="py-3 px-4 text-muted whitespace-nowrap">
                      {new Date(evt.created_at).toLocaleString()}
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
