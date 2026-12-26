"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { signIn } from "next-auth/react";
import {
  Plus,
  User as UserIcon,
  BadgeCheck,
  Users,
  Bookmark,
  Compass,
  ShieldCheck,
  Settings,
  LogOut,
  X,
  Check,
  Loader2,
} from "lucide-react";
import { User } from "@/types";
import { UserNameWithRole } from "@/components/ui/UserNameWithRole";
import { formatNumber, cn } from "@/lib/utils";
import { useUpgradeModal } from "@/components/subscription/UpgradeModalContext";
import { getStoredToken } from "@/lib/api";
import {
  ADDING_ACCOUNT_FLAG,
  MAX_SAVED_ACCOUNTS,
  SavedAccount,
  getSavedAccounts,
  saveAccountSession,
  switchToSavedAccount,
  revokeAllSavedAccounts,
} from "@/lib/accounts";

interface MobileDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onOpenAuth: () => void;
  onLogout: () => void;
}

function DrawerAvatar({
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
          "rounded-full object-cover border border-white/15 shrink-0",
          className
        )}
      />
    );
  }

  return (
    <div
      className={cn(
        "rounded-full bg-[#1d1f23] border border-white/15 text-[#e7e9ea] font-bold flex items-center justify-center shrink-0 select-none uppercase",
        className
      )}
    >
      {(name || "?").trim().charAt(0) || "?"}
    </div>
  );
}

