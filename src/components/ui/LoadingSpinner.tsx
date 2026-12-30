"use client";
import React, { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { loaderState, onLoaderChange, startLoader, stopLoader, type LoaderState } from "@/lib/loader";
import { cn } from "@/lib/utils";

// The same drawing as Logo.tsx and icon.svg
const HOUSE = "M8 15.2 16 8l8 7.2V24h-5.2v-5.2h-5.6V24H8z";
const HIDDEN: LoaderState = { visible: false, fullScreen: false, delay: 0 };

export function LoadingSpinner({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center justify-center p-8", className)}>
      <div className="w-8 h-8 border-4 border-brand-100 border-t-brand-600 rounded-full animate-spin" />
    </div>
  );
}

/** The NestOps house drawing itself. The Android app shows the same animation. */
function House({ delay = 0, large }: { delay?: number; large?: boolean }) {
  const style = { animationDelay: `${delay}ms` };
  return (
    <>
      <svg viewBox="0 0 32 32" className={large ? "w-28 h-28" : "w-20 h-20"} aria-hidden="true">
        <rect width="32" height="32" rx="8" className="fill-brand-600" />
        <path d={HOUSE} style={style} className="loader-fill fill-white" />
        <path d={HOUSE} style={style} pathLength={1} className="loader-outline fill-none stroke-white" strokeWidth={1.2} strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <p className="text-sm font-medium text-slate-500">Loading...</p>
    </>
  );
}

/** Put this where content is still loading. LoaderCover keeps it on screen until the animation is complete. */
export function PageLoader({ fullScreen = false }: { fullScreen?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // On a first visit the animation has been running since before the page's code arrived.
    const running = ref.current?.querySelector(".loader-outline")?.getAnimations()[0]?.currentTime;
    startLoader(fullScreen, typeof running === "number" ? running : 0);
    return stopLoader;
  }, [fullScreen]);

  return (
    <div ref={ref} role="status" className={cn("flex flex-col items-center justify-center gap-4", fullScreen ? "min-h-screen" : "h-64")}>
      <House large={fullScreen} />
    </div>
  );
}

/** Covers the content with the loader: the whole window, or only the part of the page it is placed in. */
export function LoaderCover({ fullScreen = false }: { fullScreen?: boolean }) {
  const loader = useSyncExternalStore(onLoaderChange, loaderState, () => HIDDEN);
  if (!loader.visible || loader.fullScreen !== fullScreen) return null;
  return (
    <div aria-hidden="true" className={cn("inset-0 flex flex-col items-center justify-center gap-4 bg-slate-50", fullScreen ? "fixed z-60" : "absolute z-30")}>
      <House delay={loader.delay} large={fullScreen} />
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="animate-pulse space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-12 bg-slate-100 rounded-lg" />
      ))}
    </div>
  );
}
