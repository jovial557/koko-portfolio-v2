import type { Locale } from "@/i18n/routing";
import { randomScrambleCharacter, runScramble } from "./text-scramble";

const textSelector = "[data-locale-text]";
const highlightName = "locale-scramble";
const progressiveWindow = 10;
const progressiveSteps = 18;
// Intro language switch: paragraphs resolve one after another, word by word.
// The title scrambles alongside the first paragraph.
const sweepOrder = ["intro-first", "intro-second", "intro-third"];
const sweepDelay = 160;
const sweepDuration = 1800;
const wordScramble = 280;

const transitionKey = "koko-locale-transition";
let pendingFrame = 0;
let stopActiveScramble: (() => void) | undefined;
let checkedTransition = false;

type SourceWord = {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
  font: string;
  color: string;
};

type LocaleTransition = {
  locale: Locale;
  pathname: string;
  x: number;
  y: number;
  expires: number;
  source?: Record<string, SourceWord[]>;
};

export function queueLocaleScramble(locale: Locale, pathname: string) {
  checkedTransition = true;
  const source = !matchMedia("(prefers-reduced-motion: reduce)").matches
    ? snapshotIntro(locale === "ja" ? "en" : "ja")
    : undefined;
  const transition = { locale, pathname, x: scrollX, y: scrollY, expires: Date.now() + 10000, source };
  try {
    sessionStorage.setItem(transitionKey, JSON.stringify(transition));
  } catch {
    // The in-document transition also works without storage.
  }
  scheduleLocaleScramble(transition, false);
}

export function resumeLocaleScramble(locale: Locale) {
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

function scheduleLocaleScramble({ locale, pathname, x, y, expires, source }: LocaleTransition, restoreScroll: boolean) {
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
        stopActiveScramble = scrambleLocalizedText(locale, pathname, source);
        return;
      }
    }
    if (Date.now() < expires) pendingFrame = requestAnimationFrame(waitForPage);
  }

  pendingFrame = requestAnimationFrame(waitForPage);
}

