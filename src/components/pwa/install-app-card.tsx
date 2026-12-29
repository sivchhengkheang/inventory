"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  MoreVertical,
  Share,
  Smartphone,
} from "lucide-react";
import { toast } from "sonner";
import type { BeforeInstallPromptEvent } from "@/components/pwa/service-worker-register";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import logo from "../../../public/koompi-stock-logo.png";

type InstallPlatform = "android" | "ios" | "other";

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean(nav.standalone)
  );
}

function detectPlatform(): InstallPlatform {
  if (typeof window === "undefined") return "other";
  const ua = window.navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === "MacIntel" &&
      window.navigator.maxTouchPoints > 1);
  if (isIos) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "other";
}

export function InstallAppCard() {
  const [installed, setInstalled] = useState(false);
  const [platform, setPlatform] = useState<InstallPlatform>("other");
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [appUrl, setAppUrl] = useState("https://inventory.public.koompi.cloud");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const syncInitial = () => {
      setInstalled(detectStandalone());
      setPlatform(detectPlatform());
      setAppUrl(window.location.origin);
      if (window.__koompiInstallPrompt) {
        setDeferredPrompt(window.__koompiInstallPrompt);
      }
    };
    queueMicrotask(syncInitial);

    const onAvailable = () => {
      setDeferredPrompt(window.__koompiInstallPrompt ?? null);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      toast.success("KOOMPI Stock installed");
    };
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEvent;
      window.__koompiInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    window.addEventListener("koompi:install-available", onAvailable);
    window.addEventListener("koompi:app-installed", onInstalled);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    return () => {
      window.removeEventListener("koompi:install-available", onAvailable);
      window.removeEventListener("koompi:app-installed", onInstalled);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
    };
  }, []);

  async function handleInstallClick() {
    if (!deferredPrompt) {
      setGuideOpen(true);
      return;
    }
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        window.__koompiInstallPrompt = null;
        setDeferredPrompt(null);
        setInstalled(true);
      }
    } catch {
      setGuideOpen(true);
    }
  }

  async function handleCopyUrl() {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      toast.success("Link copied — open it on your phone");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Could not copy link");
    }
  }

  return (
    <>
      {/* Mobile (< md): Compact interactive Install App card */}
      <section
        aria-label="Install mobile app"
        className="flex items-center justify-between gap-3 rounded-[14px] bg-white px-3.5 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.04] md:hidden"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-50 ring-1 ring-slate-200/80">
            <Image
              src={logo}
              alt="KOOMPI Stock"
              className="h-7 w-7 object-contain"
            />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-slate-900">
              KOOMPI Stock App
            </p>
            <p className="truncate text-[11px] text-slate-500">
              {installed
                ? "Installed on this device"
                : deferredPrompt
                  ? "Ready to add to home screen"
                  : "Add to your phone home screen"}
            </p>
          </div>
        </div>

        {installed ? (
          <StatusBadge
            value="INSTALLED"
            label="Installed"
            tone="green"
            className="shrink-0"
          />
        ) : (
          <Button
            type="button"
            size="sm"
            onClick={handleInstallClick}
            className="h-8 shrink-0 gap-1.5 rounded-lg bg-[#021C3C] px-3 text-[11.5px] font-medium text-white shadow-xs hover:bg-[#021C3C]/90"
          >
            <Download className="h-3.5 w-3.5" />
            {deferredPrompt ? "Install" : "How to Install"}
          </Button>
        )}
      </section>

      {/* Desktop (md+): Guideline directing users to install on mobile */}
      <section
        aria-label="Mobile app installation guideline"
        className="hidden overflow-hidden rounded-xl border border-slate-200/85 bg-white md:block"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
              <Smartphone className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-[13px] font-semibold text-slate-900">
                Use on Your Phone (Mobile App)
              </h3>
              <p className="text-[11.5px] text-slate-500">
                Open this app on your phone browser to install it directly on
                your home screen — no app store required.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <code className="max-w-[260px] truncate rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 font-mono text-[11.5px] text-slate-700">
              {appUrl}
            </code>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyUrl}
              className="h-8 gap-1.5 rounded-lg px-3 text-xs font-medium"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-slate-500" />
              )}
              {copied ? "Copied" : "Copy Link"}
            </Button>
          </div>
        </div>

        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200/75 bg-slate-50/50 p-4">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <Share className="h-3.5 w-3.5 text-sky-600" />
              iPhone / iPad (Safari)
            </p>
            <ol className="space-y-1 text-xs leading-relaxed text-slate-600">
              <li>1. Open the copied link in <strong>Safari</strong>.</li>
              <li>2. Tap the <strong>Share</strong> icon at the bottom bar.</li>
              <li>
                3. Select <strong>Add to Home Screen</strong>, then tap{" "}
                <strong>Add</strong>.
              </li>
            </ol>
          </div>

          <div className="rounded-xl border border-slate-200/75 bg-slate-50/50 p-4">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <MoreVertical className="h-3.5 w-3.5 text-emerald-600" />
              Android (Chrome)
            </p>
            <ol className="space-y-1 text-xs leading-relaxed text-slate-600">
              <li>1. Open the copied link in <strong>Chrome</strong>.</li>
              <li>
                2. Tap the <strong>Install App</strong> button in Settings (or
                menu <strong>⋮</strong>).
              </li>
              <li>
                3. Choose <strong>Install app</strong> /{" "}
                <strong>Add to Home screen</strong>.
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* Mobile Install Guide Sheet */}
      <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Smartphone className="h-4.5 w-4.5 text-[#38A7C8]" />
              Install KOOMPI Stock
            </DialogTitle>
            <DialogDescription className="text-xs">
              {platform === "ios"
                ? "Follow these 3 quick steps in Safari to add the app to your iPhone:"
                : "Follow these steps in your phone browser to install the app:"}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2.5 text-[13px] text-slate-700">
            {platform === "ios" ? (
              <>
                <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#021C3C] text-[11px] font-semibold text-white">
                    1
                  </span>
                  <p>
                    Open this page in <strong>Safari</strong> if you are inside
                    another app.
                  </p>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#021C3C] text-[11px] font-semibold text-white">
                    2
                  </span>
                  <p className="flex flex-wrap items-center gap-1">
                    Tap the <Share className="inline h-3.5 w-3.5 text-sky-600" />{" "}
                    <strong>Share</strong> button at the bottom of Safari.
                  </p>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#021C3C] text-[11px] font-semibold text-white">
                    3
                  </span>
                  <p>
                    Scroll down, tap <strong>Add to Home Screen</strong>, then
                    tap <strong>Add</strong>.
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#021C3C] text-[11px] font-semibold text-white">
                    1
                  </span>
                  <p>
                    Open this page in <strong>Chrome</strong> (or Samsung
                    Internet / Edge).
                  </p>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#021C3C] text-[11px] font-semibold text-white">
                    2
                  </span>
                  <p>
                    Tap the menu icon{" "}
                    <MoreVertical className="inline h-3.5 w-3.5 text-slate-600" />{" "}
                    in the top-right corner.
                  </p>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#021C3C] text-[11px] font-semibold text-white">
                    3
                  </span>
                  <p>
                    Tap <strong>Install app</strong> or{" "}
                    <strong>Add to Home screen</strong>.
                  </p>
                </div>
              </>
            )}

            <p className="flex items-center gap-1.5 px-1 pt-1 text-[11px] text-slate-500">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              Launches full-screen with your KOOMPI Stock icon and shortcuts.
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
