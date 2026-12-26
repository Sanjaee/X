"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export function Dialog({
  open,
  onClose,
  maxWidthClass = "max-w-lg",
  closeDisabled = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  maxWidthClass?: string;
  closeDisabled?: boolean;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !closeDisabled) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, closeDisabled, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="admin-theme fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      onClick={() => {
        if (!closeDisabled) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "relative w-full rounded-xl border border-border bg-card text-foreground shadow-2xl overflow-hidden flex flex-col max-h-[90vh]",
          maxWidthClass
        )}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}

export function DialogHeader({
  title,
  description,
  onClose,
  icon,
}: {
  title: string;
  description?: string;
  onClose?: () => void;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-border shrink-0">
      <div className="min-w-0">
        <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
          {icon}
          <span className="truncate">{title}</span>
        </h3>
        {description && <p className="text-xs text-muted mt-0.5">{description}</p>}
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="rounded-md p-1 text-muted hover:text-foreground hover:bg-subtle transition-colors cursor-pointer shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function DialogContent({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("px-5 py-4 overflow-y-auto flex-1", className)}>{children}</div>;
}

export function DialogFooter({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-end gap-2 px-5 py-3.5 border-t border-border bg-subtle/40 shrink-0",
        className
      )}
    >
      {children}
    </div>
  );
}

export function AlertDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmText = "Confirm",
  cancelText = "Cancel",
  variant = "destructive",
  isPending = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  variant?: "destructive" | "primary";
  isPending?: boolean;
}) {
  return (
    <Dialog open={open} onClose={onClose} maxWidthClass="max-w-md" closeDisabled={isPending}>
      <DialogHeader title={title} description={description} />
      <DialogFooter>
        <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isPending}>
          {cancelText}
        </Button>
        <Button
          type="button"
          variant={variant === "destructive" ? "destructive" : "primary"}
          size="sm"
          disabled={isPending}
          onClick={() => void onConfirm()}
        >
          {isPending ? "Processing..." : confirmText}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
