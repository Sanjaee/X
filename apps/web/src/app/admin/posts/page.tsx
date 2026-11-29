"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Flag, Search, Trash2, X } from "lucide-react";
import { Post } from "@/types";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAdminContext } from "@/components/admin/AdminContext";
import { ConfirmModal } from "@/components/common/ConfirmModal";

export default function AdminPostsPage() {
  const { refreshTrigger, showStatus } = useAdminContext();
  const [adminPosts, setAdminPosts] = useState<Post[]>([]);
  const [postSearch, setPostSearch] = useState("");
  const [postModFilter, setPostModFilter] = useState<"all" | "normal" | "flagged" | "hidden" | "removed">("all");
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [postModerateModal, setPostModerateModal] = useState(false);
  const [moderateStatus, setModerateStatus] = useState<"normal" | "flagged" | "hidden">("hidden");
  const [moderateReason, setModerateReason] = useState("");
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    onConfirm: () => Promise<void> | void;
  }>({ isOpen: false, title: "", description: "", onConfirm: () => {} });

  const fetchPosts = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (postSearch) params.set("query", postSearch);
      if (postModFilter !== "all") params.set("moderation_status", postModFilter);
      params.set("limit", "50");
      const res = await apiRequest<{ posts: Post[]; total: number }>(`/admin/posts?${params.toString()}`);
      setAdminPosts(res.posts || []);
    } catch (err) {
      console.error("Failed to load admin posts", err);
    }
  }, [postSearch, postModFilter]);

  useEffect(() => {
    fetchPosts();
  }, [refreshTrigger, fetchPosts]);

  const handleOpenModeration = (post: Post) => {
    setSelectedPost(post);
    setModerateStatus((post.moderation_status as any) || "hidden");
    setModerateReason("");
    setPostModerateModal(true);
  };

  const handleSaveModeration = async () => {
    if (!selectedPost) return;
    try {
      await apiRequest(`/admin/posts/${selectedPost.id}/moderation`, {
        method: "PATCH",
        body: JSON.stringify({
          moderation_status: moderateStatus,
          reason: moderateReason || "Manual administrative review",
        }),
      });
      showStatus("success", `Post moderation status set to ${moderateStatus}`);
      setPostModerateModal(false);
      fetchPosts();
    } catch (err: any) {
      showStatus("error", err.message || "Failed to update post moderation");
    }
  };

  const handleDeletePostAdmin = (post: Post) => {
    setConfirmDialog({
      isOpen: true,
      title: "Delete post?",
      description: "Are you sure you want to delete this post administratively? This action cannot be undone.",
      onConfirm: async () => {
        try {
          await apiRequest(`/admin/posts/${post.id}`, {
            method: "DELETE",
            body: JSON.stringify({ reason: "Severe platform terms violation" }),
          });
          showStatus("success", "Post successfully removed by administrator");
          fetchPosts();
        } catch (err: any) {
          showStatus("error", err.message || "Failed to delete post");
        } finally {
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        }
      },
    });
  };

  return (
    <div className="space-y-4 animate-in fade-in">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-3 text-muted" />
          <input
            type="text"
            placeholder="Search posts content or author..."
            value={postSearch}
            onChange={(e) => setPostSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && fetchPosts()}
            className="w-full pl-9 pr-4 py-2 bg-subtle border border-border rounded-xl text-sm text-foreground focus:outline-none focus:border-brand"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={postModFilter}
            onChange={(e) => setPostModFilter(e.target.value as any)}
            className="px-3 py-2 bg-subtle border border-border rounded-xl text-sm text-foreground"
          >
            <option value="all">All Moderation Statuses</option>
            <option value="normal">Normal</option>
            <option value="flagged">Flagged</option>
            <option value="hidden">Hidden</option>
            <option value="removed">Removed</option>
          </select>

          <button
            onClick={fetchPosts}
            className="px-4 py-2 bg-brand text-white font-bold rounded-xl text-sm hover:bg-brand/90 transition-colors"
          >
            Apply Filter
          </button>
        </div>
      </div>

      <div className="border border-border rounded-2xl overflow-hidden bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-subtle/60 border-b border-border text-xs uppercase tracking-wider text-muted font-bold">
              <tr>
                <th className="py-3 px-4">Author</th>
                <th className="py-3 px-4">Post Content</th>
                <th className="py-3 px-4">Moderation</th>
                <th className="py-3 px-4">Created</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {adminPosts.map((p) => (
                <tr key={p.id} className="hover:bg-subtle/40 transition-colors">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2">
                      <img
                        src={p.author?.avatar_url || "https://abs.twimg.com/sticky/default_profile_images/default_profile_400x400.png"}
                        alt="avatar"
                        className="w-7 h-7 rounded-full object-cover border border-border"
                      />
                      <div>
                        <span className="font-bold text-foreground text-xs block">@{p.author?.username || "user"}</span>
                        <span className="text-[11px] text-muted">{p.author?.display_name}</span>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 max-w-xs sm:max-w-md">
                    <p className="line-clamp-2 text-xs text-foreground font-normal whitespace-pre-wrap">{p.content}</p>
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={cn(
                        "px-2 py-0.5 rounded-full text-xs font-semibold uppercase",
                        p.moderation_status === "hidden"
                          ? "bg-amber-500/10 text-amber-400"
                          : p.moderation_status === "removed"
                          ? "bg-rose-500/10 text-rose-400"
                          : p.moderation_status === "flagged"
                          ? "bg-purple-500/10 text-purple-400"
                          : "bg-emerald-500/10 text-emerald-400"
                      )}
                    >
                      {p.moderation_status || "normal"}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs text-muted font-mono whitespace-nowrap">
                    {new Date(p.created_at).toLocaleDateString()}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => handleOpenModeration(p)}
                        className="p-1.5 hover:bg-subtle rounded-lg text-xs font-semibold flex items-center gap-1 border border-border"
                      >
                        <Flag className="w-3.5 h-3.5 text-amber-400" />
                        <span>Moderate</span>
                      </button>
                      <button
                        onClick={() => handleDeletePostAdmin(p)}
                        className="p-1.5 hover:bg-subtle rounded-lg text-xs font-semibold flex items-center gap-1 border border-border text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {postModerateModal && selectedPost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md bg-background border border-border rounded-2xl shadow-2xl p-6">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Flag className="w-4 h-4 text-amber-400" />
                <span>Moderate Post</span>
              </h3>
              <button onClick={() => setPostModerateModal(false)} className="p-1 hover:opacity-70">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-4 space-y-4 text-sm">
              <div className="p-3 bg-subtle rounded-xl text-xs text-muted">
                <span className="font-bold text-foreground block mb-1">Post by @{selectedPost.author?.username}:</span>
                <p className="line-clamp-3">{selectedPost.content}</p>
              </div>
              <div>
                <label className="font-bold text-xs block mb-1">Moderation Status</label>
                <select
                  value={moderateStatus}
                  onChange={(e) => setModerateStatus(e.target.value as any)}
                  className="w-full px-3 py-2 bg-subtle border border-border rounded-xl text-sm text-foreground focus:outline-none focus:border-brand"
                >
                  <option value="normal">Normal (Publicly Visible)</option>
                  <option value="flagged">Flagged (Marked for review)</option>
                  <option value="hidden">Hidden (Invisible in feed)</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-xs block mb-1">Justification Reason</label>
                <textarea
                  value={moderateReason}
                  onChange={(e) => setModerateReason(e.target.value)}
                  placeholder="Explain reason for audit log..."
                  rows={3}
                  className="w-full px-3 py-2 bg-subtle border border-border rounded-xl text-sm text-foreground focus:outline-none focus:border-brand resize-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setPostModerateModal(false)} className="px-4 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-subtle">
                  Cancel
                </button>
                <button onClick={handleSaveModeration} className="px-4 py-2 rounded-xl bg-brand text-white text-xs font-bold hover:bg-brand/90">
                  Save Status
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmDialog.onConfirm}
        title={confirmDialog.title}
        description={confirmDialog.description}
        confirmText="Delete"
        variant="destructive"
      />
    </div>
  );
}
