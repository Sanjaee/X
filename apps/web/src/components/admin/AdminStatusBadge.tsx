"use client";

import React from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function AdminStatusBadge({
  status,
  label,
  className,
}: {
  status?: string | null;
  label?: string;
  className?: string;
}) {
  const s = (status || "unknown").toLowerCase();
  const text = label ?? s.replace(/_/g, " ");

  let dotClass = "bg-muted-foreground";
  if (["active", "healthy", "approved", "normal", "operational", "done"].includes(s)) {
    dotClass = "bg-emerald-500";
  } else if (["pending", "hidden", "in_process", "in_progress"].includes(s)) {
    dotClass = "bg-amber-500";
  } else if (["flagged", "info", "pending_review"].includes(s)) {
    dotClass = "bg-sky-500";
  } else if (["suspended", "rejected", "removed", "failed", "unhealthy", "degraded"].includes(s)) {
    dotClass = "bg-red-500";
  }

  return (
    <Badge
      variant="outline"
      className={cn(
        "px-1.5 py-0.5 font-normal text-muted-foreground gap-1.5 capitalize whitespace-nowrap",
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", dotClass)} />
      <span>{text}</span>
    </Badge>
  );
}
