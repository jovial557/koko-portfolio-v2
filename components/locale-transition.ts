"use client";

// Clock for the intro-paragraph language morph.
//
// The morph is driven from here, not from the route. The switcher starts it at
// the click, so the first frame is still the old language; the paragraphs read
// the clock and render every frame themselves. The route can commit in the
// middle of the morph (a new component tree mounts and reads the same clock)
// without the finished translation ever appearing early.

import { useSyncExternalStore } from "react";
import type { Locale } from "@/i18n/routing";

export type IntroTransition = {
  id: number;
  from: Locale;
  to: Locale;
  // "animating": the clock runs. "holding": every word has resolved, waiting for
  // the route to commit the same language so the hand-off is seamless.
  phase: "animating" | "holding";
  elapsed: number;
};

const holdLimit = 8000;

let sequence = 0;
let current: IntroTransition | null = null;
let startedAt = 0;
let frame = 0;
let holdTimer: ReturnType<typeof setTimeout> | undefined;
let motion: MediaQueryList | undefined;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function stopClock() {
  cancelAnimationFrame(frame);
  frame = 0;
}

function tick(now: number) {
  if (!current || current.phase !== "animating") return;
  current = { ...current, elapsed: now - startedAt };
  emit();
  frame = requestAnimationFrame(tick);
}

function onMotionChange(event: MediaQueryListEvent) {
  if (event.matches) clearIntroTransition();
}

export function clearIntroTransition(id?: number) {
  if (!current || (id !== undefined && current.id !== id)) return;
  stopClock();
  clearTimeout(holdTimer);
  motion?.removeEventListener("change", onMotionChange);
  current = null;
  emit();
}

/** Called by the paragraphs when every word has resolved. */
export function settleIntroTransition(id: number) {
  if (!current || current.id !== id || current.phase !== "animating") return;
  stopClock();
  current = { ...current, phase: "holding" };
  holdTimer = setTimeout(() => clearIntroTransition(id), holdLimit);
  emit();
}

// ------------------------------------------------------------ smooth height
//
// Words change width as they swap languages, so the paragraphs gain and lose
// whole lines in steps, and everything below the intro would lurch with them.
// While a morph runs (and until it has caught up), the intro's box follows its
// natural height with a short exponential ease: quick when growing, slower when
// shrinking. The followed value lives here so a freshly mounted route tree
// continues from where the previous one was.

const followers = new Set<HTMLElement>();
let followed: number | null = null;
let followFrame = 0;
let followLast = 0;
const growTime = 70;
const shrinkTime = 170;

function visibleFollowers() {
  return Array.from(followers).filter((element) => element.isConnected && element.getBoundingClientRect().width > 0);
}

function naturalHeight(elements: HTMLElement[]) {
  let height = 0;
  for (const element of elements) {
    element.style.height = "auto";
    height = Math.max(height, element.getBoundingClientRect().height);
  }
  return height;
}

function applyFollowed() {
  for (const element of followers) element.style.height = followed === null ? "" : `${followed}px`;
}

function followTick(now: number) {
  const visible = visibleFollowers();
  if (!visible.length || followed === null) {
    followed = null;
    followFrame = 0;
    applyFollowed();
    return;
  }
  const target = naturalHeight(visible);
  const dt = Math.min(64, now - followLast);
  followLast = now;
  followed += (target - followed) * (1 - Math.exp(-dt / (target > followed ? growTime : shrinkTime)));
  const settled = Math.abs(target - followed) < 0.5;
  if (settled && !current) {
    followed = null;
    followFrame = 0;
    applyFollowed();
    return;
  }
  applyFollowed();
  followFrame = requestAnimationFrame(followTick);
}

function startFollowing() {
  const visible = visibleFollowers();
  if (!visible.length) return;
  followed = naturalHeight(visible);
  applyFollowed();
  followLast = performance.now();
  cancelAnimationFrame(followFrame);
  followFrame = requestAnimationFrame(followTick);
}

/** Registers an intro box whose height follows the morph. Returns the cleanup. */
export function followIntroHeight(element: HTMLElement) {
  followers.add(element);
  if (followed !== null) element.style.height = `${followed}px`;
  return () => {
    followers.delete(element);
    element.style.height = "";
  };
}

function introIsVisible() {
  return Array.from(document.querySelectorAll<HTMLElement>("[data-intro-columns]"))
    .some((element) => element.getBoundingClientRect().width > 0);
}

/**
 * Starts the morph from `from` to `to`. Returns false (and does nothing) when
 * motion is reduced or there is no intro on screen, in which case the route
 * change simply swaps the text.
 */
export function startIntroTransition(from: Locale, to: Locale) {
  motion?.removeEventListener("change", onMotionChange);
  motion = matchMedia("(prefers-reduced-motion: reduce)");
  if (motion.matches || !introIsVisible()) {
    clearIntroTransition();
    return false;
  }

  if (current) {
    // Switching again mid-morph: the interrupted morph lands on its target
    // language first, so the new morph always starts from a whole language.
    if (current.to === to) return true;
    from = current.to;
    clearIntroTransition();
  }
  if (from === to) return false;

  stopClock();
  clearTimeout(holdTimer);
  motion.addEventListener("change", onMotionChange);
  startedAt = performance.now();
  current = { id: ++sequence, from, to, phase: "animating", elapsed: 0 };
  startFollowing();
  emit();
  frame = requestAnimationFrame(tick);
  return true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useIntroTransition() {
  return useSyncExternalStore(subscribe, () => current, () => null);
}

// --------------------------------------------------------------------- fonts

let sample = "";
let warmed: Promise<unknown> | undefined;

/** The intro registers its Japanese copy so the right font subsets can be fetched ahead of time. */
export function registerWarmSample(text: string) {
  if (text !== sample) warmed = undefined;
  sample = text;
}

/**
 * Japanese glyphs come from lazily loaded font subsets. Fetching them before
 * the morph starts keeps the paragraph from re-wrapping when a subset arrives
 * halfway through.
 */
export function warmLocaleFonts(locale: Locale) {
  if (locale !== "ja" || !sample || typeof document === "undefined" || !document.fonts) return Promise.resolve();
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-noto-sans-jp").trim();
  if (!family) return Promise.resolve();
  const font = `400 24px ${family}`;
  if (document.fonts.check(font, sample)) return Promise.resolve();
  warmed ??= document.fonts.load(font, sample).catch(() => undefined);
  return warmed;
}
