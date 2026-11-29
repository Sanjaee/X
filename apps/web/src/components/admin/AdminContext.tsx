"use client";

import React, { createContext, useContext } from "react";
import { User } from "@/types";

export interface AdminContextType {
  currentUser: User | null;
  isOwner: boolean;
  showStatus: (type: "success" | "error", text: string) => void;
  refreshTrigger: number;
  triggerRefresh: () => void;
  pendingManualCount: number;
  refreshPendingCount: () => Promise<void>;
}

const AdminContext = createContext<AdminContextType | null>(null);

export function AdminContextProvider({
  value,
  children,
}: {
  value: AdminContextType;
  children: React.ReactNode;
}) {
  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function useAdminContext() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error("useAdminContext must be used inside /admin/layout");
  return ctx;
}
