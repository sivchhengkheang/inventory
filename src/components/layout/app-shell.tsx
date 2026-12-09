"use client";

import { useState, type ReactNode } from "react";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { CommandSearch } from "@/components/layout/command-search";
import { TopHeader } from "@/components/layout/top-header";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { SessionStaff } from "@/lib/auth";

interface AppShellProps {
  staff: SessionStaff;
  openTicketsCount: number;
  children: ReactNode;
}

export function AppShell({
  staff,
  openTicketsCount,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <div className="ui-canvas flex h-screen overflow-hidden">
      <div className="hidden h-full md:block">
        <AppSidebar
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((c) => !c)}
          openTicketsCount={openTicketsCount}
        />
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="ui-sidebar w-64 border-none p-0" showCloseButton={false}>
          <AppSidebar
            collapsed={false}
            onToggleCollapse={() => {}}
            openTicketsCount={openTicketsCount}
            onNavigate={() => setMobileOpen(false)}
          />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopHeader
          staff={staff}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenMobileMenu={() => setMobileOpen(true)}
        />
        <main className="flex-1 overflow-y-auto p-5 md:p-6">
          <div className="w-full space-y-5">{children}</div>
        </main>
      </div>

      <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
  );
}
