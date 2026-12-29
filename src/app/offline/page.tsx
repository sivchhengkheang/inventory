"use client";

import Image from "next/image";
import { RefreshCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import logo from "../../../public/koompi-stock-logo.png";

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[#f2f2f7] px-6 text-center">
      <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-sm ring-1 ring-black/[0.05]">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-50 ring-1 ring-slate-200/70">
          <Image
            src={logo}
            alt="KOOMPI Stock"
            className="h-10 w-10 object-contain"
            priority
          />
        </div>
        <div className="mx-auto mb-3 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700">
          <WifiOff className="h-3.5 w-3.5" />
          No Internet Connection
        </div>
        <h1 className="text-[18px] font-semibold tracking-tight text-slate-900 uppercase">
          You&apos;re Offline
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-slate-500">
          KOOMPI Stock needs an active connection to load live inventory,
          deployment, and repair records.
        </p>
        <Button
          type="button"
          className="mt-5 h-10 w-full gap-2 rounded-xl bg-[#021C3C] text-sm font-medium text-white hover:bg-[#021C3C]/90"
          onClick={() => window.location.reload()}
        >
          <RefreshCw className="h-4 w-4" />
          Try Again
        </Button>
      </div>
    </main>
  );
}
