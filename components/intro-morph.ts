// Pure model for the intro-paragraph language morph. No DOM, no React.
//
// A paragraph is parsed from its raw next-intl message into a small tree of
// text and tags. Each language is split into "words" (Intl.Segmenter, with a
// light phrase merge for Japanese). While morphing, one frame is:
//
//   incoming words [0, cut)   -> resolved, or still scrambling (incoming glyphs)
//   outgoing words [map[cut], end) -> original text, untouched
//
// `map` aligns the two languages with the tags they share (illustrations,
// underlined phrases, footnote triggers) and spreads the words in between by
// character weight, so the front stays roughly in the same semantic place in
// both languages.

import type { Locale } from "@/i18n/routing";

export type RichNode = string | { tag: string; children: RichNode[] };

export type Part = { word: number } | { glue: string; attach: number };

export type PNode =
  | { kind: "text"; parts: Part[] }
  | {
      kind: "el";
      tag: string;
      children: PNode[];
      // Word that decides when an empty or glue-only element appears.
      attach: number;
      // Index of the last word this element touches; image-bearing wrappers
      // show their illustration only in the fragment that contains it.
      end: number;
      empty: boolean;
    };

export type Word = { text: string; weight: number };

type Span = { first: number; last: number; attach: number; wordless: boolean };

export type Prepared = {
  locale: Locale;
  nodes: PNode[];
  words: Word[];
  // Cumulative weight before word i (length words.length + 1).
  weightBefore: number[];
  spans: Map<string, Span>;
  // Every word and glue part in reading order, for junction decisions.
  flat: Array<{ attach: number; word: boolean; text: string }>;
};

const tagPattern = /<(\/?)([A-Za-z][\w-]*)\s*(\/?)>/g;

export function parseRich(message: string): RichNode[] {
  const root: RichNode[] = [];
  const stack: Array<{ tag: string; children: RichNode[] }> = [];
  let children = root;
  let last = 0;
  for (const match of message.matchAll(tagPattern)) {
    const index = match.index ?? 0;
    if (index > last) children.push(message.slice(last, index));
    last = index + match[0].length;
    const [, closing, tag, selfClosing] = match;
    if (closing) {
      const open = stack.pop();
      if (!open || open.tag !== tag) throw new Error(`Unbalanced </${tag}> in rich message`);
      children = stack.length ? stack[stack.length - 1].children : root;
    } else {
      const element = { tag, children: [] as RichNode[] };
      children.push(element);
      if (!selfClosing) {
        stack.push(element);
        children = element.children;
      }
    }
  }
  if (stack.length) throw new Error(`Unclosed <${stack[stack.length - 1].tag}> in rich message`);
  if (last < message.length) root.push(message.slice(last));
  return root;
}

export function plainText(nodes: RichNode[]): string {
  return nodes.map((node) => (typeof node === "string" ? node : plainText(node.children))).join("");
}

// ---------------------------------------------------------------- segmentation

const wordChar = /[\p{L}\p{Nd}]/u;
const hiraganaOnly = /^[\p{Script=Hiragana}ー]+$/u;
const segmenters = new Map<string, Intl.Segmenter>();

function graphemeLength(text: string) {
  return Array.from(text).length;
}

type Piece = { word: boolean; text: string };

function segment(text: string, locale: Locale): Piece[] {
  const pieces: Piece[] = [];
  const push = (word: boolean, value: string) => {
    const previous = pieces[pieces.length - 1];
    if (previous && !word && !previous.word) previous.text += value;
    else pieces.push({ word, text: value });
  };

  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    let segmenter = segmenters.get(locale);
    if (!segmenter) {
      segmenter = new Intl.Segmenter(locale, { granularity: "word" });
      segmenters.set(locale, segmenter);
    }
    for (const part of segmenter.segment(text)) push(part.isWordLike === true && wordChar.test(part.segment), part.segment);
  } else {
    const pattern = locale === "ja"
      ? /[\p{Script=Han}]+|[\p{Script=Hiragana}ー]+|[\p{Script=Katakana}ー]+|[\p{L}\p{Nd}]+/gu
      : /[\p{L}\p{Nd}][\p{L}\p{Nd}'’]*/gu;
    let index = 0;
    for (const match of text.matchAll(pattern)) {
      const at = match.index ?? 0;
      if (at > index) push(false, text.slice(index, at));
      push(true, match[0]);
      index = at + match[0].length;
    }
    if (index < text.length) push(false, text.slice(index));
  }

  if (locale !== "ja") return pieces;

  // Japanese word segmentation splits off every particle. Fold short hiragana
  // tails into the word before them so a "word" reads like a phrase.
  const merged: Piece[] = [];
  for (const piece of pieces) {
    const previous = merged[merged.length - 1];
    if (
      piece.word && previous?.word && hiraganaOnly.test(piece.text) &&
      graphemeLength(piece.text) <= 3 && graphemeLength(previous.text) + graphemeLength(piece.text) <= 8
    ) previous.text += piece.text;
    else merged.push({ ...piece });
  }
  return merged;
}

