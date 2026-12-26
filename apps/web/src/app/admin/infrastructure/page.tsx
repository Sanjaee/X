"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Cpu, Database, HardDrive, Radio } from "lucide-react";
import {
  adminKeys,
  fetchAdminOverview,
  formatBytes,
  formatUptime,
} from "@/lib/admin-queries";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";

export default function AdminInfrastructurePage() {
  const { data: overview, isLoading } = useQuery({
    queryKey: adminKeys.overview(),
    queryFn: fetchAdminOverview,
    staleTime: 10_000,
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  if (isLoading && !overview) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-48 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  const db = overview?.system_health.database;
  const redis = overview?.system_health.redis;
  const mq = overview?.system_health.rabbitmq;
  const rt = overview?.system_health.runtime;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Card className="bg-gradient-to-t from-primary/5 to-card shadow-xs">
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
          <div className="flex items-center gap-2.5">
            <Database className="h-4 w-4 text-muted-foreground" />
            <div>
              <CardTitle className="text-base">PostgreSQL</CardTitle>
              <CardDescription>Primary relational store</CardDescription>
            </div>
          </div>
          <AdminStatusBadge status={db?.status || "healthy"} />
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableBody>
              <TableRow>
                <TableCell className="text-muted-foreground">Query Latency</TableCell>
                <TableCell className="text-right font-mono">
                  {db ? `${db.ping_ms.toFixed(2)} ms` : "—"}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="text-muted-foreground">Open Connections</TableCell>
                <TableCell className="text-right font-mono">{db?.open_connections ?? 0}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="text-muted-foreground">In-Use Connections</TableCell>
                <TableCell className="text-right font-mono">
                  {db?.in_use_connections ?? 0}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="text-muted-foreground">Idle Connections</TableCell>
                <TableCell className="text-right font-mono">{db?.idle_connections ?? 0}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="bg-gradient-to-t from-primary/5 to-card shadow-xs">
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
          <div className="flex items-center gap-2.5">
            <HardDrive className="h-4 w-4 text-muted-foreground" />
            <div>
              <CardTitle className="text-base">Redis 7</CardTitle>
              <CardDescription>Session cache & rate limits</CardDescription>
            </div>
          </div>
          <AdminStatusBadge status={redis?.status || "healthy"} />
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableBody>
              <TableRow>
                <TableCell className="text-muted-foreground">Ping Latency</TableCell>
                <TableCell className="text-right font-mono">
                  {redis ? `${redis.ping_ms.toFixed(2)} ms` : "—"}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="text-muted-foreground">Memory Used</TableCell>
                <TableCell className="text-right font-mono">
                  {redis?.used_memory_human || "Active"}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="text-muted-foreground">Eviction Policy</TableCell>
                <TableCell className="text-right font-mono">allkeys-lru</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="bg-gradient-to-t from-primary/5 to-card shadow-xs">
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
          <div className="flex items-center gap-2.5">
            <Radio className="h-4 w-4 text-muted-foreground" />
            <div>
              <CardTitle className="text-base">RabbitMQ</CardTitle>
              <CardDescription>Async event bus & queues</CardDescription>
            </div>
          </div>
          <AdminStatusBadge status={mq?.status || "healthy"} />
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableBody>
              <TableRow>
                <TableCell className="text-muted-foreground">Event Bus</TableCell>
                <TableCell className="text-right">Operational</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="text-muted-foreground">Details</TableCell>
                <TableCell className="text-right text-xs text-muted-foreground">
                  {mq?.message || "Connected"}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="bg-gradient-to-t from-primary/5 to-card shadow-xs">
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-4 w-4 text-muted-foreground" />
            <div>
              <CardTitle className="text-base">Go Runtime</CardTitle>
              <CardDescription>API engine & background workers</CardDescription>
            </div>
          </div>
          <AdminStatusBadge status="healthy" label="v1.24" />
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableBody>
              <TableRow>
                <TableCell className="text-muted-foreground">Goroutines</TableCell>
                <TableCell className="text-right font-mono">{rt?.goroutines ?? 0}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="text-muted-foreground">Heap Allocated</TableCell>
                <TableCell className="text-right font-mono">
                  {formatBytes(rt?.alloc_bytes)}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="text-muted-foreground">Cumulative Alloc</TableCell>
                <TableCell className="text-right font-mono">
                  {formatBytes(rt?.total_alloc_bytes)}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="text-muted-foreground">Sys Memory</TableCell>
                <TableCell className="text-right font-mono">{formatBytes(rt?.sys_bytes)}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="text-muted-foreground">GC Cycles</TableCell>
                <TableCell className="text-right font-mono">{rt?.num_gc ?? 0}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="text-muted-foreground">Uptime</TableCell>
                <TableCell className="text-right font-mono">
                  {formatUptime(rt?.uptime_seconds)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
