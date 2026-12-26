import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap",
  {
    variants: {
      variant: {
        default: "bg-subtle text-muted border-border",
        accent: "bg-[#F7931A]/15 text-[#F7931A] border-[#F7931A]/30",
        secondary: "bg-subtle text-foreground border-border",
        outline: "border-border text-muted bg-transparent",
        success: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
        warning: "bg-amber-500/15 text-amber-400 border-amber-500/30",
        destructive: "bg-red-500/15 text-red-400 border-red-500/30",
        info: "bg-sky-500/15 text-sky-400 border-sky-500/30",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

function StatusBadge({ status, label }: { status?: string | null; label?: string }) {
  const s = (status || "unknown").toLowerCase();
  const text = label ?? s.replace(/_/g, " ");
  if (["active", "healthy", "approved", "normal", "operational"].includes(s)) {
    return (
      <Badge variant="success" className="capitalize">
        {text}
      </Badge>
    );
  }
  if (["flagged", "info", "pending_review"].includes(s)) {
    return (
      <Badge variant="info" className="capitalize">
        {text}
      </Badge>
    );
  }
  if (["pending", "hidden"].includes(s)) {
    return (
      <Badge variant="warning" className="capitalize">
        {text}
      </Badge>
    );
  }
  if (["suspended", "rejected", "removed", "failed", "unhealthy", "degraded"].includes(s)) {
    return (
      <Badge variant="destructive" className="capitalize">
        {text}
      </Badge>
    );
  }
  return (
    <Badge variant="default" className="capitalize">
      {text}
    </Badge>
  );
}

export { Badge, StatusBadge, badgeVariants };