// ---------------------------------------------------------------- preparation

export function prepare(nodes: RichNode[], locale: Locale): Prepared {
  const words: Word[] = [];
  const flat: Prepared["flat"] = [];
  const spans = new Map<string, Span>();

  const attachPoint = () => Math.max(0, words.length - 1);

  function build(list: RichNode[]): PNode[] {
    const result: PNode[] = [];
    for (const node of list) {
      if (typeof node === "string") {
        const parts: Part[] = [];
        for (const piece of segment(node, locale)) {
          if (piece.word) {
            const index = words.length;
            words.push({ text: piece.text, weight: graphemeLength(piece.text) });
            parts.push({ word: index });
            flat.push({ attach: index, word: true, text: piece.text });
          } else {
            // Glue (spaces, punctuation, footnote marks) belongs to the word
            // before it, so it appears and disappears with that word.
            const attach = attachPoint();
            parts.push({ glue: piece.text, attach });
            flat.push({ attach, word: false, text: piece.text });
          }
        }
        if (parts.length) result.push({ kind: "text", parts });
        continue;
      }

      const first = words.length;
      const attach = attachPoint();
      const children = build(node.children);
      const last = words.length - 1;
      const wordless = last < first;
      const element: PNode = {
        kind: "el",
        tag: node.tag,
        children,
        attach,
        end: wordless ? attach : last,
        empty: children.length === 0,
      };
      if (!spans.has(node.tag)) spans.set(node.tag, { first, last, attach, wordless });
      result.push(element);
    }
    return result;
  }

  const tree = build(nodes);
  const weightBefore = [0];
  for (const word of words) weightBefore.push(weightBefore[weightBefore.length - 1] + word.weight);
  return { locale, nodes: tree, words, weightBefore, spans, flat };
}

// ------------------------------------------------------------------- alignment

type Anchor = { to: number; from: number; priority: number };

/**
 * map[c] = how many outgoing words are already replaced once `c` incoming
 * words have entered. Monotone, map[0] = 0, map[to.words.length] = from.words.length.
 */
