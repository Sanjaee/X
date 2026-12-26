"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Cpu,
  Database,
  Flag,
  HardDrive,
  Radio,
  TrendingUp,
  Users,
} from "lucide-react";
import { adminKeys, fetchAdminOverview, formatBytes } from "@/lib/admin-queries";
import { useAdminContext } from "@/components/admin/AdminContext";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  const [activeTab, setActiveTab] = useState("audit");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab && TAB_REDIRECT_MAP[tab]) {
      router.replace(TAB_REDIRECT_MAP[tab]);
    }
  }, [router]);

  const { data: overview, isLoading } = useQuery({
    queryKey: adminKeys.overview(),
    queryFn: fetchAdminOverview,
    staleTime: 10_000,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  if (isLoading && !overview) {
    return (
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-36 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
    );
  }

  const db = overview?.system_health.database;
  const redis = overview?.system_health.redis;
  const mq = overview?.system_health.rabbitmq;
  const rt = overview?.system_health.runtime;
  const recentAudit = overview?.recent_audit_logs || [];
  const recentSecurity = overview?.recent_security_events || [];

  return (
    <div className="flex flex-col gap-6">
      {/* Official shadcn dashboard-01 SectionCards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="bg-gradient-to-t from-primary/5 to-card shadow-xs">
          <CardHeader className="relative pb-2">
            <CardDescription>Total Users</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(overview?.total_users || 0)}
            </CardTitle>
            <div className="absolute right-6 top-6">
              <Badge variant="outline" className="gap-1 font-normal">
                <TrendingUp className="h-3 w-3" />+{overview?.new_users_today || 0} today
              </Badge>
            </div>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1 text-sm pt-2">
            <div className="flex items-center gap-1.5 font-medium">
              Registered accounts <Users className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            <div className="text-xs text-muted-foreground">Synced across PostgreSQL</div>
          </CardFooter>
        </Card>

        <Card className="bg-gradient-to-t from-primary/5 to-card shadow-xs">
          <CardHeader className="relative pb-2">
            <CardDescription>Active Users (24h)</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(overview?.active_users_24h || 0)}
            </CardTitle>
            <div className="absolute right-6 top-6">
              <AdminStatusBadge status="active" label="Live" />
            </div>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1 text-sm pt-2">
            <div className="flex items-center gap-1.5 font-medium">
              Rolling 24h window <Activity className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            <div className="text-xs text-muted-foreground">Authenticated active sessions</div>
          </CardFooter>
        </Card>

        <Card className="bg-gradient-to-t from-primary/5 to-card shadow-xs">
          <CardHeader className="relative pb-2">
            <CardDescription>Total Posts</CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatNumber(overview?.total_posts || 0)}
            </CardTitle>
            <div className="absolute right-6 top-6">
              <Badge variant="outline" className="gap-1 font-normal">
                +{overview?.posts_today || 0} today
              </Badge>
            </div>
          </CardHeader>
          <CardFooter className="flex-col items-start gap-1 text-sm pt-2">
            <div className="font-medium">
              {formatNumber(overview?.total_media_count || 0)} media attachments
            </div>
            <div className="text-xs text-muted-foreground">
              {formatBytes(overview?.estimated_storage_bytes)} estimated storage
            </div>
          </CardFooter>
        </Card>

        <Link href="/admin/posts" className="block">
          <Card className="bg-gradient-to-t from-primary/5 to-card shadow-xs h-full transition-colors hover:bg-muted/30">
            <CardHeader className="relative pb-2">
              <CardDescription>Flagged Content</CardDescription>
              <CardTitle className="text-2xl font-semibold tabular-nums">
                {formatNumber(overview?.flagged_posts_count || 0)}
              </CardTitle>
              <div className="absolute right-6 top-6">
                <AdminStatusBadge
                  status={(overview?.flagged_posts_count || 0) > 0 ? "pending" : "active"}
                  label={(overview?.flagged_posts_count || 0) > 0 ? "Review" : "Clean"}
                />
              </div>
            </CardHeader>
            <CardFooter className="flex-col items-start gap-1 text-sm pt-2">
              <div className="flex items-center gap-1.5 font-medium">
                {pendingManualCount} pending role requests{" "}
                <Flag className="h-3.5 w-3.5 text-muted-foreground" />
              </div>
              <div className="text-xs text-muted-foreground">Moderation & purchase queue</div>
            </CardFooter>
          </Card>
        </Link>
      </div>

      {/* Official shadcn dashboard-01 Tabbed Data Table */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full flex flex-col gap-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <TabsList>
            <TabsTrigger value="audit" className="gap-1.5">
              Recent Audit
              <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-normal">
                {recentAudit.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="infra" className="gap-1.5">
              Infrastructure
              <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-normal">
                4
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="security" className="gap-1.5">
              Security Events
              <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-normal">
                {recentSecurity.length}
              </Badge>
            </TabsTrigger>
          </TabsList>

          <Link
            href={
              activeTab === "infra"
                ? "/admin/infrastructure"
                : activeTab === "security"
                ? "/admin/security"
                : "/admin/audit"
            }
            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            View all →
          </Link>
        </div>

        <TabsContent value="audit" className="m-0">
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead>Action</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="text-right">Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentAudit.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                      No recent audit activity.
                    </TableCell>
                  </TableRow>
                ) : (
                  recentAudit.slice(0, 8).map((log) => (
                    <TableRow key={log.id}>
                      <TableCell>
                        <Badge variant="outline" className="font-mono text-xs font-normal">
                          {log.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-medium">
                        {log.actor_username || "system"}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {log.target_type}:{log.target_id.slice(0, 8)}
                      </TableCell>
                      <TableCell className="text-muted-foreground max-w-xs truncate">
                        {log.reason || "—"}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs text-muted-foreground whitespace-nowrap">
                        {new Date(log.created_at).toLocaleTimeString()}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="infra" className="m-0">
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead>Service</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Latency</TableHead>
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <Database className="h-4 w-4 text-muted-foreground" />
                      PostgreSQL
                    </div>
                  </TableCell>
                  <TableCell>
                    <AdminStatusBadge status={db?.status || "healthy"} />
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {db ? `${db.ping_ms.toFixed(2)} ms` : "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs font-mono">
                    Pool {db?.in_use_connections ?? 0}/{db?.open_connections ?? 0} in-use
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <HardDrive className="h-4 w-4 text-muted-foreground" />
                      Redis 7
                    </div>
                  </TableCell>
                  <TableCell>
                    <AdminStatusBadge status={redis?.status || "healthy"} />
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {redis ? `${redis.ping_ms.toFixed(2)} ms` : "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs font-mono">
                    Memory {redis?.used_memory_human || "Active"}
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <Radio className="h-4 w-4 text-muted-foreground" />
                      RabbitMQ
                    </div>
                  </TableCell>
                  <TableCell>
                    <AdminStatusBadge status={mq?.status || "healthy"} />
                  </TableCell>
                  <TableCell className="font-mono text-xs">—</TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {mq?.message || "Event bus operational"}
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <Cpu className="h-4 w-4 text-muted-foreground" />
                      Go Runtime
                    </div>
                  </TableCell>
                  <TableCell>
                    <AdminStatusBadge status="healthy" label="v1.24" />
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {rt?.goroutines ?? 0} goroutines
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs font-mono">
                    Heap {formatBytes(rt?.alloc_bytes)}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="security" className="m-0">
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead>Event</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="text-right">Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentSecurity.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                      No recent security events.
                    </TableCell>
                  </TableRow>
                ) : (
                  recentSecurity.slice(0, 8).map((evt) => (
                    <TableRow key={evt.id}>
                      <TableCell>
                        <AdminStatusBadge status="failed" label={evt.action} />
                      </TableCell>
                      <TableCell className="font-medium">
                        {evt.actor_username || "system"}
                      </TableCell>
                      <TableCell className="text-muted-foreground max-w-xs truncate">
                        {evt.reason || "—"}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs text-muted-foreground whitespace-nowrap">
                        {new Date(evt.created_at).toLocaleTimeString()}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
