"use client";

import { type MotionValue } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { sprites, spritePath, type FurColor } from "./sprites";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function destination(current: number, min: number, max: number, mobile: boolean, facingRight: boolean) {
  const [low, high] = mobile ? [22, 48] : [30, 72];
  const span = max - min;
  const distance = Math.min(low, span) + Math.random() * (Math.min(high, span) - Math.min(low, span));
  const direction = (facingRight ? 1 : -1) * (Math.random() < 0.18 ? -1 : 1);
  const candidate = current + direction * distance;
  const target = clamp(candidate < min || candidate > max ? current - direction * distance : candidate, min, max);

  if (Math.abs(target - current) >= 20) return target;
  const fallback = Math.min(mobile ? 28 : 42, span);
  return clamp(current + (current < (min + max) / 2 ? fallback : -fallback), min, max);
}

export function useCarrotMotion(
  open: boolean, bunny: RefObject<HTMLButtonElement | null>, x: MotionValue<number>,
  reduced: boolean, guide: "travel" | "parked" | undefined, fur: FurColor,
  hold = false,
) {
  const [entered, setEntered] = useState(false);
  const [finishedEntrance, setFinishedEntrance] = useState(false);
  const [hopping, setHopping] = useState(false);
  const [facingRight, setFacingRight] = useState(false);
  const [frame, setFrame] = useState(0);
  const [nearRight, setNearRight] = useState(false);
  const hasPosition = useRef(false);
  const hasRoamed = useRef(false);
  const wasHeld = useRef(false);
  const pendingHop = useRef<(() => void) | null>(null);
  const direction = useRef(false);
  const viewport = useRef({ min: 0, max: 0, mobile: false });
  const landed = entered && (finishedEntrance || reduced);
  const mode = guide === "travel"
    ? reduced ? "idle" : "hopping"
    : open ? "laptop" : hopping && !reduced ? "hopping" : "idle";

  useEffect(() => {
    const images = Object.values(sprites).flat().map((frame) => {
      const image = new window.Image();
      image.src = spritePath(frame, fur);
      return image;
    });
    return () => {
      images.length = 0;
    };
  }, [fur]);

  useEffect(() => {
    const entrance = window.setTimeout(() => setEntered(true), reduced ? 0 : 1600);
    return () => window.clearTimeout(entrance);
  }, [reduced]);

  useLayoutEffect(() => {
    const button = bunny.current;
    if (!entered || !button) return;

    function measure(size: number) {
      const width = document.documentElement.clientWidth;
      const mobile = width < 600;
      const padding = Math.min(mobile ? 6 : 10, (width - size) / 2);
      const max = Math.max(0, width - size - padding);
      const min = Math.min(Math.max(padding, width * 0.5), max);
      viewport.current = { min, max, mobile };
      const current = x.get();
      if (!hasPosition.current) {
        hasPosition.current = true;
        x.set(max);
      } else {
        // Project guidance can park Carrot to the left of the roaming area.
        x.set(clamp(current, 0, max));
      }
      setNearRight(x.get() > width - 225);
    }
    const measurePosition = () => measure(button.getBoundingClientRect().width);
    measurePosition();
    const observer = new ResizeObserver(measurePosition);
    observer.observe(document.documentElement);
    observer.observe(button);
    const unbind = x.on("change", (position) => setNearRight(position > document.documentElement.clientWidth - 225));
    return () => {
      observer.disconnect();
      unbind();
    };
  }, [bunny, entered, x]);

  useEffect(() => {
    if (hold) wasHeld.current = true;
    if (!landed || open || hold || reduced || guide) return;
    let delay = 0;
    let animation = 0;

    function schedule(wait: number) {
      delay = window.setTimeout(hop, wait);
    }

    function idlePause() {
      return (Math.random() < 0.75 ? 18000 : 25000) + Math.random() * 7000;
    }

    function hop() {
      hasRoamed.current = true;
      const { min, max, mobile } = viewport.current;
      const current = x.get();
      const target = current < min
        ? Math.min(min, current + (mobile ? 48 : 72))
        : destination(current, min, max, mobile, direction.current);
      if (Math.abs(target - current) < 1) {
        schedule(idlePause());
        return;
      }
      direction.current = target > current;
      setFacingRight(direction.current);
      setFrame(0);
      setHopping(true);
      let previousTime: number | undefined;

      function move(now: number) {
        const bounded = clamp(target, 0, viewport.current.max);
        const distance = bounded - x.get();
        const step = Math.min(now - (previousTime ?? now), 32) * 0.042;
        previousTime = now;

        if (Math.abs(distance) <= Math.max(step, 1)) {
          x.set(bounded);
          setFrame(0);
          setHopping(false);
          schedule(idlePause());
          return;
        }
        x.set(clamp(x.get() + Math.sign(distance) * step, 0, viewport.current.max));
        animation = requestAnimationFrame(move);
      }
      animation = requestAnimationFrame(move);
    }

    // After a hover or the personalize panel, rest before the next hop instead of hopping right away.
    schedule(wasHeld.current ? idlePause() : hasRoamed.current ? 350 : 3000);
    wasHeld.current = false;
    function cancel() {
      window.clearTimeout(delay);
      cancelAnimationFrame(animation);
    }
    pendingHop.current = cancel;
    return () => {
      cancel();
      pendingHop.current = null;
    };
  }, [landed, open, hold, reduced, x, guide]);

  useEffect(() => {
    if (!entered || reduced) return;
    const frames = sprites[mode];
    let index = 0;
    const timer = window.setInterval(() => {
      index = (index + 1) % frames.length;
      setFrame(index);
    }, mode === "hopping" ? 70 : 450);
    return () => window.clearInterval(timer);
  }, [entered, mode, reduced]);

  function stopHop() {
    pendingHop.current?.();
    setHopping(false);
    setFrame(0);
  }

  return {
    x, entered, landed, facingRight, nearRight, mode, reduced, stopHop,
    finishEntrance: () => setFinishedEntrance(true),
    frame: spritePath(sprites[mode][reduced ? 0 : frame % sprites[mode].length], fur),
  };
}
