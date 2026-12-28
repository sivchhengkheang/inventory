"use client";

import { createContext, useContext, type ReactNode } from "react";

export type ClientStaffRole =
  | "ADMIN"
  | "COORDINATOR"
  | "WAREHOUSE"
  | "TECHNICIAN"
  | "USER";

interface StaffRoleContextValue {
  role: ClientStaffRole;
  isAdmin: boolean;
  canManageInventory: boolean;
}

const StaffRoleContext = createContext<StaffRoleContextValue>({
  role: "ADMIN",
  isAdmin: true,
  canManageInventory: true,
});

export function StaffRoleProvider({
  role,
  children,
}: {
  role: ClientStaffRole;
  children: ReactNode;
}) {
  const value: StaffRoleContextValue = {
    role,
    isAdmin: role === "ADMIN",
    canManageInventory: role === "ADMIN" || role === "WAREHOUSE",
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
