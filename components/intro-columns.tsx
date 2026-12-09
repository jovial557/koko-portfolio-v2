"use client";

import Image from "next/image";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import type { Locale } from "@/i18n/routing";
import babyMe from "@/public/images/baby-me.png";
import catHeart from "@/public/images/cat-heart.png";
import crossword from "@/public/images/crossword.png";
import fingerHeart from "@/public/images/finger-heart.png";
import hayaoMiyazaki from "@/public/images/hayao-miyazaki.png";
import pointeShoes from "@/public/images/pointe-shoes.png";
import { AboutPreviewTrigger } from "./playful-about";
import {
  finalFrame, frameAt, needsJunctionGap, pendingLeaves, placedLeaves, plainText, planTransition, prepare,
  type Frame, type ParagraphPlan, type PNode, type RichNode,
} from "./intro-morph";
import {
  clearIntroTransition, followIntroHeight, registerWarmSample, settleIntroTransition, useIntroTransition,
} from "./locale-transition";

export type IntroCopy = Record<"first" | "second" | "third", Record<Locale, RichNode[]>>;

const keys = ["first", "second", "third"] as const;
const keyNames = { first: "intro-first", second: "intro-second", third: "intro-third" } as const;

// Rich-text tags used by the intro messages. `complete` is false for the part of
// a phrase that is cut by the morph front, so an illustration that trails a phrase
// is drawn exactly once, with the part of the phrase that contains its last word.
const tags: Record<string, (children: ReactNode, complete: boolean) => ReactNode> = {
  babyMe: () => <Image className="intro-illustration" src={babyMe} alt="" unoptimized />,
  catHeart: () => <Image className="intro-illustration" src={catHeart} alt="" unoptimized />,
  miyazaki: (text, complete) => (
    <span className="inline-block whitespace-nowrap">
      <span className="intro-underline">{text}</span>
      {complete && <Image className="intro-illustration" src={hayaoMiyazaki} alt="" unoptimized />}
    </span>
  ),
  fingerHeart: (text, complete) => (
    <span className="inline-block whitespace-nowrap">
      {text}
      {complete && <Image className="intro-illustration intro-finger-heart" src={fingerHeart} alt="" unoptimized />}
    </span>
  ),
  crossword: (text, complete) => (
    <span className="inline-block whitespace-nowrap">
      {text}
      {complete && <Image className="intro-illustration" src={crossword} alt="" unoptimized />}
    </span>
  ),
  pointeShoes: (text, complete) => (
    <span className="inline-block whitespace-nowrap">
      {text}
      {complete && <Image className="intro-illustration" src={pointeShoes} alt="" unoptimized />}
    </span>
  ),
  emphasis: (text) => <span className="intro-underline">{text}</span>,
  firstNote: (text) => <AboutPreviewTrigger id="equation">{text}</AboutPreviewTrigger>,
  worldBuilding: (text) => <AboutPreviewTrigger id="worldBuilding">{text}</AboutPreviewTrigger>,
  secondNote: (text) => <AboutPreviewTrigger id="apple">{text}</AboutPreviewTrigger>,
  ghibli: (text) => <AboutPreviewTrigger id="ghibli" underline={false}>{text}</AboutPreviewTrigger>,
  thirdNote: (text) => <AboutPreviewTrigger id="bauhaus">{text}</AboutPreviewTrigger>,
};

function element(tag: string, children: ReactNode, complete: boolean) {
  return tags[tag]?.(children, complete) ?? children;
}

// Resting state: the whole message, exactly as the page renders it.
function renderRich(nodes: RichNode[]): ReactNode[] {
  return nodes.map((node, index) =>
    typeof node === "string"
      ? node
      : <Fragment key={index}>{element(node.tag, renderRich(node.children), true)}</Fragment>);
}