type Glyph = {
  node: Text;
  text: string;
  start: number;
  end: number;
  word: number;
  scramble: boolean;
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

function* sourceWords(text: string, segmenter?: Intl.Segmenter) {
  if (!segmenter) {
    for (const match of text.matchAll(/\S+/g)) yield { segment: match[0], index: match.index };
    return;
  }
  for (const { segment, index } of segmenter.segment(text)) {
    if (segment.trim()) yield { segment, index };
  }
}

function snapshotIntro(from: Locale) {
  const source: Record<string, SourceWord[]> = {};
  // Japanese has no spaces, so split the outgoing text with a word segmenter.
  const segmenter = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(from, { granularity: "word" })
    : undefined;
  for (const element of document.querySelectorAll<HTMLElement>(`main[lang="${from}"] [data-locale-text^="intro-"]`)) {
    const key = element.dataset.localeText;
    const bounds = element.getBoundingClientRect();
    if (!key || !bounds.width) continue;

    const words: SourceWord[] = [];
    for (const node of textNodes(element)) {
      const parent = node.parentElement;
      if (!parent) continue;
      const style = getComputedStyle(parent);
      for (const { segment: word, index } of sourceWords(node.data, segmenter)) {
        const rect = glyphRange(node, index, index + word.length).getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        words.push({
          text: word,
          left: rect.left - bounds.left,
          top: rect.top - bounds.top,
          width: rect.width,
          height: rect.height,
          font: `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
          color: style.color,
        });
      }
    }
    if (words.length) source[key] = words;
  }
  return source;
}

function readText(locale: Locale, source?: Record<string, SourceWord[]>) {
  const graphemes = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(locale, { granularity: "grapheme" })
    : undefined;
  const words = source && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(locale, { granularity: "word" })
    : undefined;
  const targets = [];
  for (const element of document.querySelectorAll<HTMLElement>(textSelector)) {
    if (!element.getClientRects().length) continue;
    const original = source?.[element.dataset.localeText ?? ""];
    const glyphs: Glyph[] = [];
    let wordCount = 0;
    for (const node of textNodes(element)) {
      for (const { segment, index } of segments(node.data, original ? words : graphemes)) {
        if (original && !segment.trim()) continue;
        if (original && /[\p{L}\p{N}]/u.test(segment)) wordCount++;
        for (const part of original ? segments(segment, graphemes) : [{ segment, index: 0 }]) {
          const scramble = /^[\p{L}\p{N}]/u.test(part.segment);
          if (!scramble && !original) continue;
          const start = index + part.index;
          glyphs.push({ node, text: node.data, start, end: start + part.segment.length, word: Math.max(0, wordCount - 1), scramble });
        }
      }
    }
    const progressive = element.matches("p") || glyphs.length > 32;
    const stride = progressive ? Math.ceil(glyphs.length / progressiveSteps) : 1;
    const windowSize = progressive ? Math.max(progressiveWindow, stride) : glyphs.length;
    if (glyphs.length) {
      targets.push({ element, glyphs, stride, windowSize, original, wordCount, key: element.dataset.localeText, startAt: sweepDelay });
    }
  }
  return targets;
}

function showSource(
  words: SourceWord[], bounds: DOMRect, boundary: DOMRect | undefined, fragment: DocumentFragment,
) {
  for (const word of words) {
    const left = bounds.left + word.left;
    const top = bounds.top + word.top;
    if (top + word.height / 2 > bounds.bottom || left >= bounds.right) continue;
    if (boundary) {
      const center = top + word.height / 2;
      const boundaryCenter = boundary.top + boundary.height / 2;
      const tolerance = boundary.height / 2;
      if (center < boundaryCenter - tolerance || (center <= boundaryCenter + tolerance && left < boundary.right)) continue;
    }
    const label = document.createElement("span");
    label.textContent = word.text;
    label.dataset.localeSourceWord = "";
    Object.assign(label.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${Math.min(Math.ceil(word.width + 1), bounds.right - left)}px`,
      height: `${word.height}px`,
      font: word.font,
      lineHeight: `${word.height}px`,
      color: word.color,
    });
    fragment.append(label);
  }
}

function textBackground(element: HTMLElement) {
  for (let parent: HTMLElement | null = element; parent; parent = parent.parentElement) {
    const color = getComputedStyle(parent).backgroundColor;
    if (color !== "transparent" && color !== "rgba(0, 0, 0, 0)") return color;
  }
  return "var(--surface)";
}

function scrambleLocalizedText(locale: Locale, pathname: string, source?: Record<string, SourceWord[]>) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  if (reduced.matches) return;
  const highlights = typeof globalThis.Highlight === "function" ? globalThis.CSS?.highlights : undefined;
  const backgrounds = new Map<HTMLElement, string>();

  const targets = readText(locale, source);
  if (!targets.length) return;

  // Each paragraph starts once the previous one has fully settled.
  const sequence = sweepOrder.flatMap((key) => targets.filter((target) => target.original && target.key === key));
  const sequenceWords = sequence.reduce((sum, target) => sum + target.wordCount, 0);
  const stagger = Math.min(70, Math.max(18, sweepDuration / Math.max(1, sequenceWords)));
  let startAt = sweepDelay;
  for (const target of sequence) {
    target.startAt = startAt;
    startAt += Math.max(0, target.wordCount - 1) * stagger + wordScramble;
  }
  const wordsAt = (elapsed: number, wordCount: number) =>
    Math.min(wordCount, Math.max(0, Math.floor(elapsed / stagger) + 1));

  // Ranges mask only the changing glyphs. The original text and media still
  // determine line breaks, layout, selection, and accessible names.
  const overlay = document.createElement("div");
  overlay.className = "locale-scramble-overlay";
  overlay.setAttribute("aria-hidden", "true");
  document.body.append(overlay);

  function render(resolved: number, elapsed: number) {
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
      letter.textContent = scrambling ? randomScrambleCharacter(locale) : "";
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

    for (const { element, glyphs, stride, windowSize, original, wordCount, startAt } of targets) {
      if (!original) {
        const start = resolved * stride;
        if (start >= glyphs.length) continue;
        active = true;
        for (const glyph of glyphs.slice(start, start + windowSize)) paint(glyph, true);
        continue;
      }

      // Words before `settled` show Japanese, words before `started` scramble,
      // and the outgoing-language snapshot stays visible ahead of the scrambling front.
      const started = elapsed < startAt ? 0 : wordsAt(elapsed - startAt, wordCount);
      const settled = elapsed < startAt + wordScramble ? 0 : wordsAt(elapsed - startAt - wordScramble, wordCount);
      if (settled >= wordCount) continue;
      active = true;
      let boundary: DOMRect | undefined;
      for (const glyph of glyphs) {
        if (glyph.word < settled) continue;
        const scrambling = glyph.word < started;
        const rect = paint(glyph, scrambling && glyph.scramble);
        if (scrambling && rect?.width) boundary = rect;
      }
      if (started < wordCount) showSource(original, element.getBoundingClientRect(), boundary, fragment);
    }

    overlay.replaceChildren(fragment);
    if (highlight) highlights?.set(highlightName, highlight);
    return active;
  }

  const begin = performance.now();
  render(0, 0);
  const stop = runScramble((resolved) => {
    if (location.pathname === pathname && render(resolved, performance.now() - begin)) return true;
    cleanup();
    return false;
  });

  function cleanup() {
    stop();
    reduced.removeEventListener("change", cleanup);
    highlights?.delete(highlightName);
    overlay.remove();
  }

  reduced.addEventListener("change", cleanup);
  return cleanup;
}
