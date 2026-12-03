"use client";

import { usePathname, useRouter } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import { localizedPath, type Locale } from "@/i18n/routing";
import { queueLocaleScramble, resumeLocaleScramble } from "./locale-scramble";
import styles from "./language-switcher.module.css";

const preferenceKey = "koko-language";

export function useLocaleNavigation(locale: Locale) {
  const router = useRouter();
  const pathname = usePathname();

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.lang = locale;
    resumeLocaleScramble(locale);
    if (!root.dataset.languageRestored) {
      root.dataset.languageRestored = "true";
      try {
        if (locale === "en" && localStorage.getItem(preferenceKey) === "ja") {
          router.replace(localizedPath(pathname, "ja") + location.search + location.hash, { scroll: false });
        }
      } catch {
        // The route is sufficient when browser storage is unavailable.
      }
    }
  }, [locale, pathname, router]);
}

export function LanguageSwitcher({ locale, label }: { locale: Locale; label: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const indicator = useRef<HTMLSpanElement>(null);
  const slide = useRef<Animation | null>(null);
  const japanese = locale === "ja";

  useLayoutEffect(() => () => {
    slide.current?.cancel();
    slide.current = null;
  }, [locale]);

  function change(next: Locale) {
    if (next === locale) return;
    const target = localizedPath(pathname, next);
    const destination = target + location.search + location.hash;
    queueLocaleScramble(next, target);
    try {
      localStorage.setItem(preferenceKey, next);
    } catch {
      // Switching still works when browser storage is unavailable.
    }

    const menu = document.querySelector<HTMLDetailsElement>(".mobile-menu[open]");
    if (menu) {
      menu.open = false;
      menu.querySelector("summary")?.focus({ preventScroll: true });
    }

    router.push(destination, { scroll: false });
  }

  async function toggle() {
    if (slide.current?.playState === "running") return;
    const next = japanese ? "en" : "ja";
    const thumb = indicator.current;
    if (thumb?.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      slide.current?.cancel();
      const from = japanese ? "100%" : "0";
      const to = japanese ? "0" : "100%";
      slide.current = thumb.animate(
        [{ transform: `translateX(${from})` }, { transform: `translateX(${to})` }],
        { duration: 200, easing: "cubic-bezier(.22, 1, .36, 1)", fill: "forwards" },
      );
      try {
        await slide.current.finished;
      } catch {
        return;
      }
    }
    change(next);
  }

  return (
    <button
      type="button"
      className={styles.switcher}
      role="switch"
      aria-label={label}
      aria-checked={japanese}
      onClick={() => void toggle()}
    >
      <span className={styles.track} aria-hidden="true">
        <span ref={indicator} className={styles.indicator} />
        <span className={styles.option} data-active={!japanese}>EN</span>
        <span className={styles.option} data-active={japanese}>JP</span>
      </span>
    </button>
  );
}
