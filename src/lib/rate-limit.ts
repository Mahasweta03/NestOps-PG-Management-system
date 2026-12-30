import type { NextRequest } from "next/server";

interface Counter { count: number; resets: number }

// Kept in this server's memory, so it starts again when the app restarts.
const shared = globalThis as typeof globalThis & { __nestopsLimits?: Map<string, Counter> };
const counters = shared.__nestopsLimits ??= new Map<string, Counter>();
const MAX_COUNTERS = 20_000;

/**
 * Counts one attempt against each limit. Returns false, without counting, if any is used up.
 * Call it before the work it protects, so simultaneous attempts cannot slip past.
 */
export function allow(limits: { key: string; max: number; minutes: number }[]): boolean {
  const now = Date.now();
  for (const { key } of limits) if ((counters.get(key)?.resets ?? 0) <= now) counters.delete(key);
  if (limits.some(({ key, max }) => (counters.get(key)?.count ?? 0) >= max)) return false;
  for (const { key, minutes } of limits) {
    const counter = counters.get(key);
    if (counter) counter.count++;
    else counters.set(key, { count: 1, resets: now + minutes * 60_000 });
  }
  if (counters.size > MAX_COUNTERS) {
    for (const [key, counter] of counters) if (counter.resets <= now) counters.delete(key);
    for (const key of counters.keys()) {
      if (counters.size <= MAX_COUNTERS) break;
      counters.delete(key); // oldest first
    }
  }
  return true;
}

/** Takes one attempt back, for example after a correct password. */
export function giveBack(...keys: string[]) {
  for (const key of keys) {
    const counter = counters.get(key);
    if (counter && counter.count > 0) counter.count--;
  }
}

/** The visitor's address. A visitor can fake it unless a proxy sets it, so never rely on it alone. */
export function clientAddress(req: NextRequest): string {
  return (req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "unknown").slice(0, 64);
}

export const TOO_MANY = "Too many attempts. Please wait 15 minutes and try again.";
