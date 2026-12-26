"use client";

import React, { useEffect, useState, useRef, useCallback, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Mail,
  Settings,
  Send,
  Loader2,
  Check,
  Plus,
  X,
  AlertCircle,
  Search,
  ChevronDown,
  ChevronLeft,
  ArrowUp,
  MessageCircle,
  MessageCirclePlus,
} from "lucide-react";
import { MobileDrawer } from "@/components/layout/MobileDrawer";
import { AuthModal } from "@/components/auth/AuthModal";
import { UserNameWithRole } from "@/components/ui/UserNameWithRole";
import { Conversation, Message, User, UserRecommendation } from "@/types";
import { apiRequest } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/lib/useRealtime";
import { useCurrentUser } from "@/lib/useCurrentUser";
import {
  MessagesSkeleton,
  ConversationListSkeleton,
  ChatThreadSkeleton,
  UserListSkeleton,
} from "@/components/skeletons/OtherSkeletons";

function ChatAvatar({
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

export default function MessagesPage() {
  return (
    <Suspense fallback={<MessagesSkeleton />}>
      <MessagesContent />
    </Suspense>
  );
}

function MessagesContent() {
  const { currentUser, updateUser: setCurrentUser, logout } = useCurrentUser();
  const searchParams = useSearchParams();
  const targetUserId = searchParams.get("userId");
  const targetUsername = searchParams.get("username") || searchParams.get("user");

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [draftConv, setDraftConv] = useState<Conversation | null>(null);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messageInput, setMessageInput] = useState("");
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [newChatModalOpen, setNewChatModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [searching, setSearching] = useState(false);
  const [suggestedUsers, setSuggestedUsers] = useState<User[]>([]);
  const [loadingSuggested, setLoadingSuggested] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sidebarSearchQuery, setSidebarSearchQuery] = useState("");
  const [searchTab, setSearchTab] = useState<"conversations" | "messages">("conversations");
  const [filterMode, setFilterMode] = useState<"all" | "unread">("all");
  const [mobileViewport, setMobileViewport] = useState<{
    height: number;
    offsetTop: number;
  } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messageInputRef = useRef<HTMLInputElement>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const searchDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const isTypingRef = useRef(false);

  const {
    subscribeToConversation,
    unsubscribeFromConversation,
    sendTyping,
    typingUsers,
    lastMessage,
    refreshCounts,
    setUnreadMessageCount,
  } = useRealtime();

  // Load conversations
  const loadConversations = useCallback(async () => {
    try {
      setLoadingConvs(true);
      const res = await apiRequest<{ conversations: Conversation[] }>("/conversations");
      const list = res.conversations || [];
      setConversations(list);

      // If URL specifies a recipient
      if (targetUserId || targetUsername) {
        const existing = list.find(
          (c) =>
            (targetUserId && c.other_member?.id === targetUserId) ||
            (targetUsername &&
              c.other_member?.username?.toLowerCase() === targetUsername.toLowerCase())
        );

        if (existing) {
          setActiveConvId(existing.id);
          setDraftConv(null);
        } else {
          // Open direct chat pane with target without adding to list until message is sent
          try {
            const conv = await apiRequest<Conversation>("/conversations", {
              method: "POST",
              body: JSON.stringify({
                recipient_id: targetUserId || undefined,
                username: targetUsername || undefined,
              }),
            });
            setDraftConv(conv);
            setActiveConvId(conv.id);
          } catch (err: any) {
            console.error("Failed to start conversation with target user", err);
            setErrorMessage(err.message || "Failed to start conversation");
          }
        }
      } else {
        setActiveConvId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          const isDesktop = typeof window !== "undefined" && window.innerWidth >= 640;
          return isDesktop && list.length > 0 ? list[0].id : null;
        });
      }
    } catch (e: any) {
      console.error("Failed to load conversations", e);
    } finally {
      setLoadingConvs(false);
    }
  }, [targetUserId, targetUsername]);

  useEffect(() => {
    if (currentUser) {
      loadConversations();
    } else {
      setLoadingConvs(false);
    }
  }, [currentUser, loadConversations]);

  // Load messages for active conversation & subscribe to realtime
  useEffect(() => {
    if (!activeConvId) return;

    subscribeToConversation(activeConvId);
    setLoadingMessages(true);
    setErrorMessage(null);

    apiRequest<{ messages: Message[] }>(`/conversations/${activeConvId}/messages?limit=50`)
      .then((res) => {
        setMessages(res.messages || []);
        // Mark conversation as read
        apiRequest(`/conversations/${activeConvId}/read`, { method: "POST" })
          .then(() => {
            refreshCounts();
            setConversations((prev) =>
              prev.map((c) => (c.id === activeConvId ? { ...c, unread_count: 0 } : c))
            );
          })
          .catch(() => {});
      })
      .catch((err) => {
        console.error("Failed to load messages", err);
        setErrorMessage(err.message || "Failed to load messages");
      })
      .finally(() => {
        setLoadingMessages(false);
      });

    return () => {
      unsubscribeFromConversation(activeConvId);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, [activeConvId, subscribeToConversation, unsubscribeFromConversation, refreshCounts]);

  // Handle incoming realtime message
  useEffect(() => {
    if (!lastMessage) return;

    if (lastMessage.conversation_id === activeConvId) {
      setMessages((prev) => {
        if (
          prev.some(
            (m) =>
              m.id === lastMessage.id ||
              (m.client_message_id && m.client_message_id === lastMessage.client_message_id)
          )
        ) {
          return prev.map((m) =>
            m.client_message_id === lastMessage.client_message_id ? lastMessage : m
          );
        }
        return [...prev, lastMessage];
      });

      // Mark as read immediately since user is on this conversation
      apiRequest(`/conversations/${activeConvId}/read`, { method: "POST" })
        .then(() => refreshCounts())
        .catch(() => {});
    }

    // Update conversation preview in sidebar
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === lastMessage.conversation_id);
      if (!exists) {
        if (draftConv && draftConv.id === lastMessage.conversation_id) {
          const newConv: Conversation = {
            ...draftConv,
            last_message: lastMessage,
            updated_at: lastMessage.created_at,
            unread_count: lastMessage.conversation_id === activeConvId ? 0 : 1,
          };
          setDraftConv(null);
          return [newConv, ...prev];
        }
        loadConversations();
        return prev;
      }
      const updated = prev.map((c) =>
        c.id === lastMessage.conversation_id
          ? {
              ...c,
              last_message: lastMessage,
              updated_at: lastMessage.created_at,
              unread_count:
                c.id === activeConvId ? 0 : (c.unread_count || 0) + 1,
            }
          : c
      );
      // Sort most recent first (Standard X)
      return updated.sort(
        (a, b) =>
          new Date(b.updated_at || b.created_at).getTime() -
          new Date(a.updated_at || a.created_at).getTime()
      );
    });
  }, [lastMessage, activeConvId, refreshCounts, loadConversations, draftConv]);

  // Auto-scroll to bottom of chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Hide global mobile bottom chrome while a chat thread is open
  useEffect(() => {
    document.documentElement.dataset.mobileChatOpen = activeConvId ? "true" : "false";
    return () => {
      document.documentElement.dataset.mobileChatOpen = "false";
    };
  }, [activeConvId]);

  // Track visualViewport height/offset on mobile so input stays above virtual keyboard
  useEffect(() => {
    if (!activeConvId) {
      setMobileViewport(null);
      return;
    }

    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    const updateViewport = () => {
      if (typeof window === "undefined" || window.innerWidth >= 640 || !vv) {
        setMobileViewport(null);
        return;
      }
      setMobileViewport({
        height: Math.round(vv.height),
        offsetTop: Math.round(vv.offsetTop),
      });
    };

    updateViewport();
    if (vv) {
      vv.addEventListener("resize", updateViewport);
      vv.addEventListener("scroll", updateViewport);
    }
    window.addEventListener("resize", updateViewport);

    return () => {
      if (vv) {
        vv.removeEventListener("resize", updateViewport);
        vv.removeEventListener("scroll", updateViewport);
      }
      window.removeEventListener("resize", updateViewport);
    };
  }, [activeConvId]);

  // Typing debounce handler
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setMessageInput(e.target.value);
    if (!activeConvId) return;

    if (!isTypingRef.current) {
      isTypingRef.current = true;
      sendTyping(activeConvId, true);
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      isTypingRef.current = false;
      sendTyping(activeConvId, false);
    }, 2500);
  };

  // Send message content helper (used by form submit & quick-reply chips)
  const sendMessageContent = async (rawContent: string) => {
    const content = rawContent.trim();
    if (!activeConvId || !content || sendingMessage) return;

    const clientMsgId =
      "client_" + Date.now() + "_" + Math.random().toString(36).substring(2, 9);
    setMessageInput("");
    setErrorMessage(null);

    // Optimistic message
    const optimisticMsg: Message = {
      id: clientMsgId,
      conversation_id: activeConvId,
      sender_id: currentUser?.id || "",
      sender: currentUser || undefined,
      client_message_id: clientMsgId,
      content,
      message_type: "text",
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    try {
      setSendingMessage(true);
      const savedMsg = await apiRequest<Message>(
        `/conversations/${activeConvId}/messages`,
        {
          method: "POST",
          body: JSON.stringify({
            content,
            client_message_id: clientMsgId,
          }),
        }
      );

      // Reconcile optimistic message
      setMessages((prev) =>
        prev.map((m) => (m.client_message_id === clientMsgId ? savedMsg : m))
      );

      // If this conversation was a draft (not in conversations list yet), add it now
      if (draftConv && draftConv.id === activeConvId) {
        const newConv: Conversation = {
          ...draftConv,
          last_message: savedMsg,
          updated_at: savedMsg.created_at,
          unread_count: 0,
        };
        setConversations((prev) => [newConv, ...prev.filter((c) => c.id !== newConv.id)]);
        setDraftConv(null);
      } else {
        // Update existing conversation in list
        setConversations((prev) => {
          const updated = prev.map((c) =>
            c.id === activeConvId
              ? {
                  ...c,
                  last_message: savedMsg,
                  updated_at: savedMsg.created_at,
                }
              : c
          );
          return updated.sort(
            (a, b) =>
              new Date(b.updated_at || b.created_at).getTime() -
              new Date(a.updated_at || a.created_at).getTime()
          );
        });
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to send message");
    } finally {
      setSendingMessage(false);
    }
  };

  // Send message form handler
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await sendMessageContent(messageInput);
  };

  // Preload following, contacts, followers, and recommended users for New Message sheet
  const loadSuggestedUsers = useCallback(async () => {
    if (!currentUser) return;
    setLoadingSuggested(true);
    try {
      const [followingRes, followersRes, recsRes] = await Promise.allSettled([
        apiRequest<{ users: User[] }>(
          `/users/${encodeURIComponent(currentUser.username)}/following`
        ),
        apiRequest<{ users: User[] }>(
          `/users/${encodeURIComponent(currentUser.username)}/followers`
        ),
        apiRequest<{ recommendations: UserRecommendation[] }>(
          "/users/recommendations?limit=20"
        ),
      ]);

      const seen = new Set<string>([currentUser.id]);
      const merged: User[] = [];
      const pushUnique = (u?: User | null) => {
        if (!u || !u.id || seen.has(u.id)) return;
        seen.add(u.id);
        merged.push(u);
      };

      if (followingRes.status === "fulfilled") {
        (followingRes.value.users || []).forEach(pushUnique);
      }
      conversations.forEach((c) => pushUnique(c.other_member));
      if (followersRes.status === "fulfilled") {
        (followersRes.value.users || []).forEach(pushUnique);
      }
      if (recsRes.status === "fulfilled") {
        (recsRes.value.recommendations || []).forEach((r) => pushUnique(r.user));
      }

      setSuggestedUsers(merged);
    } finally {
      setLoadingSuggested(false);
    }
  }, [currentUser, conversations]);

  useEffect(() => {
    if (newChatModalOpen && currentUser) {
      loadSuggestedUsers();
    }
  }, [newChatModalOpen, currentUser, loadSuggestedUsers]);

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, []);

  const closeNewChatModal = () => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    setNewChatModalOpen(false);
    setSearchQuery("");
    setSearchResults([]);
    setSearching(false);
    setErrorMessage(null);
  };

  // Search user to start new chat (instant local match + debounced API search)
  const handleSearchUsers = (query: string) => {
    setSearchQuery(query);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    const trimmed = query.trim().replace(/^@+/, "");
    if (!trimmed) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    const lower = trimmed.toLowerCase();
    const localMatches = suggestedUsers.filter(
      (u) =>
        u.id !== currentUser?.id &&
        ((u.display_name || "").toLowerCase().includes(lower) ||
          (u.username || "").toLowerCase().includes(lower))
    );
    setSearchResults(localMatches);
    setSearching(true);

    searchDebounceRef.current = setTimeout(async () => {
      try {
        const res = await apiRequest<{ users: User[] }>(
          `/search?type=users&q=${encodeURIComponent(trimmed)}`
        );
        const seen = new Set<string>();
        const combined: User[] = [];
        const addUnique = (u: User) => {
          if (!u || !u.id || u.id === currentUser?.id || seen.has(u.id)) return;
          seen.add(u.id);
          combined.push(u);
        };
        localMatches.forEach(addUnique);
        (res.users || []).forEach(addUnique);
        setSearchResults(combined);
      } catch (e) {
        console.error("Search failed", e);
      } finally {
        setSearching(false);
      }
    }, 180);
  };

  const openNewChatWithQuery = (initialQuery = "") => {
    if (!currentUser) {
      setAuthModalOpen(true);
      return;
    }
    setErrorMessage(null);
    setNewChatModalOpen(true);
    if (initialQuery.trim()) {
      handleSearchUsers(initialQuery);
    } else {
      setSearchQuery("");
      setSearchResults([]);
    }
  };

  // Start new conversation or select existing one
  const startConversationWith = async (targetUser: User) => {
    try {
      setErrorMessage(null);
      const conv = await apiRequest<Conversation>("/conversations", {
        method: "POST",
        body: JSON.stringify({ recipient_id: targetUser.id }),
      });

      const fullConv: Conversation = {
        ...conv,
        other_member: targetUser,
      };

      const existingInList = conversations.find((c) => c.id === conv.id);
      if (existingInList) {
        setActiveConvId(conv.id);
        setDraftConv(null);
      } else {
        // Do not add to conversation list until first message is sent
        setDraftConv(fullConv);
        setActiveConvId(conv.id);
      }

      closeNewChatModal();
    } catch (e: any) {
      console.error("Could not start conversation", e);
      setErrorMessage(e.message || "Could not start conversation");
    }
  };

  const activeConv =
    conversations.find((c) => c.id === activeConvId) ||
    (draftConv?.id === activeConvId ? draftConv : null);

  // Filter conversations for left rail search & filter mode
  const filteredConversations = conversations.filter((c) => {
    if (filterMode === "unread" && !(c.unread_count && c.unread_count > 0)) {
      return false;
    }
    if (!sidebarSearchQuery.trim()) return true;
    const q = sidebarSearchQuery.trim().replace(/^@+/, "").toLowerCase();
    if (searchTab === "conversations") {
      const name = (c.other_member?.display_name || "").toLowerCase();
      const handle = (c.other_member?.username || "").toLowerCase();
      return name.includes(q) || handle.includes(q);
    }
    const lastMsg = (c.last_message?.content || "").toLowerCase();
    return lastMsg.includes(q);
  });

  const displayedNewChatUsers = searchQuery.trim() ? searchResults : suggestedUsers;

  const joinedLabel = (() => {
    const raw = activeConv?.other_member?.created_at;
    if (!raw) return null;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  })();

  return (
    <>
      {/* 2-Column Messages Container */}
        <div className="flex-1 flex border-r border-border h-[100dvh] overflow-hidden">
          {/* Conversation List Column (Visible on desktop; on mobile hidden if a conversation is open) */}
          <div
            className={cn(
              "w-full sm:w-[380px] sm:border-r border-border flex flex-col h-full overflow-hidden",
              activeConvId ? "hidden sm:flex" : "flex"
            )}
          >
            {/* Mobile X-style Header */}
            <header className="sticky top-0 bg-background/85 backdrop-blur-md z-20 flex sm:hidden items-center justify-between px-4 h-[56px] shrink-0">
              <button
                type="button"
                aria-label="New message"
                onClick={() => openNewChatWithQuery()}
                className="w-9 h-9 rounded-full bg-white/[0.08] border border-white/[0.08] hover:bg-white/[0.14] active:scale-95 flex items-center justify-center text-foreground transition"
              >
                <MessageCirclePlus className="w-[19px] h-[19px]" />
              </button>

              <h1 className="font-bold text-[17px] tracking-tight text-foreground">
                Messages
              </h1>

              <button
                type="button"
                onClick={() =>
                  setFilterMode((m) => (m === "all" ? "unread" : "all"))
                }
                className="flex items-center gap-1 text-[14px] font-semibold text-foreground/90 hover:text-foreground transition-colors px-1 py-1"
              >
                <span>{filterMode === "all" ? "All" : "Unread"}</span>
                <ChevronDown className="w-4 h-4 text-muted" />
              </button>
            </header>

            {/* Desktop Header */}
            <header className="sticky top-0 bg-background/80 backdrop-blur-md border-b border-border z-20 hidden sm:flex items-center justify-between px-4 h-[53px] shrink-0">
              <h1 className="font-extrabold text-[20px]">Messages</h1>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setFilterMode((m) => (m === "all" ? "unread" : "all"))
                  }
                  className="flex items-center gap-1 border border-border/80 rounded-full px-3 py-1 text-xs font-bold text-foreground hover:bg-subtle transition-colors"
                >
                  <span>{filterMode === "all" ? "All" : "Unread"}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>

                {currentUser && (
                  <button
                    onClick={() => openNewChatWithQuery()}
                    title="New message"
                    className="p-2 hover:bg-subtle rounded-full text-foreground transition-colors flex"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                )}

                <button
                  title="Settings"
                  className="p-2 hover:bg-subtle rounded-full text-foreground transition-colors"
                >
                  <Settings className="w-5 h-5" />
                </button>
              </div>
            </header>

            {/* Search Bar */}
            {currentUser && (
              <>
                <div className="px-4 pt-1 pb-3 sm:p-3 sm:border-b border-border shrink-0">
                  <div className="relative flex items-center">
                    <Search className="w-4 h-4 text-muted absolute left-3.5 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Search"
                      value={sidebarSearchQuery}
                      onChange={(e) => setSidebarSearchQuery(e.target.value)}
                      className="w-full bg-[#16181c] rounded-full py-2 pl-10 pr-9 text-[15px] sm:text-sm outline-none border border-transparent focus:border-white/20 text-foreground placeholder:text-muted transition-colors"
                    />
                    {sidebarSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setSidebarSearchQuery("")}
                        aria-label="Clear search"
                        className="absolute right-3 text-muted hover:text-foreground"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {sidebarSearchQuery.trim().length > 0 && (
                  <div className="flex border-b border-border/70 shrink-0">
                    {(["conversations", "messages"] as const).map((tab) => {
                      const active = searchTab === tab;
                      return (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setSearchTab(tab)}
                          className={cn(
                            "flex-1 py-3 text-[14px] font-bold text-center relative transition-colors",
                            active
                              ? "text-foreground"
                              : "text-muted hover:text-foreground/80"
                          )}
                        >
                          {tab === "conversations" ? "Conversations" : "Messages"}
                          {active && (
                            <span className="absolute bottom-0 inset-x-0 h-[2.5px] bg-foreground rounded-full" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* Global Error Banner */}
            {errorMessage && !activeConv && (
              <div className="bg-red-500/10 border-b border-red-500/20 px-4 py-2.5 flex items-center gap-2 text-red-500 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Conversation List / Empty Inbox State */}
            <div className="flex-1 flex flex-col overflow-y-auto no-scrollbar divide-y divide-border/70 pb-24 sm:pb-0">
              {loadingConvs ? (
                <ConversationListSkeleton count={6} />
              ) : !currentUser ? (
                <div className="text-center py-12 px-4">
                  <h3 className="font-bold text-[18px] mb-2">Welcome to your inbox!</h3>
                  <p className="text-muted text-[14px] mb-4">
                    Drop a line, share posts, and more with private conversations.
                  </p>
                  <button
                    onClick={() => setAuthModalOpen(true)}
                    className="bg-[#eff3f4] hover:bg-[#d7dbdc] text-[#0f1419] font-bold py-2 px-5 rounded-full text-[14px] transition-colors"
                  >
                    Log in
                  </button>
                </div>
              ) : filteredConversations.length === 0 ? (
                sidebarSearchQuery.trim().length > 0 ? (
                  <div className="flex flex-col items-center text-center pt-12 pb-16 px-6 select-none">
                    <p className="text-[14px] text-muted mb-5">No results found</p>
                    <button
                      type="button"
                      onClick={() => openNewChatWithQuery(sidebarSearchQuery)}
                      className="inline-flex items-center gap-2 bg-[#eff3f4] hover:bg-[#d7dbdc] text-[#0f1419] font-bold text-[14px] px-5 py-2.5 rounded-full active:scale-95 transition-all"
                    >
                      <MessageCirclePlus className="w-[18px] h-[18px]" />
                      <span>New conversation</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-16 px-6 select-none">
                    <MessageCircle className="w-9 h-9 stroke-[1.8] text-foreground mb-3" />
                    <h2 className="font-bold text-[19px] mb-1.5 tracking-tight text-foreground">
                      {filterMode === "unread"
                        ? "No unread messages"
                        : "Your inbox is empty"}
                    </h2>
                    <p className="text-muted text-[14px] mb-5 max-w-xs">
                      {filterMode === "unread"
                        ? "Unread conversations will appear here."
                        : "Conversations you have will appear here"}
                    </p>
                    {filterMode === "all" && (
                      <button
                        onClick={() => openNewChatWithQuery()}
                        className="bg-[#eff3f4] hover:bg-[#d7dbdc] text-[#0f1419] font-bold py-2.5 px-6 rounded-full text-[14px] transition-all active:scale-95"
                      >
                        Write a message
                      </button>
                    )}
                  </div>
                )
              ) : (
                filteredConversations.map((c) => {
                  const other = c.other_member;
                  const isSelected = c.id === activeConvId;
                  const hasUnread = (c.unread_count || 0) > 0;

                  return (
                    <div
                      key={c.id}
                      onClick={() => setActiveConvId(c.id)}
                      className={cn(
                        "flex items-center gap-3 px-4 py-3.5 hover:bg-subtle/50 cursor-pointer transition-colors relative",
                        isSelected && "sm:bg-subtle/70"
                      )}
                    >
                      <ChatAvatar
                        src={other?.avatar_url}
                        name={other?.display_name || other?.username}
                        className="w-12 h-12 text-base"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              "text-[15px] truncate flex items-center gap-1",
                              hasUnread ? "font-black text-foreground" : "font-bold text-foreground"
                            )}
                          >
                            <UserNameWithRole
                              displayName={other?.display_name || other?.username || "Conversation"}
                              role={other?.role}
                              nameStyle={other?.name_style}
                            />
                          </span>
                          {hasUnread && (
                            <span className="w-2.5 h-2.5 bg-brand rounded-full shrink-0" />
                          )}
                        </div>
                        <span className="text-[13px] text-muted truncate block">
                          @{other?.username || "user"}
                        </span>
                        <p
                          className={cn(
                            "text-[14px] truncate mt-0.5",
                            hasUnread ? "font-bold text-foreground" : "text-muted"
                          )}
                        >
                          {c.last_message?.content || "No messages yet"}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Active Chat Column (Hidden on mobile if no conversation is open) */}
          <div
            style={
              activeConvId && mobileViewport
                ? {
                    height: `${mobileViewport.height}px`,
                    top: `${mobileViewport.offsetTop}px`,
                    bottom: "auto",
                  }
                : undefined
            }
            className={cn(
              "flex-1 flex flex-col justify-between overflow-hidden bg-background",
              !activeConvId
                ? "hidden sm:flex h-full"
                : "fixed inset-0 z-40 h-[100dvh] sm:static sm:z-auto sm:h-full flex"
            )}
          >
            {activeConv ? (
              <>
                {/* Mobile Floating Top Header */}
                <div className="sm:hidden shrink-0 px-3 pt-3 pb-2 flex items-start justify-between bg-background/90 backdrop-blur-md z-10">
                  <button
                    type="button"
                    onClick={() => setActiveConvId(null)}
                    aria-label="Back to messages"
                    className="w-10 h-10 rounded-full bg-white/[0.1] hover:bg-white/[0.16] active:scale-95 text-foreground flex items-center justify-center transition-all shrink-0"
                  >
                    <ChevronLeft className="w-5 h-5 stroke-[2.2]" />
                  </button>

                  <Link
                    href={`/${activeConv.other_member?.username || ""}`}
                    className="flex flex-col items-center min-w-0 max-w-[70%] active:opacity-80 transition-opacity"
                  >
                    <ChatAvatar
                      src={activeConv.other_member?.avatar_url}
                      name={
                        activeConv.other_member?.display_name ||
                        activeConv.other_member?.username
                      }
                      className="w-14 h-14 text-xl"
                    />
                    <span className="mt-1.5 px-3 py-0.5 rounded-full bg-[#1a1c20] text-[13px] font-bold text-foreground leading-tight max-w-full truncate">
                      {activeConv.other_member?.display_name ||
                        activeConv.other_member?.username ||
                        "User"}
                    </span>
                  </Link>

                  <div className="w-10 shrink-0" aria-hidden="true" />
                </div>

                {/* Desktop Chat Header */}
                <div className="h-[53px] border-b border-border px-4 hidden sm:flex items-center justify-between bg-background/80 backdrop-blur-md shrink-0">
                  <div className="flex items-center gap-3">
                    <ChatAvatar
                      src={activeConv.other_member?.avatar_url}
                      name={
                        activeConv.other_member?.display_name ||
                        activeConv.other_member?.username
                      }
                      className="w-8 h-8 text-xs"
                    />
                    <div>
                      <Link
                        href={`/${activeConv.other_member?.username || ""}`}
                        className="font-bold text-[16px] hover:underline flex items-center gap-1 leading-tight"
                      >
                        {activeConv.other_member?.display_name ||
                          activeConv.other_member?.username ||
                          "User"}
                      </Link>
                      <span className="text-[12px] text-muted">
                        @{activeConv.other_member?.username}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Error Banner */}
                {errorMessage && (
                  <div className="bg-red-500/10 border-b border-red-500/20 px-4 py-2 flex items-center gap-2 text-red-500 text-sm shrink-0">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                {/* Chat Messages Body */}
                <div className="flex-1 p-4 overflow-y-auto no-scrollbar flex flex-col gap-2.5 min-h-0">
                  {loadingMessages ? (
                    <ChatThreadSkeleton />
                  ) : messages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center text-center pt-2 pb-6 px-6 select-none">
                      {joinedLabel ? (
                        <p className="text-[13px] text-muted">
                          Joined {joinedLabel}
                        </p>
                      ) : (
                        <p className="text-[13px] text-muted">
                          @{activeConv.other_member?.username}
                        </p>
                      )}
                      {typeof activeConv.other_member?.followers_count ===
                        "number" && (
                        <p className="text-[13px] text-muted mt-0.5">
                          {activeConv.other_member.followers_count.toLocaleString()}{" "}
                          Followers
                        </p>
                      )}
                      <Link
                        href={`/${activeConv.other_member?.username || ""}`}
                        className="mt-2.5 px-4 py-1.5 rounded-full bg-white/[0.12] hover:bg-white/[0.18] active:scale-95 text-foreground font-bold text-[13px] transition-colors"
                      >
                        View Profile
                      </Link>
                    </div>
                  ) : (
                    messages.map((m) => {
                      const isMe = m.sender_id === currentUser?.id;
                      return (
                        <div
                          key={m.id}
                          className={cn(
                            "max-w-[78%] sm:max-w-[70%] px-3.5 py-2.5 text-[15px] flex flex-col gap-1",
                            isMe
                              ? "self-end bg-brand text-white rounded-2xl rounded-br-sm"
                              : "self-start bg-[#1d1f23] text-foreground rounded-2xl rounded-bl-sm"
                          )}
                        >
                          <p className="whitespace-pre-wrap break-words">{m.content}</p>
                          <div
                            className={cn(
                              "text-[11px] self-end flex items-center gap-1",
                              isMe ? "text-white/80" : "text-muted"
                            )}
                          >
                            <span>
                              {new Date(m.created_at).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                            {isMe && <Check className="w-3.5 h-3.5" />}
                          </div>
                        </div>
                      );
                    })
                  )}

                  {/* Realtime Ephemeral Typing Indicator */}
                  {typingUsers[activeConv.id] && (
                    <div className="self-start bg-[#1d1f23] border border-white/[0.08] px-3 py-2 rounded-2xl rounded-bl-sm text-xs text-muted flex items-center gap-1.5 animate-pulse">
                      <span>
                        {activeConv.other_member?.display_name || "User"} is typing
                      </span>
                      <span className="flex gap-0.5">
                        <span className="w-1 h-1 bg-muted rounded-full animate-bounce" />
                        <span className="w-1 h-1 bg-muted rounded-full animate-bounce [animation-delay:0.2s]" />
                        <span className="w-1 h-1 bg-muted rounded-full animate-bounce [animation-delay:0.4s]" />
                      </span>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>

                {/* Quick-Reply Suggestion Chips when conversation is empty */}
                {!loadingMessages && messages.length === 0 && (
                  <div className="shrink-0 px-3 pb-2.5 flex items-center justify-center gap-2 flex-wrap">
                    {[
                      { label: "👋 Say hi", text: "Hey! 👋" },
                      { label: "Hi!", text: "Hi!" },
                      { label: "How are you?", text: "How are you?" },
                    ].map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        disabled={sendingMessage}
                        onClick={() => sendMessageContent(chip.text)}
                        className="px-3.5 py-1.5 rounded-full bg-[#16181c] hover:bg-[#202327] border border-white/[0.1] text-[13px] font-semibold text-foreground active:scale-95 transition-all disabled:opacity-50"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Input Area */}
                <form
                  onSubmit={handleSendMessage}
                  className="shrink-0 px-3 pt-1.5 pb-[calc(0.65rem+env(safe-area-inset-bottom,0px))] sm:py-3 sm:border-t sm:border-border flex items-center gap-2.5 bg-background"
                >
                  <button
                    type="button"
                    onClick={() => messageInputRef.current?.focus()}
                    aria-label="More options"
                    className="w-10 h-10 rounded-full bg-[#1d1f23] hover:bg-[#2a2d32] active:scale-95 text-foreground flex items-center justify-center shrink-0 transition-colors"
                  >
                    <Plus className="w-5 h-5 stroke-[2.2]" />
                  </button>

                  <div className="flex-1 flex items-center gap-2 bg-[#1d1f23] border border-white/[0.08] focus-within:border-white/25 rounded-full pl-4 pr-1.5 h-[42px] transition-colors min-w-0">
                    <input
                      ref={messageInputRef}
                      type="text"
                      placeholder="Message"
                      value={messageInput}
                      onChange={handleInputChange}
                      className="flex-1 bg-transparent outline-none text-[15px] text-foreground placeholder:text-muted min-w-0"
                    />
                    <button
                      type="submit"
                      disabled={!messageInput.trim() || sendingMessage}
                      aria-label="Send message"
                      className={cn(
                        "w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-90",
                        messageInput.trim()
                          ? "bg-[#eff3f4] text-[#0f1419] hover:bg-white"
                          : "text-muted/60 cursor-default"
                      )}
                    >
                      {sendingMessage ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : messageInput.trim() ? (
                        <ArrowUp className="w-4 h-4 stroke-[2.6]" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-muted">
                <Mail className="w-12 h-12 mb-3 text-muted/60" />
                <h3 className="font-bold text-[20px] text-foreground mb-1">
                  Select a message
                </h3>
                <p className="max-w-xs text-sm">
                  Choose from your existing conversations, start a new one, or search for people.
                </p>
                {currentUser && (
                  <button
                    onClick={() => openNewChatWithQuery()}
                    className="mt-4 bg-[#eff3f4] hover:bg-[#d7dbdc] text-[#0f1419] font-bold py-2.5 px-6 rounded-full text-sm transition-colors"
                  >
                    New message
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* New Message Bottom Sheet (X style) */}
        {newChatModalOpen && (
          <div
            onClick={closeNewChatModal}
            className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-2.5 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="x-sheet-slide-up bg-[#16181c] border border-white/[0.08] rounded-[28px] w-full max-w-lg h-[78dvh] max-h-[82dvh] sm:h-auto sm:max-h-[75vh] flex flex-col shadow-[0_20px_60px_rgba(0,0,0,0.75)] overflow-hidden"
            >
              {/* Sheet Header */}
              <div className="flex items-center justify-between px-5 pt-5 pb-3 shrink-0">
                <h2 className="font-bold text-[18px] tracking-tight text-foreground">
                  New message
                </h2>
                <button
                  type="button"
                  onClick={closeNewChatModal}
                  aria-label="Close"
                  className="p-1.5 -mr-1.5 hover:bg-white/[0.08] rounded-full text-muted hover:text-foreground transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* To: Pill Input */}
              <div className="px-4 pb-3 shrink-0">
                <div className="flex items-center gap-2 bg-[#25282e] border border-transparent focus-within:border-white/20 rounded-full px-4 h-[42px] transition-colors">
                  <span className="text-[15px] text-muted shrink-0 select-none">
                    To:
                  </span>
                  <input
                    type="text"
                    placeholder="Name or @username"
                    value={searchQuery}
                    onChange={(e) => handleSearchUsers(e.target.value)}
                    className="flex-1 bg-transparent outline-none text-[15px] text-foreground placeholder:text-muted/80 min-w-0"
                    autoFocus
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => handleSearchUsers("")}
                      aria-label="Clear search"
                      className="text-muted hover:text-foreground shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {errorMessage && (
                <div className="mx-4 mb-2 rounded-xl bg-red-500/10 border border-red-500/20 px-3.5 py-2 flex items-center gap-2 text-red-500 text-xs shrink-0">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Scrollable User List */}
              <div className="flex-1 overflow-y-auto no-scrollbar px-2 pb-4 min-h-0">
                {(!searchQuery.trim() &&
                  loadingSuggested &&
                  suggestedUsers.length === 0) ||
                (searchQuery.trim() &&
                  searching &&
                  displayedNewChatUsers.length === 0) ? (
                  <UserListSkeleton count={5} compact />
                ) : displayedNewChatUsers.length === 0 ? (
                  <div className="text-center px-6 py-10 text-muted text-[14px]">
                    {searchQuery.trim()
                      ? `No users found matching "${searchQuery.trim()}"`
                      : "Search by name or @username to start a conversation"}
                  </div>
                ) : (
                  displayedNewChatUsers.map((u) => (
                    <button
                      type="button"
                      key={u.id}
                      onClick={() => startConversationWith(u)}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-white/[0.06] active:bg-white/[0.1] cursor-pointer transition-colors text-left"
                    >
                      <ChatAvatar
                        src={u.avatar_url}
                        name={u.display_name || u.username}
                        className="w-10 h-10 text-sm"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-[15px] leading-tight truncate flex items-center gap-1 text-foreground">
                          <UserNameWithRole
                            displayName={u.display_name || u.username}
                            role={u.role}
                            nameStyle={u.name_style}
                          />
                        </div>
                        <div className="text-[14px] text-muted leading-tight truncate mt-0.5">
                          @{u.username}
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Mobile Navigation Drawer */}
        <MobileDrawer
          isOpen={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          currentUser={currentUser}
          onOpenAuth={() => setAuthModalOpen(true)}
          onLogout={() => {
            logout();
            setConversations([]);
            setActiveConvId(null);
          }}
        />

        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={(u) => {
            setCurrentUser(u);
            loadConversations();
          }}
        />
    </>
  );
}
