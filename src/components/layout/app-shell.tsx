"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { CommandSearch } from "@/components/layout/command-search";
import { GlobalYearProvider } from "@/components/layout/global-year-provider";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { PullToRefresh } from "@/components/layout/pull-to-refresh";
import { SessionKeepAlive } from "@/components/layout/session-keep-alive";
import { StaffRoleProvider } from "@/components/layout/staff-role-provider";
import { TopHeader } from "@/components/layout/top-header";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { SessionStaff } from "@/lib/auth";

const SIDEBAR_COLLAPSED_STORAGE_KEY = "koompi:sidebar-collapsed";

interface AppShellProps {
  staff: SessionStaff;
  canManageTeam: boolean;
  openTicketsCount: number;
  availableYears?: number[];
  children: ReactNode;
}

export function AppShell({
  staff,
  canManageTeam,
  openTicketsCount,
  availableYears,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const mainScrollRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY);
      if (saved === "1") {
        queueMicrotask(() => setCollapsed(true));
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  function handleToggleCollapse() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          SIDEBAR_COLLAPSED_STORAGE_KEY,
          next ? "1" : "0",
        );
      } catch {
        // Ignore storage access errors
      }
      return next;
    });
  }

  return (
    <StaffRoleProvider
      role={staff.role}
      staffId={staff.id || staff.sub || staff.email || undefined}
      canManageTeam={canManageTeam}
    >
      <GlobalYearProvider availableYears={availableYears}>
      <div className="ui-canvas flex h-dvh overflow-hidden print:h-auto print:overflow-visible print:bg-white">
        <div className="hidden h-full md:block print:hidden">
          <AppSidebar
            collapsed={collapsed}
            onToggleCollapse={handleToggleCollapse}
            openTicketsCount={openTicketsCount}
          />
        </div>

        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent
            side="left"
            className="ui-sidebar max-w-[65vw] border-none p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] data-[side=left]:w-[224px] print:hidden"
            showCloseButton={false}
          >
            <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
            <AppSidebar
              collapsed={false}
              onToggleCollapse={() => {}}
              openTicketsCount={openTicketsCount}
              onNavigate={() => setMobileOpen(false)}
              mobileMore
            />
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden print:overflow-visible">
          <div className="print:hidden">
            <TopHeader
              staff={staff}
              onOpenSearch={() => setSearchOpen(true)}
              onOpenScan={() => setScanOpen(true)}
            />
          </div>
          <main
            ref={mainScrollRef}
            className="flex-1 overflow-y-auto overscroll-y-contain px-2.5 py-2.5 pb-[calc(4rem+env(safe-area-inset-bottom))] sm:px-4 sm:py-4 sm:pb-[calc(4rem+env(safe-area-inset-bottom))] md:px-6 md:py-6 md:pb-6 md:overscroll-y-auto print:overflow-visible print:p-0"
          >
            <PullToRefresh scrollRef={mainScrollRef}>
              <div className="mx-auto w-full max-w-[1600px] space-y-2.5 md:space-y-5 print:max-w-none print:space-y-0">{children}</div>
            </PullToRefresh>
          </main>
        </div>

        <MobileBottomNav
          openTicketsCount={openTicketsCount}
          onOpenMore={() => setMobileOpen(true)}
        />

        <CommandSearch
          open={searchOpen}
          onOpenChange={setSearchOpen}
          scanOpen={scanOpen}
          onScanOpenChange={setScanOpen}
        />
        <SessionKeepAlive enabled={!staff.isDevBypass} />
      </div>
    </GlobalYearProvider>
    </StaffRoleProvider>
  );
}
