"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { randomScrambleCharacter, runScramble } from "./text-scramble";

export function ScrambleText({ label, href }: { label: string; href?: string }) {
  const [scrambled, setScrambled] = useState<{ label: string; text: string } | null>(null);
  const timer = useRef<(() => void) | null>(null);

  function stop() {
    timer.current?.();
    timer.current = null;
    setScrambled(null);
  }

  function start() {
    stop();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const characters = Array.from(label);
    if (!characters.length) return;
    timer.current = runScramble((resolved) => {
      if (resolved >= characters.length) {
        stop();
        return false;
      }

      const text = characters.map((character, index) =>
        character === " " || index < resolved
          ? character
          : randomScrambleCharacter()
      ).join("");
      setScrambled({ label, text });
      return true;
    });
  }

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    function onMotionChange(event: MediaQueryListEvent) {
      if (event.matches) stop();
    }
    reducedMotion.addEventListener("change", onMotionChange);
    return () => {
      reducedMotion.removeEventListener("change", onMotionChange);
      timer.current?.();
      timer.current = null;
    };
  }, [label]);

  const display = scrambled?.label === label ? scrambled.text : null;
  const content = (
    <span style={{ position: "relative", display: "inline-block", whiteSpace: "pre" }}>
      <span style={{ opacity: display === null ? 1 : 0 }}>{label}</span>
      {display !== null && (
        <span aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
          {display}
        </span>
      )}
    </span>
  );

  const events = {
    onPointerEnter: (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerType === "mouse" && window.matchMedia("(any-hover: hover)").matches) start();
    },
    onPointerLeave: stop,
    onFocus: (event: React.FocusEvent<HTMLElement>) => {
      if (event.currentTarget.matches(":focus-visible")) start();
    },
    onBlur: stop,
  };

  const Anchor = href?.startsWith("/") ? Link : "a";
  return href ? (
    <Anchor data-locale-text href={href} style={{ textDecorationLine: "none" }} {...events}>{content}</Anchor>
  ) : (
    <span aria-disabled="true" tabIndex={0} {...events}>{content}</span>
  );
}
