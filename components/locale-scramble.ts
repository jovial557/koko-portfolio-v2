import type { Locale } from "@/i18n/routing";
import { randomScrambleCharacter } from "./text-scramble";

const textSelector = "[data-locale-text]";
const highlightName = "locale-scramble";
const progressiveWindow = 10;
const progressiveSteps = 18;
// Headings and labels resolve within about this long, however many letters.
const resolveBudget = 400;
const minStep = 16;
const beatTime = 52;
const maxStep = 40;

const transitionKey = "koko-locale-transition";
let pendingFrame = 0;
let stopActiveScramble: (() => void) | undefined;
let pendingTransition: LocaleTransition | undefined;
let checkedTransition = false;

type LocaleTransition = {
  locale: Locale;
  pathname: string;
  x: number;
  y: number;
  expires: number;
};

export function queueLocaleScramble(locale: Locale, pathname: string) {
  checkedTransition = true;
  stopActiveScramble?.();
  const transition = { locale, pathname, x: scrollX, y: scrollY, expires: Date.now() + 10000 };
  try {
    sessionStorage.setItem(transitionKey, JSON.stringify(transition));
  } catch {
    // The in-document transition also works without storage.
  }
  pendingTransition = transition;
  scheduleLocaleScramble(transition, false);
}

export function resumeLocaleScramble(locale: Locale) {
  // Layout effects run after the new route DOM is committed, before it paints.
  if (pendingTransition?.locale === locale && pendingTransition.pathname === location.pathname) {
    scheduleLocaleScramble(pendingTransition, false);
    return;
  }
  if (checkedTransition) return;
  checkedTransition = true;
  try {
    const value = sessionStorage.getItem(transitionKey);
    if (!value) return;
    const transition = JSON.parse(value) as LocaleTransition;
    if (transition.locale !== locale || transition.pathname !== location.pathname || transition.expires < Date.now()) {
      sessionStorage.removeItem(transitionKey);
      return;
    }
    scheduleLocaleScramble(transition, true);
  } catch {
    // The correct page can still render when browser storage is unavailable.
  }
}

function scheduleLocaleScramble({ locale, pathname, x, y, expires }: LocaleTransition, restoreScroll: boolean) {
  cancelAnimationFrame(pendingFrame);
  stopActiveScramble?.();
  stopActiveScramble = undefined;

  function waitForPage() {
    if (location.pathname === pathname) {
      // Next can retain the outgoing page offscreen in its router cache.
      const pages = document.querySelectorAll(`main[lang="${locale}"]`);
      if (Array.from(pages).some((page) => page.getBoundingClientRect().width > 0)) {
        if (restoreScroll) window.scrollTo({ left: x, top: y, behavior: "instant" });
        try {
          sessionStorage.removeItem(transitionKey);
        } catch {
          // Storage is only needed if the router loads a fresh document.
        }
        pendingTransition = undefined;
        stopActiveScramble = scrambleLocalizedText(locale, pathname);
        return;
      }
    }
    if (Date.now() < expires) pendingFrame = requestAnimationFrame(waitForPage);
  }

  waitForPage();
}

type Glyph = {
  node: Text;
  text: string;
  start: number;
  end: number;
};

function* segments(text: string, segmenter?: Intl.Segmenter) {
  if (segmenter) {
    yield* segmenter.segment(text);
    return;
  }
  let index = 0;
  for (const segment of text) {
    yield { segment, index };
    index += segment.length;
  }
}

function* textNodes(element: HTMLElement) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const parent = node.parentElement;
    if (parent?.closest(textSelector) !== element || parent.closest("[hidden], [data-scramble-ignore]")) continue;
    const hidden = parent.closest("[aria-hidden='true']");
    if (!hidden || hidden === element || !element.contains(hidden)) yield node;
  }
}

function glyphRange(node: Text, start: number, end: number) {
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  return range;
}

function readText(locale: Locale) {
  const graphemes = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(locale, { granularity: "grapheme" })
    : undefined;
  const targets = [];
  for (const element of document.querySelectorAll<HTMLElement>(textSelector)) {
    if (!element.getClientRects().length || !element.getBoundingClientRect().width) continue;
    const main = element.closest("main[lang]");
    if (main && main.getAttribute("lang") !== locale) continue;
    // Paragraphs are skipped here; the intro ones morph in IntroColumns.
    if (element.matches("p")) continue;
    const glyphs: Glyph[] = [];
    for (const node of textNodes(element)) {
      for (const { segment, index } of segments(node.data, graphemes)) {
        if (!/[\p{L}\p{N}]/u.test(segment)) continue;
        glyphs.push({ node, text: node.data, start: index, end: index + segment.length });
      }
    }
    const progressive = glyphs.length > 32;
    const stride = progressive ? Math.ceil(glyphs.length / progressiveSteps) : 1;
    const windowSize = progressive ? Math.max(progressiveWindow, stride) : glyphs.length;
    if (glyphs.length) targets.push({ element, glyphs, stride, windowSize });
  }
  return targets;
}