// Morph state: words [from, to) of one language. Elements that span the cut are
// rendered on both sides of it, each side with its own part of the phrase.
function renderRange(
  nodes: PNode[], from: number, to: number, text: (word: number) => ReactNode, skip?: Set<string>,
): ReactNode[] {
  const inside = (word: number) => word >= from && word < to;
  const out: ReactNode[] = [];
  nodes.forEach((node, index) => {
    if (node.kind === "text") {
      let value = "";
      const flush = () => {
        if (value) out.push(value);
        value = "";
      };
      for (const part of node.parts) {
        if ("word" in part) {
          if (!inside(part.word)) continue;
          const piece = text(part.word);
          if (typeof piece === "string") value += piece;
          else {
            flush();
            out.push(<Fragment key={`${index}-${part.word}`}>{piece}</Fragment>);
          }
        } else if (inside(part.attach)) value += part.glue;
      }
      flush();
      return;
    }
    if (node.empty) {
      if (inside(node.attach) && !skip?.has(node.tag)) out.push(<Fragment key={index}>{element(node.tag, null, true)}</Fragment>);
      return;
    }
    const children = renderRange(node.children, from, to, text, skip);
    if (children.length) out.push(<Fragment key={index}>{element(node.tag, children, inside(node.end))}</Fragment>);
  });
  return out;
}

function Morph({ plan, frame }: { plan: ParagraphPlan; frame: Frame }) {
  const { from, to } = plan;
  // A scrambling word starts faint and firms up as it settles, so letters
  // arrive rather than pop.
  const settling = new Map(frame.scrambling.map((word, i) => [word, frame.settle[i]]));
  const incoming = renderRange(to.nodes, 0, frame.cut, (word) => {
    const progress = settling.get(word);
    if (progress === undefined) return frame.text[word];
    return <span style={{ opacity: 0.35 + 0.65 * Math.min(1, progress) ** 0.8 }}>{frame.text[word]}</span>;
  });
  for (const tag of pendingLeaves(plan, frame)) incoming.push(<Fragment key={`pending-${tag}`}>{element(tag, null, true)}</Fragment>);
  const outgoing = frame.rest < from.words.length || from.nodes.length
    ? renderRange(from.nodes, frame.rest, from.words.length, (word) => from.words[word].text, placedLeaves(plan, frame))
    : [];
  const gap = needsJunctionGap(plan, frame);

  return (
    <>
      <span className="intro-morph" aria-hidden="true" inert>
        {incoming.length > 0 && <span className="intro-frag" lang={to.locale}>{incoming}</span>}
        {outgoing.length > 0 && (
          <span className="intro-frag" lang={from.locale}>{gap && " "}{outgoing}</span>
        )}
      </span>
    </>
  );
}

function planFor(copy: IntroCopy, from: Locale, to: Locale) {
  return planTransition(keys.map((key) => ({
    from: prepare(copy[key][from], from),
    to: prepare(copy[key][to], to),
  })));
}

export function IntroColumns({ locale, copy }: { locale: Locale; copy: IntroCopy }) {
  const transition = useIntroTransition();
  const id = transition?.id;
  const from = transition?.from;
  const to = transition?.to;
  const plan = useMemo(() => (id === undefined || !from || !to ? null : planFor(copy, from, to)), [copy, id, from, to]);

  useEffect(() => {
    registerWarmSample(keys.map((key) => plainText(copy[key].ja)).join(""));
  }, [copy]);

  useEffect(() => {
    if (!transition || !plan) return;
    if (transition.phase === "animating" && transition.elapsed >= plan.duration) settleIntroTransition(transition.id);
    else if (transition.phase === "holding" && locale === transition.to) clearIntroTransition(transition.id);
  });

  const holding = transition?.phase === "holding";

  // The block below the intro follows its height smoothly instead of jumping
  // a line at a time as the text reflows.
  const columns = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => (columns.current ? followIntroHeight(columns.current) : undefined), []);

  function paragraph(key: (typeof keys)[number]) {
    const index = keys.indexOf(key);
    if (!transition || !plan) {
      return <p data-locale-text={keyNames[key]}>{renderRich(copy[key][locale])}</p>;
    }
    const part = plan.paragraphs[index];
    const frame = holding || transition.elapsed >= plan.duration
      ? finalFrame(part)
      : frameAt(part, transition.elapsed, plan.life);
    const strut = frame.cut * 2 >= part.to.words.length ? transition.to : transition.from;
    return (
      <p data-locale-text={keyNames[key]} data-morphing="" data-strut={strut}>
        <Morph plan={part} frame={frame} />
        <span className="sr-only" lang={transition.to}>{plainText(copy[key][transition.to])}</span>
      </p>
    );
  }

  return (
    <div ref={columns} className="intro-columns" data-intro-columns="">
      <div>
        {paragraph("first")}
        {paragraph("second")}
      </div>
      {paragraph("third")}
    </div>
  );
}
