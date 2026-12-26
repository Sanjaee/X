"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Settings,
  Heart,
  Repeat2,
  UserPlus,
  MessageCircle,
  Mail,
  UserCheck,
  CheckCheck,
  Check,
  Bell,
  Sparkles,
  MoreHorizontal,
  Quote,
  XCircle,
  AtSign,
} from "lucide-react";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { NotificationListSkeleton } from "@/components/skeletons/OtherSkeletons";
import { MobileDrawer } from "@/components/layout/MobileDrawer";
import { AuthModal } from "@/components/auth/AuthModal";
import { UserNameWithRole } from "@/components/ui/UserNameWithRole";
import { Notification, FollowRequest } from "@/types";
import { apiRequest } from "@/lib/api";
import { cn, formatRelativeTime } from "@/lib/utils";
import { useRealtime } from "@/lib/useRealtime";
import { useCurrentUser } from "@/lib/useCurrentUser";

function NotifAvatar({
  src,
  name,
  className,
}: {
  src?: string | null;
  name?: string | null;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name || "Avatar"}
        onError={() => setFailed(true)}
        className={cn(
          "rounded-full object-cover border border-white/[0.1] shrink-0",
          className
        )}
      />
    );
  }

  return (
    <div
      className={cn(
        "rounded-full bg-[#1d1f23] border border-white/[0.1] text-foreground font-bold flex items-center justify-center shrink-0 select-none uppercase",
        className
      )}
    >
      {(name || "?").trim().charAt(0) || "?"}
    </div>
  );
}

function renderNotifHeadline(type: string, actorLink: React.ReactNode) {
  switch (type) {
    case "reply":
      return (
        <>
          <span className="text-muted">New reply from</span> {actorLink}
        </>
      );
    case "like":
      return (
        <>
          {actorLink} <span className="text-muted">liked your post</span>
        </>
      );
    case "repost":
      return (
        <>
          {actorLink} <span className="text-muted">reposted your post</span>
        </>
      );
    case "quote":
      return (
        <>
          {actorLink} <span className="text-muted">quoted your post</span>
        </>
      );
    case "mention":
      return (
        <>
          {actorLink} <span className="text-muted">mentioned you</span>
        </>
      );
    case "follow":
      return (
        <>
          {actorLink} <span className="text-muted">started following you</span>
        </>
      );
    case "follow_request":
      return (
        <>
          {actorLink} <span className="text-muted">wants to follow you</span>
        </>
      );
    case "follow_accept":
      return (
        <>
          {actorLink}{" "}
          <span className="text-muted">accepted your follow request</span>
        </>
      );
    case "post":
      return (
        <>
          <span className="text-muted">New post from</span> {actorLink}
        </>
      );
    case "manual_payment_submitted":
      return (
        <>
          {actorLink}{" "}
          <span className="text-muted">
            submitted a payment proof for review
          </span>
        </>
      );
    case "manual_payment_approved":
      return (
        <>
          <span className="text-muted">Payment approved by</span> {actorLink}{" "}
          <span className="text-muted">— membership active</span>
        </>
      );
    case "manual_payment_rejected":
      return (
        <>
          <span className="text-muted">Payment proof declined by</span>{" "}
          {actorLink}
        </>
      );
    default:
      return (
        <>
          <span className="text-muted">Recent update from</span> {actorLink}
        </>
      );
  }
}

