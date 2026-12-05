"use client";

import { useTranslations } from "next-intl";
import Image from "next/image";
import { motion, useMotionValue, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { portfolioSections } from "@/lib/carrot/project-links";
import { CarrotChat } from "./carrot-chat";
import { useCarrotGuide } from "./use-carrot-guide";
import { useCarrotMotion } from "./use-carrot-motion";
import { useFurColor } from "./use-fur-color";
import styles from "./carrot.module.css";

export function Carrot() {
  const t = useTranslations("carrot");
  const [open, setOpen] = useState(false);
  const [invite, setInvite] = useState(false);
  const [hovered, setHovered] = useState(false);
  const inviteShown = useRef(false);
  const bunny = useRef<HTMLButtonElement>(null);
  const x = useMotionValue(0);
  const reduced = Boolean(useReducedMotion());
  const fur = useFurColor();
  const guide = useCarrotGuide(bunny, x, reduced);
  const movement = useCarrotMotion(open, bunny, x, reduced, guide.guide?.phase, fur);

  useEffect(() => {
    if (!movement.landed || open || inviteShown.current) return;
    let hide = 0;
    const show = window.setTimeout(() => {
      inviteShown.current = true;
      setInvite(true);
      hide = window.setTimeout(() => setInvite(false), 4200);
    }, 1800);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [movement.landed, open]);

  if (!movement.entered) return null;

  return createPortal(
    <>
      <motion.button
        ref={bunny}
        type="button"
        className={styles.bunny}
        data-entering={!movement.landed || undefined}
        data-state={movement.mode}
        data-guide={guide.guide?.phase}
        data-guide-project={guide.guide?.project}
        aria-label={t("launch")}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={!movement.landed}
        style={{ x, y: guide.y }}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) movement.finishEntrance();
        }}
        onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(true); }}
        onPointerLeave={() => setHovered(false)}
        onClick={() => {
          if (open) return;
          guide.resetGuide();
          setHovered(false);
          setInvite(false);
          movement.stopHop();
          setOpen(true);
        }}
      >
        {movement.landed && (invite || hovered) && !open && guide.guide?.phase !== "travel" && (
          <span data-locale-text aria-hidden="true" className={styles.invite} data-right={movement.nearRight}>
            {hovered ? t("hoverInvite") : t("invite")}
          </span>
        )}
        <Image
          className={styles.sprite}
          src={movement.frame}
          alt=""
          width={192}
          height={192}
          unoptimized
          draggable={false}
          style={{ scale: (guide.guide ? guide.facingRight : movement.facingRight) ? "-1 1" : "1 1" }}
        />
      </motion.button>

      <CarrotChat
        open={open}
        anchor={bunny}
        reduced={movement.reduced}
        onGuide={(project) => {
          if (!guide.guideTo(project)) return false;
          movement.stopHop();
          setHovered(false);
          setInvite(false);
          setOpen(false);
          document.getElementById(portfolioSections["selected-works"].elementId)?.focus({ preventScroll: true });
          return true;
        }}
        onResetGuide={guide.resetGuide}
        onHide={(restoreFocus = true) => {
          setOpen(false);
          if (restoreFocus) requestAnimationFrame(() => bunny.current?.focus({ preventScroll: true }));
        }}
      />
    </>,
    document.body,
  );
}