export function alignWords(from: Prepared, to: Prepared): number[] {
  const nTo = to.words.length;
  const nFrom = from.words.length;
  const candidates: Anchor[] = [
    { to: 0, from: 0, priority: 3 },
    { to: nTo, from: nFrom, priority: 3 },
  ];
  for (const [tag, a] of to.spans) {
    const b = from.spans.get(tag);
    if (!b) continue;
    if (!a.wordless && !b.wordless) {
      candidates.push({ to: a.first, from: b.first, priority: 2 });
      candidates.push({ to: a.last + 1, from: b.last + 1, priority: 2 });
    } else if (a.wordless && b.wordless) {
      // Two illustrations: their placement is handled per frame (see
      // pendingLeaves). Pinning them would delete whole phrases at once
      // whenever the languages place the same illustration far apart.
      continue;
    } else if (a.wordless) {
      candidates.push({ to: a.attach + 1, from: b.last + 1, priority: 1 });
    } else {
      candidates.push({ to: a.last + 1, from: b.attach + 1, priority: 1 });
    }
  }

  // Keep the heaviest anchors that do not cross each other. Shared tags can sit
  // in a different order in each language; the lighter ones are dropped.
  const accepted: Anchor[] = [];
  const ordered = candidates
    .map((anchor, index) => ({ anchor, index }))
    .sort((x, y) => y.anchor.priority - x.anchor.priority || x.index - y.index);
  for (const { anchor } of ordered) {
    const clamped = { ...anchor, to: Math.min(nTo, Math.max(0, anchor.to)), from: Math.min(nFrom, Math.max(0, anchor.from)) };
    const consistent = accepted.every((other) =>
      (other.to <= clamped.to && other.from <= clamped.from) || (other.to >= clamped.to && other.from >= clamped.from));
    if (consistent) accepted.push(clamped);
  }
  accepted.sort((x, y) => x.to - y.to || x.from - y.from);

  const map = new Array<number>(nTo + 1).fill(0);
  for (let i = 0; i < accepted.length - 1; i++) {
    const a = accepted[i];
    const b = accepted[i + 1];
    const span = to.weightBefore[b.to] - to.weightBefore[a.to];
    const outSpan = from.weightBefore[b.from] - from.weightBefore[a.from];
    for (let c = a.to; c < b.to; c++) {
      const fraction = span > 0 ? (to.weightBefore[c] - to.weightBefore[a.to]) / span : 0;
      const target = from.weightBefore[a.from] + fraction * outSpan;
      let k = a.from;
      while (k < b.from && from.weightBefore[k + 1] <= target + 1e-9) k++;
      map[c] = k;
    }
    map[b.to] = b.from;
  }
  // Anchors that share an incoming position collapse onto the furthest outgoing one.
  for (const anchor of accepted) map[anchor.to] = Math.max(map[anchor.to], anchor.from);
  map[0] = 0;
  map[nTo] = nFrom;
  for (let c = 1; c <= nTo; c++) map[c] = Math.max(map[c], map[c - 1]);
  return map;
}

// -------------------------------------------------------------------- timeline

export type ParagraphPlan = {
  from: Prepared;
  to: Prepared;
  map: number[];
  // Milliseconds after the transition starts at which incoming word i enters.
  enter: number[];
  start: number;
  end: number;
};

export type Plan = { paragraphs: ParagraphPlan[]; duration: number; life: number };

// A brisk front: the whole intro sweeps in about 1.5 s, a few words wide.
const sweepDuration = 1500;
const minLife = 65;
const maxLife = 130;
export const scrambleQuantum = 34;

// The front eases in and out: it leaves gently, runs through the middle and
// settles at the end, instead of marching at one speed. f and the result are 0..1.
function warp(f: number) {
  const eased = f < 0.5 ? Math.sqrt(f / 2) : 1 - Math.sqrt((1 - f) / 2);
  return 0.6 * eased + 0.4 * f;
}

export function planTransition(pairs: Array<{ from: Prepared; to: Prepared }>): Plan {
  const total = pairs.reduce((sum, pair) => sum + pair.to.weightBefore[pair.to.words.length], 0) || 1;
  const averageWord = total / Math.max(1, pairs.reduce((sum, pair) => sum + pair.to.words.length, 0));
  const life = Math.min(maxLife, Math.max(minLife, averageWord * (sweepDuration / total) * 3.5));
  const at = (weight: number) => warp(weight / total) * sweepDuration;

  let offset = 0;
  const paragraphs = pairs.map(({ from, to }) => {
    const enter = to.words.map((_, i) => at(offset + to.weightBefore[i]));
    const weight = to.weightBefore[to.words.length];
    const plan: ParagraphPlan = {
      from, to, map: alignWords(from, to), enter,
      start: at(offset),
      end: at(offset + weight) + life,
    };
    offset += weight;
    return plan;
  });
  return { paragraphs, duration: Math.max(0, ...paragraphs.map((p) => p.end)) + 30, life };
}

// --------------------------------------------------------------------- frames

const pools = {
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  lower: "abcdefghijklmnopqrstuvwxyz",
  digit: "0123456789",
  hiragana: "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわ",
  katakana: "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン",
};