export default function NotificationsPage() {
  const { currentUser, updateUser: setCurrentUser } = useCurrentUser();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [followRequests, setFollowRequests] = useState<FollowRequest[]>([]);
  const [requestStates, setRequestStates] = useState<Record<string, "accepted" | "rejected">>({});
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"all" | "mentions">("all");
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { setUnreadNotifCount } = useRealtime();

  const fetchNotifs = useCallback(() => {
    return apiRequest<{ notifications: Notification[] }>("/notifications?limit=50")
      .then((res) => {
        setNotifications(res.notifications || []);
      })
      .catch(() => {});
  }, []);

  const fetchFollowRequests = useCallback(() => {
    return apiRequest<{ requests: FollowRequest[] }>("/follow-requests")
      .then((res) => {
        setFollowRequests(res.requests || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    Promise.all([fetchNotifs(), fetchFollowRequests()]).finally(() => setLoading(false));

    // Automatically mark as read on visit
    apiRequest("/notifications/read", { method: "PATCH" })
      .then(() => setUnreadNotifCount(0))
      .catch(() => {});

    // Listen for live incoming notifications
    const handleNewNotif = () => {
      fetchNotifs();
      fetchFollowRequests();
    };

    window.addEventListener("x_new_notification", handleNewNotif);
    return () => {
      window.removeEventListener("x_new_notification", handleNewNotif);
    };
  }, [setUnreadNotifCount, fetchNotifs, fetchFollowRequests]);

  const handleMarkAllRead = async () => {
    try {
      await apiRequest("/notifications/read", { method: "PATCH" });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadNotifCount(0);
    } catch (e) {
      console.error("Failed to mark all as read", e);
    }
  };

  const handleRespondFollowRequest = async (n: Notification, action: "accept" | "reject") => {
    // Optimistic state
    setRequestStates((prev) => ({ ...prev, [n.id]: action === "accept" ? "accepted" : "rejected" }));

    try {
      // 1. Try by entity_id (the follow_request UUID)
      if (n.entity_id) {
        await apiRequest(`/follow-requests/${n.entity_id}/respond`, {
          method: "POST",
          body: JSON.stringify({ action }),
        });
      } else if (n.actor?.username) {
        // 2. Fallback to responding by username
        await apiRequest(`/users/${n.actor.username}/follow-request/respond`, {
          method: "POST",
          body: JSON.stringify({ action }),
        });
      }
      fetchFollowRequests();
    } catch (e) {
      console.error("Failed to respond to follow request", e);
    }
  };

  const getIconForType = (type: string) => {
    switch (type) {
      case "like":
        return <Heart className="w-5 h-5 fill-rose-500 text-rose-500" />;
      case "repost":
        return <Repeat2 className="w-5 h-5 text-emerald-500" />;
      case "follow":
        return <UserPlus className="w-5 h-5 text-brand" />;
      case "follow_request":
        return <UserCheck className="w-5 h-5 text-amber-500" />;
      case "follow_accept":
        return <UserCheck className="w-5 h-5 fill-emerald-500 text-emerald-500" />;
      case "dm":
        return <Mail className="w-5 h-5 fill-blue-400 text-blue-400" />;
      case "reply":
        return <MessageCircle className="w-5 h-5 fill-brand text-brand" />;
      case "mention":
        return <AtSign className="w-5 h-5 text-brand" />;
      case "quote":
        return <Quote className="w-5 h-5 text-violet-400" />;
      case "post":
        return <Bell className="w-5 h-5 fill-[#1d9bf0] text-[#1d9bf0]" />;
      case "manual_payment_submitted":
        return <Sparkles className="w-5 h-5 fill-amber-400 text-amber-400" />;
      case "manual_payment_approved":
        return <Check className="w-5 h-5 text-emerald-500" />;
      case "manual_payment_rejected":
        return <XCircle className="w-5 h-5 text-red-500" />;
      default:
        return <Sparkles className="w-5 h-5 fill-purple-400 text-purple-400" />;
    }
  };

  const filteredNotifications = React.useMemo(() => {
    const seen = new Set<string>();
    return notifications.filter((n) => {
      // Direct messages are dedicated to the Messages tab and badge
      if (n.type === "dm") return false;

      if (activeTab === "mentions") {
        if (n.type !== "mention" && n.type !== "reply" && n.type !== "quote") return false;
      }

      // Deduplicate notifications with identical signature (actor, type, target) within notification stream
      const actorKey = n.actor_id || n.actor?.id || n.actor?.username || "";
      const targetKey = n.post_id || n.entity_id || n.id;
      const signature = `${actorKey}:${n.type}:${targetKey}`;
      if (seen.has(signature)) {
        return false;
      }
      seen.add(signature);
      return true;
    });
  }, [notifications, activeTab]);

  return (
    <>
      <main className="w-full sm:w-[600px] border-r border-border min-h-screen flex flex-col pb-24 sm:pb-0">
          {/* Header */}
          <header className="sticky top-0 bg-background/85 backdrop-blur-md border-b border-border z-20 flex flex-col">
            <div className="relative flex items-center justify-between px-4 h-[53px]">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="Open menu"
                  className="sm:hidden rounded-full flex items-center justify-center shrink-0"
                >
                  <NotifAvatar
                    src={currentUser?.avatar_url}
                    name={currentUser?.display_name || currentUser?.username || "X"}
                    className="w-8 h-8 text-xs"
                  />
                </button>
                <h1 className="hidden sm:block font-extrabold text-[20px]">Notifications</h1>
              </div>

              <h1 className="sm:hidden absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 font-bold text-[17px] tracking-tight text-foreground pointer-events-none">
                Notifications
              </h1>

              <div className="flex items-center gap-1">
                {currentUser && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    title="Mark all as read"
                    className="p-2 hover:bg-subtle rounded-full text-muted hover:text-foreground transition-colors"
                  >
                    <CheckCheck className="w-5 h-5" />
                  </button>
                )}
                <button
                  type="button"
                  className="p-2 hover:bg-subtle rounded-full text-foreground transition-colors"
                  title="Settings"
                >
                  <Settings className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Tabs: All & Mentions */}
            <div className="flex w-full h-[48px] sm:h-[53px]">
              {[
                { id: "all", label: "All" },
                { id: "mentions", label: "Mentions" },
              ].map((tab) => (
                <button
                  type="button"
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as "all" | "mentions")}
                  className="flex-1 flex justify-center items-center sm:hover:bg-subtle focus:outline-none transition-colors relative text-[15px]"
                >
                  <span
                    className={cn(
                      "font-bold py-3 relative",
                      activeTab === tab.id ? "text-foreground" : "text-muted"
                    )}
                  >
                    {tab.label}
                  </span>
                  {activeTab === tab.id && (
                    <div className="absolute bottom-0 inset-x-0 sm:inset-x-auto sm:w-16 h-[2.5px] sm:h-[3px] bg-foreground rounded-full" />
                  )}
                </button>
              ))}
            </div>
          </header>

          {/* Notifications List */}
          <div className="flex-1 flex flex-col">
            {/* Pending Follow Requests Banner */}
            {followRequests.length > 0 && (
              <div className="p-4 border-b border-border bg-subtle/20 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-amber-500/15 flex items-center justify-center text-amber-500 shrink-0">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-[15px] leading-5 text-foreground">Follow requests</h4>
                    <p className="text-[13px] text-muted">
                      {followRequests.length} pending {followRequests.length === 1 ? "request" : "requests"}
                    </p>
                  </div>
                </div>
                <div className="flex -space-x-2 overflow-hidden">
                  {followRequests.slice(0, 3).map((fr) => (
                    <NotifAvatar
                      key={fr.id}
                      src={fr.requester?.avatar_url}
                      name={fr.requester?.display_name || fr.requester?.username}
                      className="h-7 w-7 text-[11px] ring-2 ring-background border-0"
                    />
                  ))}
                </div>
              </div>
            )}

            {loading ? (
              <NotificationListSkeleton count={6} />
            ) : !currentUser ? (
              <div className="text-center py-16 px-6">
                <h3 className="font-bold text-[22px] mb-2">Join to see notifications</h3>
                <p className="text-muted text-[15px] max-w-sm mx-auto mb-6">
                  Sign in to view likes, replies, mentions, and follows from people you know.
                </p>
                <button
                  onClick={() => setAuthModalOpen(true)}
                  className="bg-[#eff3f4] hover:bg-[#d7dbdc] text-[#0f1419] font-bold py-2.5 px-6 rounded-full text-[15px] transition-colors"
                >
                  Sign in
                </button>
              </div>
            ) : filteredNotifications.length === 0 ? (
              <div className="text-center py-16 px-6">
                <h3 className="font-bold text-[22px] mb-2">Nothing to see here — yet</h3>
                <p className="text-muted text-[15px] max-w-sm mx-auto">
                  {activeTab === "mentions"
                    ? "Conversations, replies, and mentions will appear here."
                    : "From likes to reposts and a whole lot more, this is where all the action about your posts and account will happen."}
                </p>
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-border">
                {filteredNotifications.map((n) => {
                  const notifType = n.type as string;
                  const isPostNotif =
                    notifType === "post" ||
                    ![
                      "like",
                      "repost",
                      "reply",
                      "quote",
                      "mention",
                      "follow",
                      "follow_request",
                      "follow_accept",
                      "dm",
                      "manual_payment_submitted",
                      "manual_payment_approved",
                      "manual_payment_rejected",
                    ].includes(
                      notifType
                    );
                  const postMedia = n.post?.media?.[0]?.url;
                  const isConversational =
                    notifType === "reply" ||
                    notifType === "quote" ||
                    notifType === "mention";
                  const actorLink = (
                    <Link
                      href={`/${n.actor?.username || "user"}`}
                      onClick={(e) => e.stopPropagation()}
                      className="font-bold hover:underline inline-flex items-center text-foreground"
                    >
                      <UserNameWithRole
                        displayName={
                          n.actor?.display_name || n.actor?.username || "User"
                        }
                        role={n.actor?.role}
                        nameStyle={n.actor?.name_style}
                      />
                    </Link>
                  );

                  return (
                    <div
                      key={n.id}
                      className={cn(
                        "flex gap-3 px-4 py-3.5 hover:bg-subtle/30 transition-colors cursor-pointer",
                        !n.is_read && "bg-brand/[0.03]"
                      )}
                    >
                      {/* Left Icon (Bell, Sparkles, Heart, Repost, etc.) */}
                      <div className="shrink-0 pt-0.5 w-7 flex justify-end">
                        {getIconForType(isPostNotif ? "post" : notifType)}
                      </div>

                      {/* Content Area */}
                      <div className="flex-1 min-w-0">
                        {/* Top Row: Avatar + More button */}
                        <div className="flex items-center justify-between mb-1.5">
                          <Link
                            href={`/${n.actor?.username || "user"}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-block rounded-full group"
                          >
                            <NotifAvatar
                              src={n.actor?.avatar_url}
                              name={n.actor?.display_name || n.actor?.username}
                              className="w-8 h-8 text-xs group-hover:opacity-90"
                            />
                          </Link>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                            }}
                            className="p-1 rounded-full text-muted hover:text-foreground hover:bg-subtle transition-colors"
                            title="More"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Title text / Header line */}
                        <div className="text-[14px] leading-5 text-foreground">
                          <div className="flex flex-wrap items-center gap-1">
                            {renderNotifHeadline(
                              isPostNotif ? "post" : notifType,
                              actorLink
                            )}
                            {n.created_at && (
                              <>
                                <span className="text-muted">·</span>
                                <span className="text-muted text-[13px]">
                                  {formatRelativeTime(n.created_at)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Follow Request Action Buttons */}
                        {n.type === "follow_request" && (
                          <div className="flex items-center gap-2 mt-2.5">
                            {requestStates[n.id] === "accepted" ? (
                              <span className="text-emerald-500 font-bold text-[13px] flex items-center gap-1.5 bg-emerald-500/10 px-3.5 py-1.5 rounded-full">
                                <Check className="w-4 h-4" /> Request accepted
                              </span>
                            ) : requestStates[n.id] === "rejected" ? (
                              <span className="text-muted font-bold text-[13px] bg-subtle px-3.5 py-1.5 rounded-full">
                                Request declined
                              </span>
                            ) : (
                              <>
                                <button
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleRespondFollowRequest(n, "accept");
                                  }}
                                  className="bg-foreground text-background hover:opacity-90 font-bold px-4 py-1.5 rounded-full text-[13px] transition-all shadow-sm active:scale-95 cursor-pointer"
                                >
                                  Accept
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleRespondFollowRequest(n, "reject");
                                  }}
                                  className="border border-border hover:bg-subtle text-foreground font-bold px-4 py-1.5 rounded-full text-[13px] transition-all active:scale-95 cursor-pointer"
                                >
                                  Decline
                                </button>
                              </>
                            )}
                          </div>
                        )}

                        {/* Direct Message Link */}
                        {n.type === "dm" && (
                          <div className="mt-1.5">
                            <Link
                              href={n.entity_id ? `/messages/${n.entity_id}` : "/messages"}
                              className="inline-flex items-center gap-1 text-[13px] text-brand hover:underline font-semibold"
                            >
                              Open message →
                            </Link>
                          </div>
                        )}

                        {/* Owner Link to Role Purchase Queue */}
                        {notifType === "manual_payment_submitted" && (
                          <div className="mt-1.5">
                            <Link
                              href="/admin/manual-payments"
                              className="inline-flex items-center gap-1.5 text-[13px] text-amber-400 hover:underline font-bold"
                            >
                              Review in Role Purchase Queue →
                            </Link>
                          </div>
                        )}

                        {/* Post snippet or content with thumbnail (like in screenshot) */}
                        {(n.post || n.post_id) && (
                          <Link
                            href={`/${n.actor?.username || "i"}/status/${n.post_id || n.post?.id}`}
                            className="block mt-1.5 group/post"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1 min-w-0">
                                <p
                                  className={cn(
                                    "text-[14px] line-clamp-3 leading-snug group-hover/post:text-foreground transition-colors",
                                    isConversational
                                      ? "text-foreground/95"
                                      : "text-muted"
                                  )}
                                >
                                  {n.post?.content || "View post →"}
                                </p>
                              </div>
                              {postMedia && (
                                <div className="w-14 h-14 shrink-0 rounded-xl overflow-hidden border border-border bg-subtle">
                                  <img
                                    src={postMedia}
                                    alt="Media preview"
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              )}
                            </div>
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>

        <RightSidebar
          currentUser={currentUser}
          onOpenAuth={() => setAuthModalOpen(true)}
        />

        {/* Mobile Navigation Drawer */}
        <MobileDrawer
          isOpen={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          currentUser={currentUser}
          onOpenAuth={() => setAuthModalOpen(true)}
          onLogout={() => {
            setCurrentUser(null);
            setNotifications([]);
          }}
        />

        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={(u) => setCurrentUser(u)}
        />
    </>
  );
}
