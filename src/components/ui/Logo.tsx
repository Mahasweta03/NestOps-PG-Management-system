import { cn } from "@/lib/utils";

/** The NestOps mark and name. The mark is the same drawing as src/app/icon.svg. */
export function Logo({ light, caption, className }: { light?: boolean; caption?: string; className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <svg viewBox="0 0 32 32" className="w-9 h-9 shrink-0" aria-hidden="true">
        <rect width="32" height="32" rx="8" className={light ? "fill-white" : "fill-brand-600"} />
        <path d="M8 15.2 16 8l8 7.2V24h-5.2v-5.2h-5.6V24H8z" className={light ? "fill-brand-700" : "fill-white"} />
      </svg>
      <span>
        <span className={cn("block text-lg leading-tight font-bold tracking-tight", light ? "text-white" : "text-slate-900")}>NestOps</span>
        {caption && <span className={cn("block text-xs", light ? "text-brand-200" : "text-slate-500")}>{caption}</span>}
      </span>
    </span>
  );
}
