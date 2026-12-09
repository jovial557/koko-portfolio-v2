"use client";

import { useTranslations } from "next-intl";
import Image from "next/image";
import { AnimatePresence, motion, useMotionValue, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { portfolioSections } from "@/lib/carrot/project-links";
import { CarrotChat } from "./carrot-chat";
import { peekCarrotSession } from "./carrot-session";
import { PersonalizePanel } from "./personalize-panel";
import { useCarrotGuide } from "./use-carrot-guide";
import { useCarrotMotion } from "./use-carrot-motion";
import { useFurColor } from "./use-fur-color";
import styles from "./carrot.module.css";

const touchQuery = "(hover: none), (pointer: coarse)";
function subscribeTouch(onChange: () => void) {
  const media = window.matchMedia(touchQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function Carrot() {
  const t = useTranslations("carrot");
  const [open, setOpen] = useState(() => peekCarrotSession()?.open ?? false);
  const appliedSession = useRef(peekCarrotSession()?.version ?? 0);
  // A carried chat opens on whichever Carrot is on screen after a language switch.
  useEffect(() => {
    const next = peekCarrotSession();
    if (!next || next.version <= appliedSession.current) return;
    appliedSession.current = next.version;
    setOpen(next.open);
  }, []);
  const [invite, setInvite] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [personalizing, setPersonalizing] = useState(false);
  const inviteShown = useRef(false);
  const bunny = useRef<HTMLButtonElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const personalizeButton = useRef<HTMLButtonElement>(null);
  const x = useMotionValue(0);
  const reduced = Boolean(useReducedMotion());
  const touch = useSyncExternalStore(subscribeTouch, () => window.matchMedia(touchQuery).matches, () => false);
  const fur = useFurColor();
  const guide = useCarrotGuide(bunny, x, reduced);
  // Carrot stays put while a visitor hovers, keyboard-focuses, or personalizes it.
  const hold = hovered || focused || personalizing;
  const movement = useCarrotMotion(open, bunny, x, reduced, guide.guide?.phase, fur, hold);
  const { stopHop } = movement;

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

  const closePersonalize = useCallback((restoreFocus: boolean) => {
    setPersonalizing(false);
    if (restoreFocus) personalizeButton.current?.focus({ preventScroll: true });
  }, []);

  function openChat() {
    if (open) return;
    guide.resetGuide();
    setHovered(false);
    setPersonalizing(false);
    setInvite(false);
    stopHop();
    setOpen(true);
  }

  const traveling = guide.guide?.phase === "travel";
  const showActions = movement.landed && !open && !traveling && (hovered || focused || personalizing || touch);
  const showInvite = movement.landed && invite && !open && !traveling && !hovered && !focused && !personalizing && !touch;

  if (!movement.entered) return null;

  return createPortal(
    <>
      <motion.div
        ref={wrapper}
        className={styles.bunny}
        data-entering={!movement.landed || undefined}
        data-state={movement.mode}
        data-guide={guide.guide?.phase}
        data-guide-project={guide.guide?.project}
        style={{ x, y: guide.y }}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) movement.finishEntrance();
        }}
        onPointerEnter={(event) => {
          if (event.pointerType !== "mouse") return;
          setHovered(true);
          stopHop();
        }}
        onPointerLeave={() => setHovered(false)}
        onFocus={(event) => {
          if (!event.target.matches(":focus-visible")) return;
          setFocused(true);
          stopHop();
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
        }}
      >
        {showInvite && (
          <span data-locale-text aria-hidden="true" className={styles.invite} data-right={movement.nearRight}>
            {t("invite")}
          </span>
        )}
        <button
          ref={bunny}
          type="button"
          className={styles.bunnyButton}
          aria-label={t("launch")}
          aria-haspopup="dialog"
          aria-expanded={open}
          disabled={!movement.landed}
          onClick={openChat}
        >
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
        </button>
        <AnimatePresence>
          {showActions && (
            <motion.div
              key="actions"
              className={styles.actions}
              initial={reduced ? false : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: 5 }}
              transition={{ duration: reduced ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              <button type="button" className={styles.action} onClick={openChat}>
                <span aria-hidden="true" className={styles.actionIcon}>🥕</span>
                <span data-locale-text>{t("personalize.chat")}</span>
              </button>
              <button
                ref={personalizeButton}
                type="button"
                className={styles.action}
                aria-haspopup="dialog"
                aria-expanded={personalizing}
                onClick={() => {
                  if (personalizing) return closePersonalize(false);
                  stopHop();
                  setInvite(false);
                  setPersonalizing(true);
                }}
              >
                <svg
                  aria-hidden="true"
                  className={styles.actionIcon}
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m16 3 5 5L8 21H3v-5L16 3Z" />
                  <path d="m13 6 5 5" />
                </svg>
                <span data-locale-text>{t("personalize.open")}</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      <AnimatePresence>
        {personalizing && !open && (
          <PersonalizePanel trigger={personalizeButton} bunny={wrapper} reduced={reduced} onClose={closePersonalize} />
        )}
      </AnimatePresence>

      <CarrotChat
        open={open}
        anchor={bunny}
        reduced={movement.reduced}
        onGuide={(project) => {
          if (!guide.guideTo(project)) return false;
          stopHop();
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
