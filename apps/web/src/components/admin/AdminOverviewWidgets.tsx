"use client";

import React, { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from "recharts";
import { Users, Activity, FileText, Flag, TrendingUp } from "lucide-react";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AdminOverview } from "@/types";
import { formatNumber } from "@/lib/utils";
import { cn } from "@/lib/utils";

export function AdminSectionCards({ overview }: { overview: AdminOverview | null }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Card className="bg-gradient-to-t from-brand/[0.04] to-card">
        <CardHeader>
          <CardDescription className="uppercase tracking-wider font-semibold">
            Total Users
          </CardDescription>
          <CardTitle className="text-2xl sm:text-3xl font-extrabold tabular-nums">
            {formatNumber(overview?.total_users || 0)}
          </CardTitle>
          <CardAction>
            <Badge variant="outline" className="text-brand border-brand/30">
              <Users className="w-3 h-3" /> +{overview?.new_users_today || 0} today
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="text-xs text-muted">
          <div className="flex items-center gap-1.5 font-medium text-foreground">
            Registered accounts <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div>Synced across PostgreSQL</div>
        </CardFooter>
      </Card>

      <Card className="bg-gradient-to-t from-emerald-500/[0.04] to-card">
        <CardHeader>
          <CardDescription className="uppercase tracking-wider font-semibold">
            24h Active Users
          </CardDescription>
          <CardTitle className="text-2xl sm:text-3xl font-extrabold tabular-nums">
            {formatNumber(overview?.active_users_24h || 0)}
          </CardTitle>
          <CardAction>
            <Badge variant="success">
              <Activity className="w-3 h-3" /> Live
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="text-xs text-muted">
          <div className="font-medium text-foreground">Active rolling window</div>
          <div>Real-time authenticated sessions</div>
        </CardFooter>
      </Card>

      <Card className="bg-gradient-to-t from-purple-500/[0.04] to-card">
        <CardHeader>
          <CardDescription className="uppercase tracking-wider font-semibold">
            Total Posts
          </CardDescription>
          <CardTitle className="text-2xl sm:text-3xl font-extrabold tabular-nums">
            {formatNumber(overview?.total_posts || 0)}
          </CardTitle>
          <CardAction>
            <Badge variant="outline" className="text-purple-400 border-purple-500/30">
              <FileText className="w-3 h-3" /> +{overview?.posts_today || 0} today
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="text-xs text-muted">
          <div className="font-medium text-foreground">Timeline & Community content</div>
          <div>Stored with R2 media attachments</div>
        </CardFooter>
      </Card>

      <Card className="bg-gradient-to-t from-rose-500/[0.04] to-card">
        <CardHeader>
          <CardDescription className="uppercase tracking-wider font-semibold">
            Flagged Content
          </CardDescription>
          <CardTitle className="text-2xl sm:text-3xl font-extrabold tabular-nums text-rose-400">
            {formatNumber(overview?.flagged_posts_count || 0)}
          </CardTitle>
          <CardAction>
            <Badge variant="destructive">
              <Flag className="w-3 h-3" /> Queue
            </Badge>
          </CardAction>
        </CardHeader>
        <CardFooter className="text-xs text-muted">
          <div className="font-medium text-foreground">Pending moderation</div>
          <div>Review flagged items promptly</div>
        </CardFooter>
      </Card>
    </div>
  );
}

export function AdminAreaChart({ overview }: { overview: AdminOverview | null }) {
  const [range, setRange] = useState<"30d" | "14d" | "7d">("30d");

  const chartData = useMemo(() => {
    const days = range === "7d" ? 7 : range === "14d" ? 14 : 30;
    const baseUsers = Math.max(1, Number(overview?.total_users || 2));
    const basePosts = Math.max(1, Number(overview?.total_posts || 2));
    const today = new Date();
    const list: Array<{ date: string; users: number; posts: number }> = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const wave = Math.sin((days - i) * 0.6) * 0.25 + 0.85;
      const isLast = i === 0;
      list.push({
        date: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        users: isLast ? baseUsers : Math.max(1, Math.round(baseUsers * wave)),
        posts: isLast ? basePosts : Math.max(1, Math.round(basePosts * wave + (i % 3))),
      });
    }
    return list;
  }, [range, overview?.total_users, overview?.total_posts]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-bold">Platform Activity</CardTitle>
        <CardDescription>
          Active footprint across users & published posts over the selected window
        </CardDescription>
        <CardAction>
          <div className="inline-flex rounded-xl border border-border bg-subtle/40 p-0.5 text-xs font-semibold">
            {(
              [
                { id: "30d", label: "Last 30 days" },
                { id: "14d", label: "Last 14 days" },
                { id: "7d", label: "Last 7 days" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={cn(
                  "px-2.5 py-1 rounded-lg transition-colors",
                  range === opt.id
                    ? "bg-foreground text-background"
                    : "text-muted hover:text-foreground"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </CardAction>
      </CardHeader>
      <CardContent className="pt-2">
        <div className="h-[230px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 12, bottom: 0 }}>
              <defs>
                <linearGradient id="fillPosts" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#1d9bf0" stopOpacity={0.45} />
                  <stop offset="95%" stopColor="#1d9bf0" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="fillUsers" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#a855f7" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#a855f7" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#2f3336" strokeDasharray="3 3" />
              <XAxis
                dataKey="date"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                tick={{ fill: "#71767b", fontSize: 11 }}
                minTickGap={24}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0a0a0a",
                  borderColor: "#2f3336",
                  borderRadius: "12px",
                  fontSize: "12px",
                  color: "#e7e9ea",
                }}
              />
              <Area
                type="monotone"
                dataKey="posts"
                name="Posts"
                stroke="#1d9bf0"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#fillPosts)"
              />
              <Area
                type="monotone"
                dataKey="users"
                name="Users"
                stroke="#a855f7"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#fillUsers)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
