"use client";

import React, { useMemo, useState } from "react";
import {
  type ColumnDef,
  type SortingState,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Flag,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { adminKeys, fetchAdminPosts } from "@/lib/admin-queries";
import { useAdminContext } from "@/components/admin/AdminContext";
import type { Post } from "@/types";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { AdminTableSkeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function SortIcon({ sorted }: { sorted: false | "asc" | "desc" }) {
  if (sorted === "asc") return <ArrowUp className="h-3.5 w-3.5 text-[#F7931A]" />;
  if (sorted === "desc") return <ArrowDown className="h-3.5 w-3.5 text-[#F7931A]" />;
  return <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />;
}

export default function AdminPostsPage() {
  const queryClient = useQueryClient();
  const { showStatus } = useAdminContext();
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [modFilter, setModFilter] = useState<"all" | "normal" | "flagged" | "hidden" | "removed">(
    "all"
  );
  const [sorting, setSorting] = useState<SortingState>([]);

  const [moderateTarget, setModerateTarget] = useState<Post | null>(null);
  const [moderateStatus, setModerateStatus] = useState<"normal" | "flagged" | "hidden">("hidden");
  const [moderateReason, setModerateReason] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Post | null>(null);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: adminKeys.posts(searchQuery, modFilter),
    queryFn: () => fetchAdminPosts(searchQuery, modFilter),
    placeholderData: keepPreviousData,
    staleTime: 20_000,
  });

  const moderateMutation = useMutation({
    mutationFn: (payload: { postId: string; status: string; reason: string }) =>
      apiRequest(`/admin/posts/${payload.postId}/moderation`, {
        method: "PATCH",
        body: JSON.stringify({
          moderation_status: payload.status,
          reason: payload.reason || "Manual administrative review",
        }),
      }),
    onSuccess: (_, vars) => {
      showStatus("success", `Post moderation status set to ${vars.status}`);
      setModerateTarget(null);
      setModerateReason("");
      void queryClient.invalidateQueries({ queryKey: ["admin", "posts"] });
      void queryClient.invalidateQueries({ queryKey: adminKeys.overview() });
    },
    onError: (err: any) => {
      showStatus("error", err?.message || "Failed to update post moderation");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (postId: string) =>
      apiRequest(`/admin/posts/${postId}`, {
        method: "DELETE",
        body: JSON.stringify({ reason: "Severe platform terms violation" }),
      }),
    onSuccess: () => {
      showStatus("success", "Post removed by administrator");
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "posts"] });
      void queryClient.invalidateQueries({ queryKey: adminKeys.overview() });
    },
    onError: (err: any) => {
      showStatus("error", err?.message || "Failed to delete post");
    },
  });

  const columns = useMemo<ColumnDef<Post>[]>(
    () => [
      {
        id: "author",
        accessorFn: (p) => p.author?.username || "",
        header: "Author",
        cell: ({ row }) => {
          const p = row.original;
          const initial = (p.author?.display_name || p.author?.username || "U")
            .trim()
            .charAt(0)
            .toUpperCase();
          return (
            <div className="flex items-center gap-2.5 min-w-[160px]">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-subtle text-[11px] font-semibold text-foreground overflow-hidden">
                {p.author?.avatar_url ? (
                  <img
                    src={p.author.avatar_url}
                    alt={p.author.username}
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                ) : (
                  initial
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-foreground truncate">
                  @{p.author?.username || "user"}
                </div>
                <div className="text-[11px] text-muted truncate">
                  {p.author?.display_name || "—"}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "content",
        header: "Content",
        cell: ({ row }) => (
          <p className="max-w-md line-clamp-2 text-xs text-foreground whitespace-pre-wrap">
            {row.original.content || "(Media post)"}
          </p>
        ),
      },
      {
        id: "moderation_status",
        accessorFn: (p) => p.moderation_status || "normal",
        header: "Status",
        cell: ({ row }) => (
          <StatusBadge status={row.original.moderation_status || "normal"} />
        ),
      },
      {
        accessorKey: "created_at",
        header: "Created",
        cell: ({ row }) => (
          <span className="text-xs font-mono text-muted whitespace-nowrap">
            {new Date(row.original.created_at).toLocaleDateString()}
          </span>
        ),
      },
      {
        id: "actions",
        enableSorting: false,
        header: () => <div className="text-right">Actions</div>,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="flex items-center justify-end gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setModerateTarget(p);
                  setModerateStatus((p.moderation_status as any) || "hidden");
                  setModerateReason("");
                }}
              >
                <Flag className="h-3.5 w-3.5 text-amber-400" />
                <span>Moderate</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="text-red-400 hover:text-red-300"
                title="Delete post"
                onClick={() => setDeleteTarget(p)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          );
        },
      },
    ],
    []
  );

  const posts = data?.posts || [];
  const table = useReactTable({
    data: posts,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Post Moderation</h1>
          <p className="text-xs text-muted mt-0.5">
            Review timeline posts, update moderation state, or remove policy violations.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </Button>
      </div>

      <Card>
        <CardHeader className="border-b border-border/80 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle>Content Queue</CardTitle>
              <CardDescription>{data?.total ?? posts.length} matching posts</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="h-3.5 w-3.5 absolute left-3 top-2.5 text-muted pointer-events-none" />
                <Input
                  placeholder="Search content or author..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setSearchQuery(searchInput.trim());
                  }}
                  className="pl-8"
                />
              </div>
              <Select
                value={modFilter}
                onChange={(e) => setModFilter(e.target.value as any)}
              >
                <option value="all">All Status</option>
                <option value="normal">Normal</option>
                <option value="flagged">Flagged</option>
                <option value="hidden">Hidden</option>
                <option value="removed">Removed</option>
              </Select>
              <Button
                type="button"
                variant="primary"
                size="default"
                onClick={() => setSearchQuery(searchInput.trim())}
              >
                Filter
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <AdminTableSkeleton rows={6} cols={5} />
          ) : table.getRowModel().rows.length === 0 ? (
            <div className="py-14 text-center text-sm text-muted">
              No posts found for this filter.
            </div>
          ) : (
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id} className="hover:bg-transparent">
                    {hg.headers.map((header) => {
                      const canSort = header.column.getCanSort();
                      return (
                        <TableHead key={header.id}>
                          {header.isPlaceholder ? null : canSort ? (
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer"
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              <SortIcon sorted={header.column.getIsSorted()} />
                            </button>
                          ) : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </TableHead>
                      );
                    })}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Moderate Dialog */}
      <Dialog
        open={Boolean(moderateTarget)}
        onClose={() => !moderateMutation.isPending && setModerateTarget(null)}
        maxWidthClass="max-w-md"
        closeDisabled={moderateMutation.isPending}
      >
        <DialogHeader
          title="Moderate Post"
          description={`Post by @${moderateTarget?.author?.username || "user"}`}
          icon={<Flag className="h-4 w-4 text-amber-400" />}
          onClose={() => setModerateTarget(null)}
        />
        <DialogContent className="space-y-4">
          <div className="rounded-lg border border-border bg-background/60 p-3 text-xs text-muted line-clamp-3">
            {moderateTarget?.content || "(Media post)"}
          </div>
          <div>
            <Label htmlFor="mod-status">Moderation Status</Label>
            <Select
              id="mod-status"
              value={moderateStatus}
              onChange={(e) => setModerateStatus(e.target.value as any)}
              className="w-full"
            >
              <option value="normal">Normal (Publicly Visible)</option>
              <option value="flagged">Flagged (Marked for review)</option>
              <option value="hidden">Hidden (Invisible in feed)</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="mod-reason">Justification Reason</Label>
            <Textarea
              id="mod-reason"
              rows={3}
              placeholder="Explain reason for audit trail..."
              value={moderateReason}
              onChange={(e) => setModerateReason(e.target.value)}
            />
          </div>
        </DialogContent>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setModerateTarget(null)}
            disabled={moderateMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={moderateMutation.isPending}
            onClick={() => {
              if (!moderateTarget) return;
              moderateMutation.mutate({
                postId: moderateTarget.id,
                status: moderateStatus,
                reason: moderateReason,
              });
            }}
          >
            {moderateMutation.isPending ? "Saving..." : "Save Status"}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Delete Confirm */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        isPending={deleteMutation.isPending}
        title="Delete post?"
        description="Are you sure you want to delete this post administratively? This action cannot be undone."
        confirmText="Delete Post"
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
