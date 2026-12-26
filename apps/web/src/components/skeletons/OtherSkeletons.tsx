"use client";

import React from "react";
import { PostCardSkeleton } from "./FeedSkeleton";

export function PostListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div role="status" aria-label="Loading posts" className="flex flex-col">
      {Array.from({ length: count }).map((_, i) => (
        <PostCardSkeleton key={i} />
      ))}
      <span className="sr-only">Loading posts...</span>
    </div>
  );
}

export function UserListSkeleton({
  count = 6,
  compact = false,
}: {
  count?: number;
  compact?: boolean;
}) {
  return (
    <div
      role="status"
      aria-label="Loading users"
      className={compact ? "flex flex-col" : "flex flex-col divide-y divide-border"}
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className={
            compact
              ? "px-3 py-2.5 flex items-center gap-3 animate-pulse"
              : "p-4 flex items-start justify-between gap-3 animate-pulse"
          }
        >
          <div className={compact ? "flex items-center gap-3 min-w-0 flex-1" : "flex items-start gap-3 min-w-0 flex-1"}>
            <div className={compact ? "w-10 h-10 rounded-full bg-muted/25 shrink-0" : "w-11 h-11 rounded-full bg-muted/25 shrink-0"} />
            <div className="flex-1 min-w-0 flex flex-col gap-1.5 pt-0.5">
              <div className="w-32 h-3.5 bg-muted/25 rounded-md" />
              <div className="w-20 h-3 bg-muted/15 rounded-md" />
              {!compact && <div className="w-3/4 h-3 bg-muted/15 rounded-md mt-1" />}
            </div>
          </div>
          {!compact && <div className="w-20 h-8 rounded-full bg-muted/20 shrink-0" />}
        </div>
      ))}
      <span className="sr-only">Loading users...</span>
    </div>
  );
}

export function NotificationListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading notifications"
      className="flex flex-col divide-y divide-border"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="px-4 py-3.5 flex gap-3 animate-pulse">
          <div className="w-7 flex justify-end pt-0.5 shrink-0">
            <div className="w-5 h-5 rounded-full bg-muted/20" />
          </div>
          <div className="flex-1 flex flex-col gap-2">
            <div className="w-8 h-8 rounded-full bg-muted/25" />
            <div className="w-2/3 h-3.5 bg-muted/20 rounded-md" />
            <div className="w-1/2 h-3 bg-muted/15 rounded-md" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading notifications...</span>
    </div>
  );
}

export function ConversationListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading conversations"
      className="flex flex-col divide-y divide-border/70"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="px-4 py-3.5 flex items-center gap-3 animate-pulse">
          <div className="w-12 h-12 rounded-full bg-muted/25 shrink-0" />
          <div className="flex-1 flex flex-col gap-1.5 min-w-0">
            <div className="w-28 h-3.5 bg-muted/25 rounded-md" />
            <div className="w-20 h-3 bg-muted/15 rounded-md" />
            <div className="w-3/4 h-3 bg-muted/15 rounded-md" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading conversations...</span>
    </div>
  );
}

export function ChatThreadSkeleton() {
  const widths = ["w-44", "w-56", "w-36", "w-60", "w-40"];
  return (
    <div
      role="status"
      aria-label="Loading messages"
      className="p-4 flex flex-col gap-3 animate-pulse"
    >
      {widths.map((w, idx) => {
        const isRight = idx % 2 === 1;
        return (
          <div
            key={idx}
            className={`${w} max-w-[75%] h-11 rounded-2xl ${
              isRight
                ? "self-end bg-brand/20 rounded-br-sm"
                : "self-start bg-muted/20 rounded-bl-sm"
            }`}
          />
        );
      })}
      <span className="sr-only">Loading messages...</span>
    </div>
  );
}

