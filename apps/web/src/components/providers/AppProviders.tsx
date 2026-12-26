"use client";

import React, { useEffect, useState } from "react";
import { SessionProvider, useSession } from "next-auth/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RealtimeProvider } from "@/lib/useRealtime";
import { setStoredToken, setStoredUser, getStoredUser } from "@/lib/api";
import { saveAccountSession, ADDING_ACCOUNT_FLAG } from "@/lib/accounts";
import { MediaViewerProvider } from "@/components/media/MediaViewerContext";
import { PhotoViewerModal } from "@/components/media/PhotoViewerModal";
import { ComposerProvider } from "@/components/composer/ComposerContext";
import { UpgradeModalProvider } from "@/components/subscription/UpgradeModalContext";
import { UpgradeModal } from "@/components/subscription/UpgradeModal";
import { AuthModal } from "@/components/auth/AuthModal";

function NextAuthSync() {
  const { data: session, status } = useSession();

  // Clean stale error query params from previous failed OAuth redirects
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.search.includes("error=OAuthCallback")) {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete("error");
        url.searchParams.delete("callbackUrl");
        window.history.replaceState({}, document.title, url.pathname + (url.search ? url.search : ""));
      } catch {}
    }
  }, []);

  useEffect(() => {
    if (status === "authenticated") {
      const sess = session as any;
      const currentToken = typeof window !== "undefined" ? localStorage.getItem("x_session_token") : null;
      const isAddingAccount =
        typeof sessionStorage !== "undefined" &&
        sessionStorage.getItem(ADDING_ACCOUNT_FLAG) === "1";

      // If user already has an active backend session token and isn't explicitly adding an account, leave session intact
      if (currentToken && !isAddingAccount) {
        return;
      }

      // If user has 2FA enabled, backend returned requires_totp and an mfa_token
      if (sess?.requiresTotp && sess?.mfaToken) {
        const handledToken = typeof sessionStorage !== "undefined" ? sessionStorage.getItem("x_handled_mfa_token") : null;
        if (handledToken === sess.mfaToken) {
          return;
        }
        if (isAddingAccount && typeof sessionStorage !== "undefined") {
          sessionStorage.removeItem(ADDING_ACCOUNT_FLAG);
        }

        setTimeout(() => {
          if (!isAddingAccount && typeof window !== "undefined" && localStorage.getItem("x_session_token")) {
            return;
          }
          window.dispatchEvent(
            new CustomEvent("x_totp_challenge_required", {
              detail: {
                mfa_token: sess.mfaToken,
                username: sess.username || "Google User",
                forceOpen: isAddingAccount,
              },
            })
          );
        }, 100);
        return;
      }

      // If user does not require TOTP, backend directly returned sessionToken
      if (sess?.sessionToken) {
        const token = sess.sessionToken;
        if (isAddingAccount) {
          if (currentToken && token === currentToken) {
            return;
          }
          if (currentToken) {
            saveAccountSession(currentToken, getStoredUser());
          }
          if (typeof sessionStorage !== "undefined") {
            sessionStorage.removeItem(ADDING_ACCOUNT_FLAG);
          }
        }
        if (sess?.backendUser) {
          setStoredUser(sess.backendUser);
          saveAccountSession(token, sess.backendUser);
        }
        setStoredToken(token);
        window.dispatchEvent(new Event("x_auth_state_change"));
      }
    }
  }, [session, status]);

  return null;
}

function GlobalAuthModal() {
  const [isOpen, setIsOpen] = useState(false);
  const [initialMode, setInitialMode] = useState<"login" | "register">("login");
  const [mfaToken, setMfaToken] = useState<string | null>(null);

  useEffect(() => {
    const handleOpen = (e: Event) => {
      // NEVER show login popup if user is already logged in
      if (typeof window !== "undefined" && localStorage.getItem("x_session_token")) {
        return;
      }
      const mode = (e as CustomEvent)?.detail?.mode || "login";
      setInitialMode(mode);
      setMfaToken(null);
      setIsOpen(true);
    };

    const handleChallenge = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      // NEVER show login popup if user is already logged in unless explicitly adding a second account
      if (!detail?.forceOpen && typeof window !== "undefined" && localStorage.getItem("x_session_token")) {
        return;
      }
      if (detail?.mfa_token) {
        setMfaToken(detail.mfa_token);
      }
      setInitialMode("login");
      setIsOpen(true);
    };

    window.addEventListener("x_open_auth_modal", handleOpen);
    window.addEventListener("x_totp_challenge_required", handleChallenge);
    return () => {
      window.removeEventListener("x_open_auth_modal", handleOpen);
      window.removeEventListener("x_totp_challenge_required", handleChallenge);
    };
  }, []);

  if (!isOpen) return null;

  return (
    <AuthModal
      isOpen={isOpen}
      initialMfaToken={mfaToken}
      onClose={() => {
        setIsOpen(false);
        setMfaToken(null);
      }}
      onSuccess={() => {
        setIsOpen(false);
        setMfaToken(null);
        window.dispatchEvent(new Event("x_auth_state_change"));
      }}
      initialMode={initialMode}
    />
  );
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
            gcTime: 5 * 60 * 1000,
            retry: 2,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <SessionProvider>
      <QueryClientProvider client={queryClient}>
        <NextAuthSync />
        <RealtimeProvider>
          <MediaViewerProvider>
            <UpgradeModalProvider>
              <ComposerProvider>
                {children}
                <PhotoViewerModal />
                <UpgradeModal />
                <GlobalAuthModal />
              </ComposerProvider>
            </UpgradeModalProvider>
          </MediaViewerProvider>
        </RealtimeProvider>
      </QueryClientProvider>
    </SessionProvider>
  );
}