function random(seed: number) {
  // mulberry32: deterministic, so a re-render inside one quantum never flickers.
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function pick(pool: string, seed: number) {
  return pool[Math.floor(random(seed) * pool.length)];
}

function glyphFor(char: string, locale: Locale, seed: number) {
  if (/\p{Nd}/u.test(char)) return pick(pools.digit, seed);
  if (locale === "ja" && /[\p{Script=Han}\p{Script=Hiragana}]/u.test(char)) return pick(pools.hiragana, seed);
  if (locale === "ja" && /[\p{Script=Katakana}ー]/u.test(char)) return pick(pools.katakana, seed);
  if (/\p{Ll}/u.test(char)) return pick(pools.lower, seed);
  return pick(pools.upper, seed);
}

function scrambled(text: string, locale: Locale, resolved: number, seed: number) {
  let index = 0;
  let out = "";
  for (const char of text) {
    if (index < resolved || !wordChar.test(char)) out += char;
    else out += glyphFor(char, locale, seed + index * 131);
    index++;
  }
  return out;
}

export type Frame = {
  // Incoming words [0, cut) are shown; text[i] is what word i displays now.
  cut: number;
  text: string[];
  // Outgoing words [rest, end) are still the original language.
  rest: number;
  // The incoming words still scrambling, and how far each has settled (0..1).
  scrambling: number[];
  settle: number[];
};

export function frameAt(plan: ParagraphPlan, elapsed: number, life: number): Frame {
  const { to, enter, map } = plan;
  let cut = 0;
  while (cut < enter.length && enter[cut] < elapsed) cut++;
  const text: string[] = [];
  const scramblingWords: number[] = [];
  const settle: number[] = [];
  const quantum = Math.floor(elapsed / scrambleQuantum);
  for (let i = 0; i < cut; i++) {
    const age = elapsed - enter[i];
    const word = to.words[i].text;
    if (age >= life) {
      text.push(word);
      continue;
    }
    const length = Array.from(word).length;
    const resolved = Math.min(length - 1, Math.floor((age / life) * length));
    text.push(scrambled(word, to.locale, resolved, i * 7919 + quantum * 104729));
    scramblingWords.push(i);
    settle.push(age / life);
  }
  return { cut, text, rest: map[cut], scrambling: scramblingWords, settle };
}

export function finalFrame(plan: ParagraphPlan): Frame {
  return {
    cut: plan.to.words.length,
    text: plan.to.words.map((word) => word.text),
    rest: plan.from.words.length,
    scrambling: [],
    settle: [],
  };
}

// ------------------------------------------------------------- frame helpers

const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/**
 * A thin space where the incoming and outgoing text meet without any space and
 * one side is Latin and the other Japanese ("ABC" + "日本" would touch).
 */
export function needsJunctionGap(plan: ParagraphPlan, frame: Frame): boolean {
  if (frame.cut === 0 || frame.rest >= plan.from.words.length) return false;
  let before = "";
  for (const part of plan.to.flat) {
    if (part.attach >= frame.cut) break;
    before = part.word ? frame.text[part.attach] : part.text;
  }
  const after = plan.from.flat.find((part) => part.attach >= frame.rest)?.text ?? "";
  const a = Array.from(before).pop() ?? "";
  const b = Array.from(after)[0] ?? "";
  if (!a || !b || /\s/.test(a) || /\s/.test(b) || !wordChar.test(a) || !wordChar.test(b)) return false;
  return cjk.test(a) !== cjk.test(b);
}

/** Empty elements (illustrations) the outgoing text already passed but the incoming text has not reached. */
export function pendingLeaves(plan: ParagraphPlan, frame: Frame): string[] {
  const pending: string[] = [];
  for (const [tag, span] of plan.from.spans) {
    if (!span.wordless || span.attach + 1 > frame.rest) continue;
    const incoming = plan.to.spans.get(tag);
    if (incoming?.wordless && incoming.attach + 1 > frame.cut) pending.push(tag);
  }
  return pending;
}

/** Leaves already placed by the incoming text; the outgoing remainder must not repeat them. */
export function placedLeaves(plan: ParagraphPlan, frame: Frame): Set<string> {
  const placed = new Set<string>();
  for (const [tag, span] of plan.to.spans) if (span.wordless && span.attach + 1 <= frame.cut) placed.add(tag);
  return placed;
}