function textBackground(element: HTMLElement) {
  for (let parent: HTMLElement | null = element; parent; parent = parent.parentElement) {
    const color = getComputedStyle(parent).backgroundColor;
    if (color !== "transparent" && color !== "rgba(0, 0, 0, 0)") return color;
  }
  return "var(--surface)";
}

function scrambleLocalizedText(locale: Locale, pathname: string) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  if (reduced.matches) return;
  const highlights = typeof globalThis.Highlight === "function" ? globalThis.CSS?.highlights : undefined;
  const backgrounds = new Map<HTMLElement, string>();

  // Intro paragraphs morph between languages in IntroColumns. This layer only
  // scrambles the short strings (navigation, headings, project titles, Carrot).
  const targets = readText(locale);

  // Ranges mask only the changing glyphs. The original text and media still
  // determine line breaks, layout, selection, and accessible names.
  const overlay = document.createElement("div");
  overlay.className = "locale-scramble-overlay";
  overlay.setAttribute("aria-hidden", "true");
  document.body.append(overlay);

  // Letters change on a steady beat, not on every display frame, which would
  // read as a strobe.
  const letters = new Map<Glyph, string>();
  let beat = -1;
  function letterFor(glyph: Glyph, current: number) {
    const known = letters.get(glyph);
    if (known && current === beat) return known;
    const next = randomScrambleCharacter(locale);
    letters.set(glyph, next);
    return next;
  }

  function render(resolved: number, current = 0) {
    const highlight = highlights ? new Highlight() : undefined;
    const fragment = document.createDocumentFragment();
    const styles = new Map<HTMLElement, CSSStyleDeclaration>();
    const { clientWidth, clientHeight } = document.documentElement;
    let active = false;

    function paint(glyph: Glyph, scrambling: boolean) {
      const parent = glyph.node.parentElement;
      if (!parent?.isConnected || glyph.node.data !== glyph.text) return;
      const range = glyphRange(glyph.node, glyph.start, glyph.end);
      const rect = range.getBoundingClientRect();
      if (!rect.width || !rect.height || rect.right <= 0 || rect.left >= clientWidth || rect.bottom <= 0 || rect.top >= clientHeight) return rect;

      let style = styles.get(parent);
      if (!style) {
        style = getComputedStyle(parent);
        styles.set(parent, style);
      }
      if (style.visibility !== "visible" || style.opacity === "0") return rect;

      if (highlight) {
        highlight.add(range);
        if (!scrambling) return rect;
      }

      const letter = document.createElement("span");
      letter.textContent = scrambling ? letterFor(glyph, current) : "";
      Object.assign(letter.style, {
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        lineHeight: `${rect.height}px`,
        color: style.color,
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        fontStyle: style.fontStyle,
        fontWeight: style.fontWeight,
        overflow: "hidden",
        whiteSpace: "nowrap",
        boxSizing: "border-box",
      });
      if (!highlight) {
        // On older browsers, cover the same measured glyph box with its surface color.
        let background = backgrounds.get(parent);
        if (!background) {
          background = textBackground(parent);
          backgrounds.set(parent, background);
        }
        letter.style.backgroundColor = background;
      }
      fragment.append(letter);
      return rect;
    }

    for (const { glyphs, stride, windowSize } of targets) {
      const start = resolved * stride;
      if (start >= glyphs.length) continue;
      active = true;
      for (const glyph of glyphs.slice(start, start + windowSize)) paint(glyph, true);
    }

    beat = current;
    overlay.replaceChildren(fragment);
    if (highlight) highlights?.set(highlightName, highlight);
    return active;
  }

  // The longest string decides the pace, so short ones finish together with it.
  const steps = Math.max(1, ...targets.map(({ glyphs, stride }) => Math.ceil(glyphs.length / stride)));
  const step = Math.min(maxStep, Math.max(minStep, resolveBudget / steps));
  const begin = performance.now();
  render(0);
  let frame = 0;
  function tick(now: number) {
    const elapsed = now - begin;
    if (location.pathname === pathname && render(Math.floor(elapsed / step), Math.floor(elapsed / beatTime))) {
      frame = requestAnimationFrame(tick);
    } else cleanup();
  }
  frame = requestAnimationFrame(tick);

  function cleanup() {
    cancelAnimationFrame(frame);
    reduced.removeEventListener("change", cleanup);
    highlights?.delete(highlightName);
    overlay.remove();
  }

  reduced.addEventListener("change", cleanup);
  return cleanup;
}
