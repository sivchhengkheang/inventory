"use client";

import { createContext, useContext, type ReactNode } from "react";

export type ClientStaffRole =
  | "ADMIN"
  | "MANAGER"
  | "TECHNICIAN"
  | "USER";

interface StaffRoleContextValue {
  role: ClientStaffRole;
  staffId?: string;
  isAdmin: boolean;
  canManageTeam: boolean;
  canManageInventory: boolean;
}

const StaffRoleContext = createContext<StaffRoleContextValue>({
  role: "ADMIN",
  staffId: undefined,
  isAdmin: true,
  canManageTeam: true,
  canManageInventory: true,
});

export function StaffRoleProvider({
  role,
  staffId,
  canManageTeam = false,
  children,
}: {
  role: ClientStaffRole;
  staffId?: string;
  canManageTeam?: boolean;
  children: ReactNode;
}) {
  const value: StaffRoleContextValue = {
    role,
    staffId,
    isAdmin: role === "ADMIN",
    canManageTeam,
    canManageInventory: role === "ADMIN" || role === "MANAGER",
  };
  return (
    <StaffRoleContext.Provider value={value}>
      {children}
    </StaffRoleContext.Provider>
  );
}

export function useStaffRole() {
  return useContext(StaffRoleContext);
}
