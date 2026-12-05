"use client";

import { useTranslations } from "next-intl";
import Image from "next/image";
import { motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { furColors, sprites, spritePath } from "./sprites";
import { setFurColor, useFurColor } from "./use-fur-color";
import styles from "./carrot.module.css";

const motionEase = [0.22, 1, 0.36, 1] as const;

export function PersonalizePanel({ trigger, bunny, reduced, onClose }: {
  trigger: RefObject<HTMLButtonElement | null>;
  bunny: RefObject<HTMLElement | null>;
  reduced: boolean;
  onClose: (restoreFocus: boolean) => void;
}) {
  const t = useTranslations("carrot.personalize");
  const fur = useFurColor();
  const panel = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 12, top: 12 });

  // Sit above the action buttons, right-aligned with "Personalize", and stay inside the viewport.
  useLayoutEffect(() => {
    function place() {
      const anchor = trigger.current?.getBoundingClientRect();
      const stack = trigger.current?.parentElement?.getBoundingClientRect();
      const box = panel.current?.getBoundingClientRect();
      if (!anchor || !box) return;
      const width = document.documentElement.clientWidth;
      const height = window.innerHeight;
      setPosition({
        left: Math.max(12, Math.min(anchor.right - box.width, width - box.width - 12)),
        top: Math.max(12, Math.min((stack?.top ?? anchor.top) - box.height - 8, height - box.height - 12)),
      });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [trigger]);

  useEffect(() => {
    function outside(event: PointerEvent) {
      const path = event.composedPath();
      if (panel.current && path.includes(panel.current)) return;
      if (bunny.current && path.includes(bunny.current)) return;
      onClose(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        onClose(true);
      }
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
    };
  }, [bunny, onClose]);

  return (
    <motion.div
      ref={panel}
      className={styles.picker}
      role="dialog"
      aria-label={t("title")}
      style={{ left: position.left, top: position.top }}
      initial={reduced ? false : { opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
      transition={{ duration: reduced ? 0 : 0.24, ease: motionEase }}
    >
      <div className={styles.pickerHeader}>
        <strong data-locale-text>{t("title")}</strong>
        <button type="button" aria-label={t("close")} onClick={() => onClose(true)}>×</button>
      </div>
      <div data-locale-text className={styles.pickerLabel}>{t("appearance")}</div>
      <div className={styles.pickerGrid}>
        {furColors.map((color) => (
          <button
            key={color}
            type="button"
            className={styles.pickerOption}
            aria-pressed={fur === color}
            onClick={() => setFurColor(color)}
          >
            <Image src={spritePath(sprites.idle[0], color)} width={52} height={52} alt="" unoptimized />
            <span data-locale-text>{t(`colors.${color}`)}</span>
            {fur === color && <span aria-hidden="true" className={styles.pickerCheck}>✓</span>}
          </button>
        ))}
      </div>
    </motion.div>
  );
}
