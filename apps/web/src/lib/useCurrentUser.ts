"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useCallback } from "react";
import { User } from "@/types";
import {
  apiRequest,
  getStoredToken,
  getStoredUser,
  setStoredToken,
  setStoredUser,
} from "@/lib/api";
import { saveAccountSession, removeSavedAccount } from "@/lib/accounts";

let authListenerRefCount = 0;
let attachedAuthListener: (() => void) | null = null;
let attachedStorageListener: ((e: StorageEvent) => void) | null = null;
let sharedQueryClient: ReturnType<typeof useQueryClient> | null = null;

function subscribeAuthEvents(queryClient: ReturnType<typeof useQueryClient>) {
  sharedQueryClient = queryClient;
  authListenerRefCount += 1;
  if (authListenerRefCount === 1 && typeof window !== "undefined") {
    attachedAuthListener = () => {
      const qc = sharedQueryClient;
      if (!qc) return;
      const storedUser = getStoredUser();
      if (storedUser) {
        qc.setQueryData(["currentUser"], storedUser);
      }
      void qc.invalidateQueries({ queryKey: ["currentUser"] });
    };
    attachedStorageListener = (e: StorageEvent) => {
      if (e.key === "x_session_token" || e.key === "x_session_user" || e.key === null) {
        attachedAuthListener?.();
      }
    };
    window.addEventListener("x_auth_state_change", attachedAuthListener);
    window.addEventListener("storage", attachedStorageListener);
  }
  return () => {
    authListenerRefCount = Math.max(0, authListenerRefCount - 1);
    if (authListenerRefCount === 0 && typeof window !== "undefined") {
      if (attachedAuthListener) {
        window.removeEventListener("x_auth_state_change", attachedAuthListener);
        attachedAuthListener = null;
      }
      if (attachedStorageListener) {
        window.removeEventListener("storage", attachedStorageListener);
        attachedStorageListener = null;
      }
      sharedQueryClient = null;
    }
  };
}

export function useCurrentUser() {
  const queryClient = useQueryClient();

  const { data: currentUser = null, isLoading, refetch } = useQuery<User | null>({
    queryKey: ["currentUser"],
    queryFn: async () => {
      const token = getStoredToken();
      if (!token) {
        setStoredUser(null);
        return null;
      }
      try {
        const user = await apiRequest<User>("/me");
        setStoredUser(user);
        saveAccountSession(token, user);
        return user;
      } catch (err) {
        setStoredUser(null);
        const existingUser = getStoredUser() as User | null;
        if (existingUser?.id) {
          removeSavedAccount(existingUser.id);
        }
        setStoredToken(null);
        return null;
      }
    },
    initialData: () => null,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    // Populate client cache from storage cleanly after hydration to avoid React #418 SSR mismatch
    const cached = getStoredUser();
    if (cached && !queryClient.getQueryData(["currentUser"])) {
      queryClient.setQueryData(["currentUser"], cached);
    }
  }, [queryClient]);

  useEffect(() => subscribeAuthEvents(queryClient), [queryClient]);

  const logout = useCallback(async () => {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } catch {}
    try {
      const { signOut } = await import("next-auth/react");
      await signOut({ redirect: false });
    } catch {}
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem("x_handled_mfa_token");
    }
    const existingUser = getStoredUser() as User | null;
    if (existingUser?.id) {
      removeSavedAccount(existingUser.id);
    }
    setStoredToken(null);
    setStoredUser(null);
    queryClient.setQueryData(["currentUser"], null);
    queryClient.clear();
    window.dispatchEvent(new Event("x_auth_state_change"));
  }, [queryClient]);

  const updateUser = useCallback(
    (updated: User | null) => {
      setStoredUser(updated);
      queryClient.setQueryData(["currentUser"], updated);
    },
    [queryClient]
  );

  return {
    currentUser,
    isLoading: isLoading && !currentUser,
    logout,
    updateUser,
    refetchUser: refetch,
  };
}
