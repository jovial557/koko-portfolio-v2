"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { localizedPath, type Locale } from "@/i18n/routing";
import { queueLocaleScramble, resumeLocaleScramble } from "./locale-scramble";
import { startIntroTransition, warmLocaleFonts } from "./locale-transition";
import styles from "./language-switcher.module.css";

const preferenceKey = "koko-language";
type Router = ReturnType<typeof useRouter>;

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

// The language asked for last, until the route has caught up with it.
let requested: Locale | null = null;
export const localeRequestEvent = "koko:locale-request";

/**
 * Switches the site language: morphs the intro from the click, scrambles the
 * short strings once the route commits, and navigates. Used by the switcher
 * and by Carrot when a visitor asks for another language.
 */
export async function switchLocale(router: Router, locale: Locale, pathname: string, next: Locale) {
  if (next === locale && !requested) return;
  const returning = next === locale;
  const target = localizedPath(pathname, next);
  const destination = (next === "en" ? clientPath(target) : target) + location.search + location.hash;
  requested = next;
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

/** The language the site is heading to (or showing). */
export function requestedLocale(locale: Locale): Locale {
  return requested ?? locale;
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

  useLayoutEffect(() => {
    requested = null;
  }, [locale]);

  useEffect(() => {
    if (locale !== "en") return;
    // Fetch the Japanese font subsets while the page is idle.
    const timer = window.setTimeout(() => void warmLocaleFonts("ja"), 1500);
    return () => window.clearTimeout(timer);
  }, [locale]);

  function slideTo(goingJapanese: boolean) {
    const thumb = indicator.current;
    if (!thumb?.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const from = goingJapanese ? "0" : "100%";
    const to = goingJapanese ? "100%" : "0";
    slide.current?.cancel();
    slide.current = thumb.animate(
      [{ transform: `translateX(${from})` }, { transform: `translateX(${to})` }],
      { duration: 220, easing: "cubic-bezier(.22, 1, .36, 1)", fill: "forwards" },
    );
  }

  // Someone else (Carrot) asked for a language: move the thumb with it.
  useEffect(() => {
    const onRequest = (event: Event) => {
      const next = (event as CustomEvent<Locale>).detail;
      if (next !== requestedLocale(locale)) slideTo(next === "ja");
    };
    window.addEventListener(localeRequestEvent, onRequest);
    return () => window.removeEventListener(localeRequestEvent, onRequest);
  });

  function toggle() {
    const goingJapanese = requestedLocale(locale) !== "ja";
    // The thumb and the text move together, from the very click.
    slideTo(goingJapanese);
    void switchLocale(router, locale, pathname, goingJapanese ? "ja" : "en");
  }

  return (
    <button
      type="button"
      className={styles.switcher}
      role="switch"
      aria-label={label}
      aria-checked={japanese}
      onClick={toggle}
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
