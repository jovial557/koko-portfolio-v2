"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { localizedPath, type Locale } from "@/i18n/routing";
import { queueLocaleScramble, resumeLocaleScramble } from "./locale-scramble";
import { startIntroTransition, warmLocaleFonts } from "./locale-transition";
import styles from "./language-switcher.module.css";

const preferenceKey = "koko-language";

// "/" is rewritten to "/en" on the server and the CDN does not serve the RSC
// payload for that rewrite, so client navigations target the real route.
function clientPath(path: string) {
  return path === "/" ? "/en" : `/en${path}`;
}

export function useLocaleNavigation(locale: Locale) {
  const router = useRouter();
  const pathname = usePathname();

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.lang = locale;
    resumeLocaleScramble(locale);
    if (locale === "en" && /^\/en(?:\/|$)/.test(location.pathname)) {
      // The switcher navigates to /en/... because the CDN answers client
      // (RSC) requests for the rewritten "/" with HTML, which forces a full page
      // load. Show the public URL once the soft navigation has committed.
      window.history.replaceState(null, "", localizedPath(pathname, "en") + location.search + location.hash);
    }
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
  // The language asked for last, until the route has caught up with it.
  const requested = useRef<Locale | null>(null);
  const japanese = locale === "ja";

  useLayoutEffect(() => () => {
    slide.current?.cancel();
    slide.current = null;
  }, [locale]);

  useLayoutEffect(() => {
    requested.current = null;
  }, [locale]);

  useEffect(() => {
    if (locale !== "en") return;
    // Fetch the Japanese font subsets while the page is idle.
    const timer = window.setTimeout(() => void warmLocaleFonts("ja"), 1500);
    return () => window.clearTimeout(timer);
  }, [locale]);

  async function change(next: Locale) {
    if (next === locale && !requested.current) return;
    const returning = next === locale;
    const target = localizedPath(pathname, next);
    const destination = (next === "en" ? clientPath(target) : target) + location.search + location.hash;
    requested.current = next;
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

    // The intro morphs from the click, not from the route change, so make sure
    // its Japanese glyphs are ready (at most a short wait on a cold cache).
    await Promise.race([warmLocaleFonts(next), new Promise((resolve) => window.setTimeout(resolve, 350))]);
    startIntroTransition(locale, next);
    if (!returning) queueLocaleScramble(next, target);
    router.push(destination, { scroll: false });
  }

  async function toggle() {
    if (slide.current?.playState === "running") return;
    const goingJapanese = (requested.current ?? locale) !== "ja";
    const next = goingJapanese ? "ja" : "en";
    const thumb = indicator.current;
    if (thumb?.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      slide.current?.cancel();
      const from = goingJapanese ? "0" : "100%";
      const to = goingJapanese ? "100%" : "0";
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
    await change(next);
  }

  return (
    <button
      type="button"
      className={styles.switcher}
      role="switch"
      aria-label={label}
      aria-checked={japanese}
      onClick={() => void toggle()}
      onPointerEnter={() => void warmLocaleFonts(japanese ? "en" : "ja")}
      onFocus={() => void warmLocaleFonts(japanese ? "en" : "ja")}
    >
      <span className={styles.track} aria-hidden="true">
        <span ref={indicator} className={styles.indicator} />
        <span className={styles.option} data-active={!japanese}>EN</span>
        <span className={styles.option} data-active={japanese}>JP</span>
      </span>
    </button>
  );
}