export function TrendListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading trends"
      className="flex flex-col divide-y divide-border"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="p-4 flex justify-between items-start animate-pulse">
          <div className="flex flex-col gap-1.5 flex-1">
            <div className="w-24 h-3 bg-muted/15 rounded-md" />
            <div className="w-40 h-4 bg-muted/25 rounded-md" />
            <div className="w-20 h-3 bg-muted/15 rounded-md" />
          </div>
          <div className="w-4 h-4 bg-muted/15 rounded-full" />
        </div>
      ))}
      <span className="sr-only">Loading trends...</span>
    </div>
  );
}

export function ProfileBodySkeleton() {
  return (
    <div role="status" aria-label="Loading profile" className="flex flex-col animate-pulse">
      <div className="w-full h-[200px] bg-muted/15" />
      <div className="px-4 pb-4 border-b border-border">
        <div className="flex justify-between items-end relative -mt-[68px] mb-3">
          <div className="w-[136px] h-[136px] rounded-full border-4 border-background bg-muted/25 shrink-0" />
          <div className="w-24 h-9 rounded-full bg-muted/20 mb-2" />
        </div>
        <div className="flex flex-col gap-1.5 mb-3">
          <div className="w-36 h-5 bg-muted/25 rounded-md" />
          <div className="w-24 h-3.5 bg-muted/15 rounded-md" />
        </div>
        <div className="flex flex-col gap-2 mb-3">
          <div className="w-full h-3.5 bg-muted/15 rounded-md" />
          <div className="w-3/4 h-3.5 bg-muted/15 rounded-md" />
        </div>
        <div className="flex items-center gap-4 mb-3">
          <div className="w-24 h-3 bg-muted/15 rounded-md" />
          <div className="w-28 h-3 bg-muted/15 rounded-md" />
        </div>
        <div className="flex items-center gap-4">
          <div className="w-20 h-3.5 bg-muted/20 rounded-md" />
          <div className="w-20 h-3.5 bg-muted/20 rounded-md" />
        </div>
      </div>
      <div className="flex border-b border-border h-[53px]">
        {["Posts", "Replies", "Reposts", "Media", "Likes"].map((t, idx) => (
          <div key={t} className="flex-1 flex justify-center items-center">
            <div className={`h-4 rounded-md ${idx === 0 ? "w-12 bg-muted/30" : "w-10 bg-muted/20"}`} />
          </div>
        ))}
      </div>
      <PostCardSkeleton />
      <PostCardSkeleton />
      <PostCardSkeleton />
      <span className="sr-only">Loading profile...</span>
    </div>
  );
}

export function PostDetailBodySkeleton() {
  return (
    <div role="status" aria-label="Loading post" className="flex flex-col">
      <div className="p-4 border-b border-border flex flex-col gap-3 animate-pulse">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-muted/25 shrink-0" />
          <div className="flex flex-col gap-1.5 flex-1">
            <div className="w-28 h-4 bg-muted/25 rounded-md" />
            <div className="w-20 h-3 bg-muted/15 rounded-md" />
          </div>
        </div>
        <div className="flex flex-col gap-2 pt-1">
          <div className="w-full h-4 bg-muted/20 rounded-md" />
          <div className="w-full h-4 bg-muted/20 rounded-md" />
          <div className="w-3/5 h-4 bg-muted/15 rounded-md" />
        </div>
        <div className="py-2 border-b border-border/60">
          <div className="w-44 h-3 bg-muted/15 rounded-md" />
        </div>
        <div className="flex gap-4 py-1 border-b border-border/60">
          <div className="w-16 h-3.5 bg-muted/20 rounded-md" />
          <div className="w-16 h-3.5 bg-muted/20 rounded-md" />
          <div className="w-16 h-3.5 bg-muted/20 rounded-md" />
        </div>
        <div className="flex justify-around py-1">
          <div className="w-5 h-5 bg-muted/15 rounded-md" />
          <div className="w-5 h-5 bg-muted/15 rounded-md" />
          <div className="w-5 h-5 bg-muted/15 rounded-md" />
          <div className="w-5 h-5 bg-muted/15 rounded-md" />
          <div className="w-5 h-5 bg-muted/15 rounded-md" />
        </div>
      </div>
      <PostCardSkeleton />
      <PostCardSkeleton />
      <span className="sr-only">Loading post...</span>
    </div>
  );
}

