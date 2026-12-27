"use client";

import { useState, type ReactNode } from "react";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { CommandSearch } from "@/components/layout/command-search";
import { GlobalYearProvider } from "@/components/layout/global-year-provider";
import { SessionKeepAlive } from "@/components/layout/session-keep-alive";
import { TopHeader } from "@/components/layout/top-header";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { SessionStaff } from "@/lib/auth";

interface AppShellProps {
  staff: SessionStaff;
  openTicketsCount: number;
  availableYears?: number[];
  children: ReactNode;
}

export function AppShell({
  staff,
  openTicketsCount,
  availableYears,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);

  return (
    <GlobalYearProvider availableYears={availableYears}>
      <div className="ui-canvas flex h-dvh overflow-hidden print:h-auto print:overflow-visible print:bg-white">
        <div className="ui-app-window flex min-h-0 min-w-0 flex-1 overflow-hidden print:block print:overflow-visible">
          <div className="hidden h-full md:block print:hidden">
            <AppSidebar
              collapsed={collapsed}
              onToggleCollapse={() => setCollapsed((c) => !c)}
              openTicketsCount={openTicketsCount}
            />
          </div>

          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetContent
              side="left"
              className="ui-sidebar w-[264px] max-w-[85vw] border-none p-0 print:hidden"
              showCloseButton={false}
            >
              <AppSidebar
                collapsed={false}
                onToggleCollapse={() => {}}
                openTicketsCount={openTicketsCount}
                onNavigate={() => setMobileOpen(false)}
              />
            </SheetContent>
          </Sheet>

          <div className="ui-main-pane flex min-w-0 flex-1 flex-col overflow-hidden print:overflow-visible">
            <div className="print:hidden">
              <TopHeader
                staff={staff}
                onOpenSearch={() => setSearchOpen(true)}
                onOpenScan={() => setScanOpen(true)}
                onOpenMobileMenu={() => setMobileOpen(true)}
              />
            </div>
            <main className="flex-1 overflow-y-auto px-3 py-4 sm:px-4 sm:py-5 md:px-6 md:py-6 print:overflow-visible print:p-0">
              <div className="mx-auto w-full max-w-[1600px] space-y-5 print:max-w-none print:space-y-0">{children}</div>
            </main>
          </div>
        </div>

        <CommandSearch
          open={searchOpen}
          onOpenChange={setSearchOpen}
          scanOpen={scanOpen}
          onScanOpenChange={setScanOpen}
        />
        <SessionKeepAlive enabled={!staff.isDevBypass} />
      </div>
    </GlobalYearProvider>
  );
}
