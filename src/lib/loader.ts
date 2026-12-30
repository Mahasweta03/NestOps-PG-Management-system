/** Length of one loader animation. Keep the same as --loader-cycle in globals.css. */
const CYCLE = 1400;
/** The house is complete from 62% to 85% of the animation. The loader only ever disappears then. */
const COMPLETE = 0.78 * CYCLE;

export interface LoaderState { visible: boolean; fullScreen: boolean; delay: number }

let state: LoaderState = { visible: false, fullScreen: false, delay: 0 };
let waiting = 0; // how many PageLoaders are on the page
let since = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: LoaderState) {
  state = next;
  listeners.forEach(listener => listener());
}

export const loaderState = () => state;
export function onLoaderChange(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Called when a PageLoader appears. `elapsed`: how long its own animation has already run. */
export function startLoader(fullScreen: boolean, elapsed: number) {
  waiting++;
  clearTimeout(timer);
  if (state.visible && (state.fullScreen || !fullScreen)) return; // carries on without starting again
  since = performance.now() - elapsed;
  set({ visible: true, fullScreen, delay: -elapsed });
}

/** Called when a PageLoader is replaced by its content, which stays covered until the house is complete. */
export function stopLoader() {
  if (--waiting > 0) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const elapsed = performance.now() - since;
  const cycles = Math.max(0, Math.ceil((elapsed - COMPLETE) / CYCLE));
  timer = setTimeout(() => set({ ...state, visible: false }), reduced ? 0 : cycles * CYCLE + COMPLETE - elapsed);
}
