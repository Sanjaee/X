"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  Search,
  Bell,
  MessageCircle,
  SquarePen,
  Users,
} from "lucide-react";
import { useRealtime } from "@/lib/useRealtime";
import { useMobileScrollChrome } from "@/lib/useMobileScrollChrome";
import { cn } from "@/lib/utils";

interface MobileBottomNavProps {
  onOpenComposer: () => void;
}

type NavKey = "home" | "search" | "communities" | "notifications" | "messages";

export function MobileBottomNav({ onOpenComposer }: MobileBottomNavProps) {
  const pathname = usePathname();
  const { unreadNotifCount, unreadMessageCount } = useRealtime();
  const { isCollapsed, expandChrome } = useMobileScrollChrome();

  const isHome = pathname === "/";
  const isSearch = pathname.startsWith("/search") || pathname.startsWith("/explore");
  const isCommunities = pathname.startsWith("/communities");
  const isNotifs = pathname.startsWith("/notifications");
  const isMessages = pathname.startsWith("/messages");

  const activeKey: NavKey = isSearch
    ? "search"
    : isCommunities
    ? "communities"
    : isNotifs
    ? "notifications"
    : isMessages
    ? "messages"
    : "home";

  const items: Array<{
    key: NavKey;
    href: string;
    label: string;
    isActive: boolean;
    badge?: number;
    showHomeDot?: boolean;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      key: "home",
      href: "/",
      label: "Home",
      isActive: isHome || activeKey === "home",
      showHomeDot: isHome,
      Icon: Home,
    },
    {
      key: "search",
      href: "/search",
      label: "Search",
      isActive: isSearch,
      Icon: Search,
    },
    {
      key: "communities",
      href: "/communities",
      label: "Communities",
      isActive: isCommunities,
      Icon: Users,
    },
    {
      key: "notifications",
      href: "/notifications",
      label: "Notifications",
      isActive: isNotifs,
      badge: unreadNotifCount,
      Icon: Bell,
    },
    {
      key: "messages",
      href: "/messages",
      label: "Messages",
      isActive: isMessages,
      badge: unreadMessageCount,
      Icon: MessageCircle,
    },
  ];

  const activeItem = items.find((item) => item.key === activeKey) ?? items[0];

  const glassSurface =
    "bg-white/85 dark:bg-[#0d0e11]/80 backdrop-blur-2xl border border-black/10 dark:border-white/[0.14] shadow-[0_8px_32px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.12)]";

  return (
    <div className="sm:hidden x-mobile-bottom-chrome">
      {/* Floating Compose Button (hidden on /messages; matches X) */}
      {!isMessages && (
        <button
          type="button"
          onClick={onOpenComposer}
          aria-label="New post"
          className={cn(
            "fixed z-40 rounded-full flex items-center justify-center",
            "bg-[#0f1419] text-white dark:bg-[#eff3f4] dark:text-[#0f1419]",
            "border border-black/10 dark:border-white/15 shadow-[0_6px_24px_rgba(0,0,0,0.45)]",
            "active:scale-95 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus:outline-none",
            isCollapsed
              ? "bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] right-3 w-[48px] h-[48px]"
              : "bottom-[calc(4.85rem+env(safe-area-inset-bottom,0px))] right-3.5 w-[50px] h-[50px]"
          )}
        >
          <SquarePen className={cn("transition-all duration-300", isCollapsed ? "w-[21px] h-[21px]" : "w-[22px] h-[22px]")} strokeWidth={2.2} />
        </button>
      )}

      {/* Floating Liquid Glass Bottom Nav Pill */}
      <nav
        aria-label="Mobile navigation"
        className={cn(
          "fixed left-3 z-40 rounded-full select-none overflow-hidden",
          "transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          glassSurface,
          isCollapsed
            ? "bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] w-[48px] h-[48px]"
            : "bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] right-3 h-[56px] px-1.5 flex items-center justify-around"
        )}
      >
        {isCollapsed ? (
          <button
            type="button"
            onClick={expandChrome}
            aria-label="Expand navigation bar"
            className="w-full h-full flex items-center justify-center text-foreground active:scale-90 transition-transform"
          >
            <div className="relative flex items-center justify-center">
              <activeItem.Icon className="w-[23px] h-[23px] stroke-[2.4]" />
              {activeItem.showHomeDot && (
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-brand" />
              )}
              {Boolean(activeItem.badge && activeItem.badge > 0) && (
                <span className="absolute -top-1.5 -right-2 bg-brand text-white text-[9px] font-extrabold px-1 rounded-full min-w-[15px] h-[15px] flex items-center justify-center shadow">
                  {activeItem.badge! > 9 ? "9+" : activeItem.badge}
                </span>
              )}
            </div>
          </button>
        ) : (
          items.map(({ key, href, label, isActive, badge, showHomeDot, Icon }) => (
            <Link
              key={key}
              href={href}
              aria-label={label}
              aria-current={isActive ? "page" : undefined}
              className="flex-1 flex items-center justify-center h-[44px] rounded-full transition-colors"
            >
              <div
                className={cn(
                  "relative flex items-center justify-center w-[46px] h-[38px] rounded-full transition-all duration-200",
                  isActive
                    ? "bg-black/[0.08] dark:bg-white/[0.12] text-foreground"
                    : "text-foreground/75 hover:text-foreground"
                )}
              >
                <Icon
                  className={cn(
                    "w-[23px] h-[23px] transition-all",
                    isActive ? "stroke-[2.5]" : "stroke-[1.9]"
                  )}
                />
                {showHomeDot && (
                  <span className="absolute top-1.5 right-2.5 w-1.5 h-1.5 rounded-full bg-brand" />
                )}
                {Boolean(badge && badge > 0) && (
                  <span className="absolute top-0.5 right-1 bg-brand text-white text-[9px] font-extrabold px-1 rounded-full min-w-[15px] h-[15px] flex items-center justify-center shadow">
                    {badge! > 9 ? "9+" : badge}
                  </span>
                )}
              </div>
            </Link>
          ))
        )}
      </nav>
    </div>
  );
}
