"use client";

import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
  type RefObject,
} from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const PULL_THRESHOLD = 60;
const MAX_PULL = 84;
const DAMPING = 0.45;
const MIN_SPINNER_MS = 500;

interface PullToRefreshProps {
  scrollRef: RefObject<HTMLElement | null>;
  children: ReactNode;
}

function isInsideInteractiveOrHorizontalScroll(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("input, textarea, select, [contenteditable='true']")) {
    return true;
  }
  let el: Element | null = target;
  while (el) {
    if (
      el instanceof HTMLElement &&
      el.scrollWidth > el.clientWidth + 2
    ) {
      const style = window.getComputedStyle(el);
      if (style.overflowX === "auto" || style.overflowX === "scroll") {
        return true;
      }
    }
    el = el.parentElement;
  }
  return false;
}

export function PullToRefresh({ scrollRef, children }: PullToRefreshProps) {
  const router = useRouter();
  const [pullDistance, setPullDistance] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isPending, startTransition] = useTransition();

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const trackingRef = useRef(false);
  const pullingRef = useRef(false);
  const distanceRef = useRef(0);
  const refreshingRef = useRef(false);
  const minTimerDoneRef = useRef(true);

  // Sync refresh end when both Next.js transition and minimum spinner timer complete
  useEffect(() => {
    if (refreshing && !isPending && minTimerDoneRef.current) {
      queueMicrotask(() => {
        refreshingRef.current = false;
        setRefreshing(false);
        distanceRef.current = 0;
        setPullDistance(0);
      });
    }
  }, [refreshing, isPending]);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;

    function isMobileViewport(): boolean {
      return window.matchMedia("(max-width: 767px)").matches;
    }

    function onTouchStart(event: TouchEvent) {
      if (
        refreshingRef.current ||
        !isMobileViewport() ||
        event.touches.length !== 1 ||
        container!.scrollTop > 0 ||
        document.querySelector('[role="dialog"]') ||
        isInsideInteractiveOrHorizontalScroll(event.target)
      ) {
        trackingRef.current = false;
        return;
      }

      const touch = event.touches[0];
      startXRef.current = touch.clientX;
      startYRef.current = touch.clientY;
      trackingRef.current = true;
      pullingRef.current = false;
    }

    function onTouchMove(event: TouchEvent) {
      if (!trackingRef.current || refreshingRef.current || event.touches.length !== 1) {
        return;
      }

      const touch = event.touches[0];
      const dx = touch.clientX - startXRef.current;
      const dy = touch.clientY - startYRef.current;

      if (!pullingRef.current) {
        if (dy < 8) {
          if (dy < -4 || Math.abs(dx) > 10) {
            trackingRef.current = false;
          }
          return;
        }
        if (Math.abs(dx) * 1.4 > dy || container!.scrollTop > 0) {
          trackingRef.current = false;
          return;
        }
        pullingRef.current = true;
        setDragging(true);
      }

      if (dy <= 0) {
        distanceRef.current = 0;
        setPullDistance(0);
        return;
      }

      if (event.cancelable) {
        event.preventDefault();
      }
      const next = Math.min(MAX_PULL, dy * DAMPING);
      distanceRef.current = next;
      setPullDistance(next);
    }

    function onTouchEnd() {
      if (!trackingRef.current) return;
      trackingRef.current = false;
      const shouldRefresh = pullingRef.current && distanceRef.current >= PULL_THRESHOLD;
      pullingRef.current = false;
      setDragging(false);

      if (!shouldRefresh) {
        distanceRef.current = 0;
        setPullDistance(0);
        return;
      }

      refreshingRef.current = true;
      minTimerDoneRef.current = false;
      distanceRef.current = 48;
      setPullDistance(48);
      setRefreshing(true);

      try {
        navigator.vibrate?.(10);
      } catch {
        // Ignore unsupported vibration APIs
      }

      startTransition(() => {
        router.refresh();
      });

      window.setTimeout(() => {
        minTimerDoneRef.current = true;
        if (refreshingRef.current) {
          refreshingRef.current = false;
          setRefreshing(false);
          distanceRef.current = 0;
          setPullDistance(0);
        }
      }, MIN_SPINNER_MS);
    }

    container.addEventListener("touchstart", onTouchStart, { passive: true });
    container.addEventListener("touchmove", onTouchMove, { passive: false });
    container.addEventListener("touchend", onTouchEnd, { passive: true });
    container.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      container.removeEventListener("touchstart", onTouchStart);
      container.removeEventListener("touchmove", onTouchMove);
      container.removeEventListener("touchend", onTouchEnd);
      container.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [router, scrollRef]);

  const progress = Math.min(1, pullDistance / PULL_THRESHOLD);
  const readyToRelease = pullDistance >= PULL_THRESHOLD;
  const active = pullDistance > 0 || refreshing;

  return (
    <div className="relative print:static">
      <div
        aria-hidden={!refreshing}
        className={cn(
          "pointer-events-none fixed inset-x-0 top-[calc(3rem+env(safe-area-inset-top)+0.5rem)] z-20 flex justify-center transition-opacity duration-150 md:hidden print:hidden",
          active ? "opacity-100" : "opacity-0",
        )}
        style={{
          transform: `translate3d(0, ${Math.max(0, pullDistance - 44)}px, 0)`,
        }}
      >
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/95 shadow-md ring-1 ring-black/[0.06] backdrop-blur-sm">
          {refreshing ? (
            <Loader2 className="h-4 w-4 animate-spin text-[#38A7C8]" />
          ) : (
            <ArrowDown
              className={cn(
                "h-4 w-4 text-slate-500 transition-transform duration-150",
                readyToRelease && "rotate-180 text-[#021C3C]",
              )}
              style={
                readyToRelease
                  ? undefined
                  : { opacity: Math.max(0.35, progress) }
              }
            />
          )}
        </div>
      </div>

      <div
        style={{
          transform: pullDistance > 0 ? `translate3d(0, ${pullDistance}px, 0)` : undefined,
          transition:
            dragging && !refreshing
              ? "none"
              : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
        className="print:transform-none"
      >
        {children}
      </div>
    </div>
  );
}
