"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Link as LinkIcon,
  Mail,
  MoreHorizontal,
  Lock,
  VolumeX,
  Ban,
} from "lucide-react";
import { RightSidebar } from "@/components/layout/RightSidebar";
import { PostCard } from "@/components/feed/PostCard";
import { PostCardSkeleton } from "@/components/skeletons/FeedSkeleton";
import {
  ProfileBodySkeleton,
  PostListSkeleton,
} from "@/components/skeletons/OtherSkeletons";
import { AuthModal } from "@/components/auth/AuthModal";
import { EditProfileModal } from "@/components/profile/EditProfileModal";
import { UserNameWithRole } from "@/components/ui/UserNameWithRole";
import { User, Post, SocialRelationship } from "@/types";
import { apiRequest } from "@/lib/api";
import { formatNumber, cn } from "@/lib/utils";
import { useCurrentUser } from "@/lib/useCurrentUser";

type ProfileTab = "posts" | "replies" | "reposts" | "media" | "likes";

export default function UserProfilePage() {
  const params = useParams();
  const router = useRouter();
  const username = params.username as string;

  const [profileUser, setProfileUser] = useState<User | null>(null);
  const { currentUser, updateUser: setCurrentUser } = useCurrentUser();
  const [relationship, setRelationship] = useState<SocialRelationship | null>(null);
  const [mutuals, setMutuals] = useState<User[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [activeTab, setActiveTab] = useState<ProfileTab>("posts");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingTab, setLoadingTab] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [editProfileModalOpen, setEditProfileModalOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);

  const handleTabChange = (newTab: ProfileTab) => {
    if (newTab === activeTab) return;
    setActiveTab(newTab);
  };

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };

  // Support legacy ?tab= links once without pushing any history entry
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("tab");
    if (t === "replies" || t === "reposts" || t === "media" || t === "likes" || t === "posts") {
      setActiveTab(t);
    } else {
      setActiveTab("posts");
    }
    if (t !== null) {
      window.history.replaceState(window.history.state, "", `/${username}`);
    }
  }, [username]);

  // Fetch profile metadata only when username changes
  useEffect(() => {
    if (!username) return;
    let cancelled = false;
    setLoading(true);
    setAvatarFailed(false);

    apiRequest<User>(`/users/${username}`)
      .then((user) => {
        if (cancelled) return;
        setProfileUser(user);
        setFollowersCount(user.followers_count || 0);
      })
      .catch((err) => {
        console.error("Failed to load profile", err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [username]);

  useEffect(() => {
    setAvatarFailed(false);
  }, [profileUser?.avatar_url]);

  // Fetch posts for active tab independently so switching tabs never reloads profile
  useEffect(() => {
    if (!username) return;
    let cancelled = false;
    setLoadingTab(true);
    setPosts([]);
    setNextCursor(null);

    apiRequest<{ posts: Post[]; next_cursor?: string }>(
      `/users/${username}/posts?tab=${activeTab}&limit=20`
    )
      .then((postsRes) => {
        if (cancelled) return;
        setPosts(postsRes.posts || []);
        setNextCursor(postsRes.next_cursor || null);
      })
      .catch((err) => {
        console.error("Failed to load profile posts", err);
      })
      .finally(() => {
        if (!cancelled) setLoadingTab(false);
      });

    return () => {
      cancelled = true;
    };
  }, [username, activeTab]);

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await apiRequest<{ posts: Post[]; next_cursor?: string }>(
        `/users/${username}/posts?tab=${activeTab}&cursor=${encodeURIComponent(nextCursor)}&limit=20`
      );
      if (res.posts && res.posts.length > 0) {
        setPosts((prev) => {
          const ids = new Set(prev.map((p) => p.id));
          const unique = res.posts.filter((p) => !ids.has(p.id));
          return [...prev, ...unique];
        });
      }
      setNextCursor(res.next_cursor || null);
    } catch (err) {
      console.error("Failed to load more posts", err);
    } finally {
      setLoadingMore(false);
    }
  };

  // Load relationship and mutual connections if authenticated
  useEffect(() => {
    if (currentUser && profileUser && currentUser.id !== profileUser.id) {
      apiRequest<SocialRelationship>(`/users/${username}/relationship`)
        .then((rel) => setRelationship(rel))
        .catch(() => {});

      apiRequest<{ mutuals: User[] }>(`/users/${username}/mutuals`)
        .then((res) => setMutuals(res.mutuals || []))
        .catch(() => {});
    }
  }, [currentUser, profileUser, username]);

  // Update profile posts if current user posts
  useEffect(() => {
    const handleCreated = (e: Event) => {
      const customEvent = e as CustomEvent<Post>;
      if (customEvent.detail && currentUser && profileUser && currentUser.id === profileUser.id) {
        setPosts((prev) => [customEvent.detail, ...prev]);
        setProfileUser((prev) =>
          prev ? { ...prev, posts_count: (prev.posts_count || 0) + 1 } : null
        );
      }
    };
    window.addEventListener("x_post_created", handleCreated);
    return () => window.removeEventListener("x_post_created", handleCreated);
  }, [currentUser, profileUser]);

  const handleFollowAction = async () => {
    if (!currentUser) {
      setAuthModalOpen(true);
      return;
    }

    if (!relationship) return;

    // Case 1: Cancel pending follow request
    if (relationship.has_pending_follow_request) {
      try {
        await apiRequest(`/users/${username}/follow-request`, { method: "DELETE" });
        setRelationship((prev) => prev ? { ...prev, has_pending_follow_request: false } : null);
      } catch (e) {
        console.error("Failed to cancel request", e);
      }
      return;
    }

    // Case 2: Request follow to private account
    if (relationship.is_private && !relationship.is_following) {
      try {
        await apiRequest(`/users/${username}/follow-request`, { method: "POST" });
        setRelationship((prev) => prev ? { ...prev, has_pending_follow_request: true } : null);
      } catch (e) {
        console.error("Failed to submit follow request", e);
      }
      return;
    }

    // Case 3: Public follow / unfollow
    const prevFollowing = relationship.is_following;
    const prevCount = followersCount;

    setRelationship((prev) => prev ? { ...prev, is_following: !prevFollowing } : null);
    setFollowersCount(prevFollowing ? Math.max(0, prevCount - 1) : prevCount + 1);

    try {
      const res = await apiRequest<{ is_following: boolean; followers_count: number }>(
        `/users/${username}/follow`,
        { method: prevFollowing ? "DELETE" : "POST" }
      );
      setRelationship((prev) => prev ? { ...prev, is_following: res.is_following } : null);
      setFollowersCount(res.followers_count);
    } catch (e) {
      setRelationship((prev) => prev ? { ...prev, is_following: prevFollowing } : null);
      setFollowersCount(prevCount);
    }
  };

  const handleBlockToggle = async () => {
    if (!relationship) return;
    const isBlocked = relationship.is_blocked;
    try {
      await apiRequest(`/users/${username}/block`, { method: isBlocked ? "DELETE" : "POST" });
      setRelationship((prev) => prev ? { ...prev, is_blocked: !isBlocked, is_following: false } : null);
      setMenuOpen(false);
    } catch (e) {
      console.error("Block action failed", e);
    }
  };

  const handleMuteToggle = async () => {
    if (!relationship) return;
    const isMuted = relationship.is_muted;
    try {
      await apiRequest(`/users/${username}/mute`, { method: isMuted ? "DELETE" : "POST" });
      setRelationship((prev) => prev ? { ...prev, is_muted: !isMuted } : null);
      setMenuOpen(false);
    } catch (e) {
      console.error("Mute action failed", e);
    }
  };

  const isSelf = currentUser && profileUser && currentUser.id === profileUser.id;

  return (
    <>
      <main
        className={cn(
          "w-full sm:w-[600px] border-r border-border min-h-screen flex flex-col pb-24 sm:pb-0",
          !currentUser && "border-l"
        )}
      >
          {/* Header */}
          <header className="sticky top-0 bg-background/80 backdrop-blur-md border-b border-border z-20 flex items-center px-4 h-[53px] gap-6">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Back"
              className="p-2 hover:bg-subtle rounded-full transition-colors text-foreground"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex flex-col">
              <h1 className="font-extrabold text-[19px] leading-tight flex items-center gap-1.5">
                <UserNameWithRole
                  displayName={profileUser?.display_name || username}
                  role={profileUser?.role}
                  nameStyle={profileUser?.name_style}
                />
              </h1>
              <span className="text-xs text-muted">
                {profileUser ? `${formatNumber(profileUser.posts_count || 0)} posts` : ""}
              </span>
            </div>
          </header>

          {loading && !profileUser ? (
            <ProfileBodySkeleton />
          ) : !profileUser ? (
            <div className="text-center py-20 px-6">
              <h2 className="text-2xl font-bold mb-2">This account doesn’t exist</h2>
              <p className="text-muted">Try searching for another.</p>
            </div>
          ) : (
            <div className="flex flex-col">
              {/* Banner */}
              <div className="w-full h-[200px] bg-muted/20 relative">
                {profileUser.banner_url ? (
                  <img
                    src={profileUser.banner_url}
                    alt="Banner"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-r from-neutral-800 to-neutral-900" />
                )}
              </div>

              {/* Profile Details Container */}
              <div className="px-4 pb-4 border-b border-border">
                {/* Avatar and Action button row */}
                <div className="flex justify-between items-end relative -mt-[68px] mb-3">
                  {profileUser.avatar_url && !avatarFailed ? (
                    <img
                      src={profileUser.avatar_url}
                      alt={profileUser.display_name || profileUser.username}
                      onError={() => setAvatarFailed(true)}
                      className="w-[136px] h-[136px] rounded-full object-cover border-4 border-background bg-background shrink-0"
                    />
                  ) : (
                    <div className="w-[136px] h-[136px] rounded-full border-4 border-background bg-[#1d1f23] flex items-center justify-center text-4xl font-extrabold text-foreground select-none uppercase shrink-0">
                      {(profileUser.display_name || profileUser.username || "?")
                        .trim()
                        .charAt(0) || "?"}
                    </div>
                  )}

                  {isSelf ? (
                    <button
                      onClick={() => setEditProfileModalOpen(true)}
                      className="border border-border hover:bg-subtle font-bold text-[15px] px-4 py-1.5 rounded-full transition-colors mb-2"
                    >
                      Edit profile
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 mb-2 relative">
                      {/* More actions dropdown */}
                      <div className="relative">
                        <button
                          onClick={() => setMenuOpen(!menuOpen)}
                          className="p-2 border border-border hover:bg-subtle rounded-full text-foreground transition-colors"
                        >
                          <MoreHorizontal className="w-5 h-5" />
                        </button>
                        {menuOpen && (
                          <div className="absolute right-0 top-11 z-30 bg-card border border-border rounded-2xl shadow-2xl py-2 w-48 text-sm">
                            <button
                              onClick={handleMuteToggle}
                              className="w-full px-4 py-2 text-left hover:bg-subtle flex items-center gap-2"
                            >
                              <VolumeX className="w-4 h-4" />
                              <span>{relationship?.is_muted ? `Unmute @${username}` : `Mute @${username}`}</span>
                            </button>
                            <button
                              onClick={handleBlockToggle}
                              className="w-full px-4 py-2 text-left hover:bg-subtle flex items-center gap-2 text-red-500 font-medium"
                            >
                              <Ban className="w-4 h-4" />
                              <span>{relationship?.is_blocked ? `Unblock @${username}` : `Block @${username}`}</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Direct Message button */}
                      <Link
                        href={`/messages?userId=${profileUser.id}&username=${encodeURIComponent(profileUser.username)}`}
                        className="p-2 border border-border hover:bg-subtle rounded-full text-foreground transition-colors"
                        title="Send Message"
                      >
                        <Mail className="w-5 h-5" />
                      </Link>

                      {/* Follow / Following / Requested button */}
                      {relationship?.is_blocked ? (
                        <button
                          onClick={handleBlockToggle}
                          className="bg-red-600 text-white font-bold text-[15px] px-5 py-1.5 rounded-full hover:bg-red-700 transition-colors"
                        >
                          Blocked
                        </button>
                      ) : (
                        <button
                          onClick={handleFollowAction}
                          className={cn(
                            "font-bold text-[15px] px-5 py-1.5 rounded-full transition-colors",
                            relationship?.is_following
                              ? "border border-border text-foreground hover:border-red-600 hover:text-red-600 hover:bg-red-600/10"
                              : relationship?.has_pending_follow_request
                              ? "border border-border text-muted hover:border-red-600 hover:text-red-600"
                              : "bg-foreground text-background hover:opacity-90"
                          )}
                        >
                          {relationship?.is_following
                            ? "Following"
                            : relationship?.has_pending_follow_request
                            ? "Requested"
                            : "Follow"}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Display Name and Handle */}
                <div className="flex items-center gap-1.5 font-extrabold text-[20px] leading-6">
                  <UserNameWithRole
                    displayName={profileUser.display_name || profileUser.username}
                    role={profileUser.role}
                    nameStyle={profileUser.name_style}
                  />
                </div>

                <div className="flex items-center gap-2 mb-3">
                  <span className="text-muted text-[15px]">@{profileUser.username}</span>
                  {relationship?.is_followed_by && (
                    <span className="bg-subtle text-muted text-xs px-1.5 py-0.5 rounded font-normal">
                      Follows you
                    </span>
                  )}
                </div>

                {/* Bio */}
                {profileUser.bio && (
                  <p className="text-[15px] leading-5 text-foreground mb-3 whitespace-pre-wrap">
                    {profileUser.bio}
                  </p>
                )}

                {/* Meta details */}
                <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-[15px] text-muted mb-3">
                  {profileUser.location && (
                    <div className="flex items-center gap-1">
                      <MapPin className="w-4 h-4 shrink-0" />
                      <span>{profileUser.location}</span>
                    </div>
                  )}
                  {profileUser.website && (() => {
                    const raw = profileUser.website.trim();
                    const isSafe = /^https?:\/\//i.test(raw);
                    const safeHref = isSafe ? raw : (raw.startsWith("//") ? `https:${raw}` : `https://${raw}`);
                    if (!/^https?:\/\//i.test(safeHref)) return null;
                    return (
                      <div className="flex items-center gap-1">
                        <LinkIcon className="w-4 h-4 shrink-0" />
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-brand hover:underline"
                        >
                          {safeHref.replace(/^https?:\/\//i, "")}
                        </a>
                      </div>
                    );
                  })()}
                  <div className="flex items-center gap-1">
                    <Calendar className="w-4 h-4 shrink-0" />
                    <span>
                      Joined{" "}
                      {new Date(profileUser.created_at).toLocaleDateString("en-US", {
                        month: "long",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                </div>

                {/* Social Counters */}
                <div className="flex items-center gap-5 text-[14px] mb-3">
                  <Link href={`/${username}/following`} className="hover:underline">
                    <span className="font-bold text-foreground">
                      {formatNumber(profileUser.following_count)}
                    </span>{" "}
                    <span className="text-muted">Following</span>
                  </Link>
                  <Link href={`/${username}/followers`} className="hover:underline">
                    <span className="font-bold text-foreground">
                      {formatNumber(followersCount)}
                    </span>{" "}
                    <span className="text-muted">Followers</span>
                  </Link>
                </div>

                {/* Mutual connections section */}
                {mutuals.length > 0 && (
                  <div className="flex items-center gap-2 text-xs text-muted pt-2 border-t border-border">
                    <div className="flex -space-x-1.5 overflow-hidden">
                      {mutuals.slice(0, 3).map((m) => (
                        <img
                          key={m.id}
                          src={m.avatar_url || "https://abs.twimg.com/sticky/default_profile_images/default_profile_400x400.png"}
                          alt={m.display_name}
                          className="inline-block h-5 w-5 rounded-full ring-2 ring-background object-cover"
                        />
                      ))}
                    </div>
                    <span>
                      Followed by{" "}
                      <span className="text-foreground font-medium">
                        {mutuals.slice(0, 2).map((m) => m.display_name).join(", ")}
                      </span>
                      {mutuals.length > 2 ? ` and ${mutuals.length - 2} others you follow` : ""}
                    </span>
                  </div>
                )}
              </div>

              {/* Private account protection or blocked state banner */}
              {relationship?.is_blocked ? (
                <div className="text-center py-16 px-4">
                  <Ban className="w-12 h-12 text-muted mx-auto mb-2" />
                  <h3 className="font-bold text-lg mb-1">@{username} is blocked</h3>
                  <p className="text-muted text-sm max-w-sm mx-auto">
                    You won’t see their posts or receive notifications from them.
                  </p>
                </div>
              ) : relationship?.is_private && !relationship?.is_following && !isSelf ? (
                <div className="text-center py-16 px-4">
                  <Lock className="w-12 h-12 text-muted mx-auto mb-2" />
                  <h3 className="font-bold text-lg mb-1">These posts are protected</h3>
                  <p className="text-muted text-sm max-w-sm mx-auto">
                    Only confirmed followers have access to @{username}’s posts. Send a follow request to follow them.
                  </p>
                </div>
              ) : (
                <>
                  {/* Profile Sub-tabs */}
                  <div className="flex border-b border-border h-[53px]">
                    {[
                      { id: "posts", label: "Posts" },
                      { id: "replies", label: "Replies" },
                      { id: "reposts", label: "Reposts" },
                      { id: "media", label: "Media" },
                      { id: "likes", label: "Likes" },
                    ].map((tab) => (
                      <button
                        type="button"
                        key={tab.id}
                        onClick={() => handleTabChange(tab.id as ProfileTab)}
                        className="flex-1 flex justify-center items-center sm:hover:bg-subtle focus:outline-none transition-colors relative text-[15px]"
                      >
                        <span
                          className={cn(
                            "font-bold py-3.5 relative",
                            activeTab === tab.id ? "text-foreground" : "text-muted"
                          )}
                        >
                          {tab.label}
                          {activeTab === tab.id && (
                            <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-foreground rounded-full" />
                          )}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Tab Content List */}
                  <div className="flex flex-col">
                    {loadingTab && posts.length === 0 ? (
                      <PostListSkeleton count={4} />
                    ) : posts.length === 0 ? (
                      <div className="text-center py-16 px-4 text-muted text-[15px]">
                        {activeTab === "posts" && "No posts yet. When they post, their posts will show up here."}
                        {activeTab === "replies" && "No replies yet. When they reply to posts, their replies will show up here."}
                        {activeTab === "reposts" && "No reposts yet. When they repost posts, they will show up here."}
                        {activeTab === "media" && "No media yet. When they post photos or videos, they will show up here."}
                        {activeTab === "likes" && "No likes yet. When they like posts, they will show up here."}
                      </div>
                    ) : (
                      <>
                        {posts.map((post, idx) => (
                          <PostCard key={`${post.id}-${post.reposted_at || post.created_at || idx}`} post={post} />
                        ))}
                        {loadingMore && <PostCardSkeleton />}
                        {nextCursor && (
                          <div className="p-4 flex justify-center">
                            <button
                              type="button"
                              onClick={handleLoadMore}
                              disabled={loadingMore}
                              className="px-6 py-2.5 rounded-full border border-border text-foreground sm:hover:bg-subtle font-bold text-sm transition-colors disabled:opacity-50"
                            >
                              {loadingMore ? "Loading..." : "Show more posts"}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </main>

        <RightSidebar
          currentUser={currentUser}
          onSearch={(q) => router.push(`/search?q=${encodeURIComponent(q)}`)}
          onOpenAuth={() => setAuthModalOpen(true)}
        />

        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={(user) => setCurrentUser(user)}
        />

        {currentUser && (
          <EditProfileModal
            isOpen={editProfileModalOpen}
            onClose={() => setEditProfileModalOpen(false)}
            currentUser={currentUser}
            onSuccess={(updated) => {
              setCurrentUser(updated);
              setProfileUser((prev) => (prev ? { ...prev, ...updated } : updated));
            }}
          />
        )}
    </>
  );
}
