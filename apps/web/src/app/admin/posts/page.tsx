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
import { ArrowUpDown, MoreVertical, Search } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { adminKeys, fetchAdminPosts } from "@/lib/admin-queries";
import { useAdminContext } from "@/components/admin/AdminContext";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import type { Post } from "@/types";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

const EMPTY_POSTS: Post[] = [];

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

  const { data, isLoading, isFetching } = useQuery({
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
            <div className="flex items-center gap-3 min-w-[170px]">
              <Avatar className="h-8 w-8">
                <AvatarImage src={p.author?.avatar_url || undefined} alt={p.author?.username} />
                <AvatarFallback className="text-xs">{initial}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="font-medium truncate">@{p.author?.username || "user"}</div>
                <div className="text-xs text-muted-foreground truncate">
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
          <p className="max-w-md line-clamp-2 text-sm whitespace-pre-wrap">
            {row.original.content || "(Media post)"}
          </p>
        ),
      },
      {
        id: "moderation_status",
        accessorFn: (p) => p.moderation_status || "normal",
        header: "Status",
        cell: ({ row }) => (
          <AdminStatusBadge status={row.original.moderation_status || "normal"} />
        ),
      },
      {
        accessorKey: "created_at",
        header: "Created",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground whitespace-nowrap">
            {new Date(row.original.created_at).toLocaleDateString()}
          </span>
        ),
      },
      {
        id: "actions",
        enableSorting: false,
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="flex justify-end">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground">
                    <MoreVertical className="h-4 w-4" />
                    <span className="sr-only">Open menu</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-40">
                  <DropdownMenuItem
                    onClick={() => {
                      setModerateTarget(p);
                      setModerateStatus((p.moderation_status as any) || "hidden");
                      setModerateReason("");
                    }}
                  >
                    Moderate
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-red-500"
                    onClick={() => setDeleteTarget(p)}
                  >
                    Delete Post
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
      },
    ],
    []
  );

  const posts = data?.posts ?? EMPTY_POSTS;
  const table = useReactTable({
    data: posts,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Tabs value={modFilter} onValueChange={(v) => setModFilter(v as any)}>
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="normal">Normal</TabsTrigger>
            <TabsTrigger value="flagged">Flagged</TabsTrigger>
            <TabsTrigger value="hidden">Hidden</TabsTrigger>
            <TabsTrigger value="removed">Removed</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground pointer-events-none" />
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
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSearchQuery(searchInput.trim())}
          >
            Filter
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader className="bg-muted/50">
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id} className="hover:bg-transparent">
                {hg.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.isPlaceholder ? null : header.column.getCanSort() ? (
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        <ArrowUpDown className="h-3.5 w-3.5 opacity-50" />
                      </button>
                    ) : (
                      flexRender(header.column.columnDef.header, header.getContext())
                    )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody className={isFetching && !isLoading ? "opacity-60 transition-opacity" : "transition-opacity"}>
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={i}>
                  <TableCell colSpan={5}>
                    <Skeleton className="h-8 w-full" />
                  </TableCell>
                </TableRow>
              ))
            ) : table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  No posts found for this filter.
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="text-xs text-muted-foreground">
        {data?.total ?? posts.length} matching post(s)
      </div>

      <Dialog open={Boolean(moderateTarget)} onOpenChange={(o) => !o && setModerateTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Moderate Post</DialogTitle>
            <DialogDescription>Post by @{moderateTarget?.author?.username || "user"}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground line-clamp-3">
              {moderateTarget?.content || "(Media post)"}
            </div>
            <div className="space-y-2">
              <Label>Moderation Status</Label>
              <Select
                value={moderateStatus}
                onValueChange={(v) => setModerateStatus(v as any)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="normal">Normal (Publicly Visible)</SelectItem>
                  <SelectItem value="flagged">Flagged (Marked for review)</SelectItem>
                  <SelectItem value="hidden">Hidden (Invisible in feed)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="mod-reason">Justification Reason</Label>
              <Textarea
                id="mod-reason"
                rows={3}
                placeholder="Explain reason for audit trail..."
                value={moderateReason}
                onChange={(e) => setModerateReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setModerateTarget(null)}
              disabled={moderateMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              disabled={moderateMutation.isPending}
              onClick={() =>
                moderateTarget &&
                moderateMutation.mutate({
                  postId: moderateTarget.id,
                  status: moderateStatus,
                  reason: moderateReason,
                })
              }
            >
              {moderateMutation.isPending ? "Saving..." : "Save Status"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete post?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this post administratively? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMutation.isPending}
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
            >
              {deleteMutation.isPending ? "Deleting..." : "Delete Post"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