export function CardGridSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading options"
      className={`grid gap-4 animate-pulse ${
        count === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-3"
      }`}
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-[#2f3336] bg-[#16181c]/70 p-5 flex flex-col gap-3"
        >
          <div className="w-24 h-4 bg-white/10 rounded-md" />
          <div className="w-32 h-7 bg-white/15 rounded-md" />
          <div className="space-y-2 pt-2">
            <div className="w-full h-3 bg-white/10 rounded-md" />
            <div className="w-4/5 h-3 bg-white/10 rounded-md" />
            <div className="w-3/5 h-3 bg-white/10 rounded-md" />
          </div>
          <div className="w-full h-10 bg-white/10 rounded-full mt-3" />
        </div>
      ))}
      <span className="sr-only">Loading...</span>
    </div>
  );
}

export function AdminBlockSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="w-full space-y-3 p-4 animate-pulse"
    >
      <div className="h-6 w-48 rounded-md bg-muted/25" />
      <div className="rounded-2xl border border-border overflow-hidden divide-y divide-border/70">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="px-4 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className="w-8 h-8 rounded-full bg-muted/20 shrink-0" />
              <div className="space-y-1.5 flex-1 max-w-sm">
                <div className="h-3.5 w-2/3 rounded bg-muted/25" />
                <div className="h-3 w-1/2 rounded bg-muted/15" />
              </div>
            </div>
            <div className="h-6 w-20 rounded-full bg-muted/20 shrink-0" />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading...</span>
    </div>
  );
}

export function NotificationsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading notifications"
      className="w-full sm:w-[600px] border-r border-border min-h-screen flex flex-col"
    >
      <div className="sticky top-0 bg-background/80 backdrop-blur-md border-b border-border h-[53px] flex items-center justify-between px-4 z-10">
        <div className="w-28 h-5 bg-muted/25 rounded-md" />
        <div className="w-5 h-5 bg-muted/20 rounded-full" />
      </div>
      <div className="flex border-b border-border h-[53px]">
        {["All", "Mentions"].map((t, i) => (
          <div key={t} className="flex-1 flex justify-center items-center">
            <div className={`h-4 rounded-md ${i === 0 ? "w-10 bg-muted/30" : "w-16 bg-muted/20"}`} />
          </div>
        ))}
      </div>
      <NotificationListSkeleton count={6} />
    </div>
  );
}

export function ExploreSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading explore"
      className="w-full sm:w-[600px] border-r border-border min-h-screen flex flex-col"
    >
      <div className="sticky top-0 bg-background/80 backdrop-blur-md border-b border-border h-[53px] flex items-center px-4 gap-3 z-10">
        <div className="flex-1 h-9 rounded-full bg-muted/15" />
        <div className="w-5 h-5 bg-muted/20 rounded-full" />
      </div>
      <TrendListSkeleton count={5} />
    </div>
  );
}

export function MessagesSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading messages"
      className="flex-1 flex border-r border-border min-h-screen"
    >
      <div className="w-full sm:w-[380px] sm:border-r border-border flex flex-col">
        <div className="h-[53px] border-b border-border flex items-center justify-between px-4">
          <div className="w-24 h-5 bg-muted/25 rounded-md" />
          <div className="w-6 h-6 bg-muted/20 rounded-full" />
        </div>
        <div className="p-3 sm:border-b border-border">
          <div className="h-9 rounded-full bg-muted/15" />
        </div>
        <ConversationListSkeleton count={6} />
      </div>
      <div className="hidden sm:flex flex-1 items-center justify-center">
        <div className="flex flex-col items-center gap-2 animate-pulse">
          <div className="w-40 h-5 bg-muted/20 rounded-md" />
          <div className="w-56 h-3.5 bg-muted/15 rounded-md" />
        </div>
      </div>
      <span className="sr-only">Loading messages...</span>
    </div>
  );
}