export function MobileDrawer({
  isOpen,
  onClose,
  currentUser,
  onOpenAuth,
  onLogout,
}: MobileDrawerProps) {
  const { openUpgradeModal } = useUpgradeModal();
  const queryClient = useQueryClient();

  const [mounted, setMounted] = useState(false);
  const [accountsSheetOpen, setAccountsSheetOpen] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
  const [addingAccount, setAddingAccount] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Keep body scroll locked while drawer or accounts sheet is open
  useEffect(() => {
    if (isOpen || accountsSheetOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen, accountsSheetOpen]);

  // Keep saved accounts list up to date whenever user opens the accounts sheet
  const refreshSavedAccounts = () => {
    const activeToken = getStoredToken();
    if (activeToken && currentUser) {
      const updated = saveAccountSession(activeToken, currentUser);
      setSavedAccounts(updated);
      return;
    }
    setSavedAccounts(getSavedAccounts());
  };

  const handleOpenAccountsSheet = () => {
    if (!currentUser) {
      onClose();
      onOpenAuth();
      return;
    }
    refreshSavedAccounts();
    onClose();
    setAccountsSheetOpen(true);
  };

  const handleSwitchAccount = (account: SavedAccount) => {
    if (account.user.id === currentUser?.id) {
      setAccountsSheetOpen(false);
      return;
    }
    switchToSavedAccount(account);
    queryClient.clear();
    setAccountsSheetOpen(false);
  };

  const handleAddExistingAccount = async () => {
    if (addingAccount || savedAccounts.length >= MAX_SAVED_ACCOUNTS) return;
    setAddingAccount(true);
    try {
      const activeToken = getStoredToken();
      if (activeToken && currentUser) {
        saveAccountSession(activeToken, currentUser);
      }
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.setItem(ADDING_ACCOUNT_FLAG, "1");
      }
      await signIn(
        "google",
        { callbackUrl: window.location.href },
        { prompt: "select_account" }
      );
    } catch {
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.removeItem(ADDING_ACCOUNT_FLAG);
      }
      setAddingAccount(false);
    }
  };

  const handleLogoutAll = async () => {
    if (loggingOutAll) return;
    setLoggingOutAll(true);
    try {
      await revokeAllSavedAccounts();
      setSavedAccounts([]);
      setAccountsSheetOpen(false);
      onLogout();
    } finally {
      setLoggingOutAll(false);
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    if (endX - touchStartXRef.current < -60) {
      onClose();
    }
    touchStartXRef.current = null;
  };

  if (!mounted || typeof document === "undefined") return null;

  const isStaff = ["owner", "admin", "mod"].includes(
    (currentUser?.role || "").toLowerCase()
  );

  const displayAccounts: SavedAccount[] = (() => {
    if (savedAccounts.length > 0) {
      if (currentUser && !savedAccounts.some((a) => a.user.id === currentUser.id)) {
        return [{ token: getStoredToken() || "", user: currentUser, addedAt: Date.now() }, ...savedAccounts];
      }
      return savedAccounts;
    }
    if (currentUser) {
      return [{ token: getStoredToken() || "", user: currentUser, addedAt: Date.now() }];
    }
    return [];
  })();

  const itemClass =
    "flex items-center gap-5 px-2.5 py-2.5 rounded-xl text-[17px] font-bold leading-snug text-[#e7e9ea] hover:bg-white/[0.08] active:bg-white/[0.12] transition-colors w-full text-left";
  const iconClass = "w-[21px] h-[21px] stroke-[1.9] shrink-0 text-[#e7e9ea]";

  return createPortal(
    <>
      {/* Persistent Mobile Drawer Wrapper for silky open & close transitions */}
      <div
        aria-hidden={!isOpen}
        className={cn(
          "fixed inset-0 z-50 sm:hidden",
          isOpen ? "pointer-events-auto" : "pointer-events-none"
        )}
      >
        {/* Backdrop */}
        <div
          onClick={onClose}
          className={cn(
            "fixed inset-0 bg-black/60 backdrop-blur-[2px] transition-opacity duration-300 ease-out",
            isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          )}
        />

        {/* Compact Borderless Monochrome Drawer Panel */}
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className={cn(
            "fixed inset-y-0 left-0 w-[78vw] max-w-[295px] bg-[#000000] text-[#e7e9ea] shadow-2xl flex flex-col overflow-y-auto px-5 pt-4 pb-6 z-50 border-r border-white/[0.08] will-change-transform transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            isOpen ? "translate-x-0 pointer-events-auto" : "-translate-x-full pointer-events-none"
          )}
        >
          {/* Compact Profile Header */}
          <div className="flex items-center justify-between">
            {currentUser ? (
              <Link
                href={`/${currentUser.username}`}
                onClick={onClose}
                className="block shrink-0"
              >
                <DrawerAvatar
                  src={currentUser.avatar_url}
                  name={currentUser.display_name || currentUser.username}
                  className="w-10 h-10 text-sm"
                />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center shrink-0"
                aria-label="Sign in"
              >
                <UserIcon className="w-5 h-5 text-[#e7e9ea]" />
              </button>
            )}

            <button
              type="button"
              onClick={handleOpenAccountsSheet}
              aria-label={currentUser ? "Accounts" : "Add account"}
              className="w-8 h-8 rounded-full border border-white/25 flex items-center justify-center text-[#e7e9ea] hover:bg-white/10 active:scale-95 transition-all"
            >
              <Plus className="w-4 h-4 stroke-[2]" />
            </button>
          </div>

          {/* User Name, Handle & Inline Stats */}
          {currentUser ? (
            <div className="mt-2.5">
              <Link
                href={`/${currentUser.username}`}
                onClick={onClose}
                className="flex items-center gap-1 font-bold text-[16px] leading-tight text-[#e7e9ea] hover:underline"
              >
                <UserNameWithRole
                  displayName={currentUser.display_name || currentUser.username}
                  role={currentUser.role}
                  nameStyle={currentUser.name_style}
                />
              </Link>
              <div className="text-[13.5px] text-[#71767b] leading-snug mt-0.5">
                @{currentUser.username}
              </div>

              <div className="mt-2.5 flex items-center gap-4 text-[13.5px]">
                <Link
                  href={`/${currentUser.username}/following`}
                  onClick={onClose}
                  className="hover:underline flex items-center gap-1 text-[#71767b]"
                >
                  <span className="font-bold text-[#e7e9ea]">
                    {formatNumber(currentUser.following_count || 0)}
                  </span>
                  <span>Following</span>
                </Link>
                <Link
                  href={`/${currentUser.username}/followers`}
                  onClick={onClose}
                  className="hover:underline flex items-center gap-1 text-[#71767b]"
                >
                  <span className="font-bold text-[#e7e9ea]">
                    {formatNumber(currentUser.followers_count || 0)}
                  </span>
                  <span>Followers</span>
                </Link>
              </div>
            </div>
          ) : (
            <div className="mt-3">
              <h3 className="font-bold text-[16px] text-[#e7e9ea]">Welcome to X</h3>
              <p className="text-[#71767b] text-[13px] mt-0.5 mb-3">
                Sign in to post, reply, and customize your timeline.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="w-full bg-[#eff3f4] hover:bg-[#d7dbdc] text-[#0f1419] font-bold py-2 rounded-full text-[14px] transition-colors"
              >
                Sign In / Sign Up
              </button>
            </div>
          )}

          {/* Single Continuous Compact Monochrome Menu */}
          <nav className="mt-4 flex flex-col gap-0.5 -mx-2.5">
            {currentUser && (
              <Link
                href={`/${currentUser.username}`}
                onClick={onClose}
                className={itemClass}
              >
                <UserIcon className={iconClass} />
                <span>Profile</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => {
                onClose();
                openUpgradeModal();
              }}
              className={itemClass}
            >
              <BadgeCheck className={iconClass} />
              <span>Premium</span>
            </button>

            <Link
              href="/communities"
              onClick={onClose}
              className={itemClass}
            >
              <Users className={iconClass} />
              <span>Communities</span>
            </Link>

            <Link
              href="/bookmarks"
              onClick={onClose}
              className={itemClass}
            >
              <Bookmark className={iconClass} />
              <span>Bookmarks</span>
            </Link>

            <Link
              href="/explore"
              onClick={onClose}
              className={itemClass}
            >
              <Compass className={iconClass} />
              <span>Explore</span>
            </Link>

            {isStaff && (
              <Link
                href="/admin"
                onClick={onClose}
                className={itemClass}
              >
                <ShieldCheck className={iconClass} />
                <span>Admin</span>
              </Link>
            )}

            <Link
              href="/settings"
              onClick={onClose}
              className={itemClass}
            >
              <Settings className={iconClass} />
              <span>Settings and privacy</span>
            </Link>

            {currentUser && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLogout();
                }}
                className={itemClass}
              >
                <LogOut className={iconClass} />
                <span>Log out</span>
              </button>
            )}
          </nav>
        </div>
      </div>

      {/* X-Style Accounts Bottom Sheet */}
      {accountsSheetOpen && (
        <div
          onClick={() => setAccountsSheetOpen(false)}
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-2.5 sm:p-4 animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="x-sheet-slide-up bg-[#16181c] border border-white/[0.08] rounded-[28px] w-full max-w-[400px] p-4 shadow-[0_20px_60px_rgba(0,0,0,0.8)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-1 pb-1">
              <h2 className="text-[17px] font-bold tracking-tight text-foreground">
                Accounts
              </h2>
              <button
                type="button"
                onClick={() => setAccountsSheetOpen(false)}
                aria-label="Close"
                className="p-1.5 -mr-1.5 rounded-full text-muted hover:text-foreground hover:bg-white/[0.08] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Accounts List Card */}
            <div className="mt-2.5 rounded-2xl bg-[#202327]/90 border border-white/[0.06] overflow-hidden divide-y divide-white/[0.06]">
              {displayAccounts.map((acct) => {
                const isActive = acct.user.id === currentUser?.id;
                return (
                  <button
                    key={acct.user.id}
                    type="button"
                    onClick={() => handleSwitchAccount(acct)}
                    className="w-full px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.05] active:bg-white/[0.08] transition-colors text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <DrawerAvatar
                        src={acct.user.avatar_url}
                        name={acct.user.display_name || acct.user.username}
                        className="w-10 h-10 text-sm"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-[15px] text-foreground truncate leading-tight">
                          {acct.user.display_name || acct.user.username}
                        </div>
                        <div className="text-[13.5px] text-muted truncate leading-tight mt-0.5">
                          @{acct.user.username}
                        </div>
                      </div>
                    </div>

                    {isActive && (
                      <span
                        className="w-5 h-5 rounded-full bg-[#00ba7c] text-black flex items-center justify-center shrink-0"
                        aria-label="Active account"
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Add Existing Account Card */}
            <div className="mt-3 rounded-2xl bg-[#202327]/90 border border-white/[0.06] p-3 text-left">
              <button
                type="button"
                onClick={handleAddExistingAccount}
                disabled={addingAccount || displayAccounts.length >= MAX_SAVED_ACCOUNTS}
                className="w-full flex items-center justify-between gap-2 bg-white/[0.06] hover:bg-white/[0.1] active:scale-[0.99] rounded-xl px-3.5 py-2.5 transition-all disabled:opacity-50"
              >
                <span className="text-[14.5px] font-bold text-foreground">
                  Add an existing account
                </span>
                {addingAccount ? (
                  <Loader2 className="w-4 h-4 animate-spin text-muted shrink-0" />
                ) : (
                  <Plus className="w-4 h-4 text-muted shrink-0" />
                )}
              </button>
              <p className="mt-2.5 px-1 text-[12.5px] leading-snug text-muted">
                {displayAccounts.length >= MAX_SAVED_ACCOUNTS
                  ? `Maximum of ${MAX_SAVED_ACCOUNTS} accounts reached.`
                  : `If you have more than one account, you can add them and easily switch between them. You can add up to ${MAX_SAVED_ACCOUNTS} accounts.`}
              </p>
            </div>

            {/* Log Out of All Accounts Button */}
            <button
              type="button"
              onClick={handleLogoutAll}
              disabled={loggingOutAll}
              className="mt-3 w-full rounded-2xl bg-[#202327]/90 border border-white/[0.06] px-4 py-3.5 flex items-center gap-3 text-[#f4212e] hover:bg-[#f4212e]/10 active:scale-[0.99] transition-all font-bold text-[15px] disabled:opacity-50"
            >
              {loggingOutAll ? (
                <Loader2 className="w-[19px] h-[19px] animate-spin shrink-0" />
              ) : (
                <LogOut className="w-[19px] h-[19px] shrink-0" />
              )}
              <span>Log out of all accounts</span>
            </button>
          </div>
        </div>
      )}
    </>,
    document.body
  );
}
