"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import { resumeUrl } from "@/lib/carrot/project-links";
import { LanguageSwitcher, useLocaleNavigation } from "./language-switcher";
import { localizedPath, type Locale } from "@/i18n/routing";
import { ScrambleText } from "./scramble-text";

type Labels = Record<
  "language" | "primary" | "home" | "menu" | "play" | "about" | "resume" | "theme" | "newYork" | "tokyo",
  string
>;

const originalSite = "https://konatsukoko.com";

const timezones = [
  { city: "newYork", timeZone: "America/New_York" },
  { city: "tokyo", timeZone: "Asia/Tokyo" },
] as const;
const clockFormat = { hour: "numeric", minute: "2-digit" } as const;
const holdTime = 4000;
const rollTime = 1200;
const rollEase = [0.65, 0, 0.35, 1] as const;

function ClockLine({ children, reduced }: { children: string; reduced: boolean }) {
  const present = useIsPresent();

  return (
    <motion.span
      aria-hidden={!present}
      data-locale-text
      style={{ position: "absolute", inset: 0 }}
      initial={{ y: reduced ? 0 : "100%" }}
      animate={{ y: 0 }}
      exit={{ y: reduced ? 0 : "-100%" }}
      transition={{ duration: reduced ? 0 : rollTime / 1000, ease: rollEase }}
    >
      {children}
    </motion.span>
  );
}

function SiteClock({ locale, labels }: { locale: Locale; labels: Labels }) {
  const [timestamp, setTimestamp] = useState<number>();
  const [active, setActive] = useState(0);
  const reduced = Boolean(useReducedMotion());

  const formatters = useMemo(
    () => timezones.map(({ timeZone }) => new Intl.DateTimeFormat(locale, { ...clockFormat, timeZone })),
    [locale],
  );
  // Reserve room for both cities and the widest morning or afternoon time.
  const sampleTimes = useMemo(() => {
    const utc = new Intl.DateTimeFormat(locale, { ...clockFormat, timeZone: "UTC" });
    return [utc.format(0), utc.format(12 * 3_600_000)];
  }, [locale]);

  useEffect(() => {
    const update = () => setTimestamp(Date.now());
    const timer = window.setInterval(update, 1000);
    update();
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let timer: number;
    function advance() {
      setActive((current) => (current + 1) % timezones.length);
      timer = window.setTimeout(advance, holdTime + (reduced ? 0 : rollTime));
    }
    timer = window.setTimeout(advance, holdTime);
    return () => window.clearTimeout(timer);
  }, [reduced]);

  const zone = timezones[active];
  const time = timestamp === undefined ? "" : formatters[active].format(timestamp);

  return (
    <span className="site-clock" style={{ position: "relative", display: "grid", overflow: "hidden" }}>
      {timezones.flatMap(({ city }) =>
        sampleTimes.map((sample) => (
          <span key={`${city}-${sample}`} aria-hidden="true" style={{ gridArea: "1 / 1", visibility: "hidden" }}>
            {labels[city]} {sample}
          </span>
        )),
      )}
      <AnimatePresence initial={false} mode="sync">
        <ClockLine key={zone.timeZone} reduced={reduced}>
          {`${labels[zone.city]} ${time}`}
        </ClockLine>
      </AnimatePresence>
    </span>
  );
}

function toggleTheme() {
  const root = document.documentElement;
  const current = getComputedStyle(root).colorScheme;
  const theme = current === "dark" ? "light" : "dark";
  root.dataset.theme = theme;

  try {
    localStorage.setItem("koko-theme", theme);
  } catch {
    // The current page can still change theme when storage is unavailable.
  }
}

// A hanging bulb: the cord and bulb sit in one group so a click can pull them down and let them spring back.
function ThemeBulb({ pulls }: { pulls: number }) {
  return (
    <svg className="theme-bulb" viewBox="0 0 44 78" width="44" height="78" aria-hidden="true" focusable="false">
      <g className="theme-bulb-sway">
        <g key={pulls} className={pulls > 0 ? "theme-bulb-pull" : undefined}>
          <line className="theme-bulb-cord" x1="22" y1="-80" x2="22" y2="34" />
          <path className="theme-bulb-socket" d="M18 32 L26 32 L27 42 L17 42 Z" />
          <g className="theme-bulb-glow">
            <path
              className="theme-bulb-glass"
              d="M17.5 42 L26.5 42 L26.5 46 C33 50, 35 56, 35 61 C35 69, 29 73, 22 73 C15 73, 9 69, 9 61 C9 56, 11 50, 17.5 46 Z"
            />
          </g>
        </g>
      </g>
    </svg>
  );
}

export function SiteNavigation({ locale, labels }: { locale: Locale; labels: Labels }) {
  const [pulls, setPulls] = useState(0);
  useLocaleNavigation(locale);
  return (
    <header className="site-header">
      <Link className="site-brand" href={localizedPath("/", locale)} aria-label={labels.home}>KOKONA</Link>
      <SiteClock locale={locale} labels={labels} />
      <div className="header-actions">
        <details
          className="mobile-menu"
          onKeyDown={(event) => {
            if (event.key === "Escape" && event.currentTarget.open) {
              event.currentTarget.open = false;
              event.currentTarget.querySelector("summary")?.focus();
            }
          }}
        >
          <summary data-locale-text>{labels.menu}</summary>
          <NavigationLinks locale={locale} labels={labels} />
        </details>
        <div className="desktop-menu">
          <NavigationLinks locale={locale} labels={labels} />
        </div>
        <button
          className="theme-button"
          type="button"
          onClick={() => {
            toggleTheme();
            setPulls((count) => count + 1);
          }}
          aria-label={labels.theme}
        >
          <ThemeBulb pulls={pulls} />
        </button>
      </div>
    </header>
  );
}

function NavigationLinks({ locale, labels }: { locale: Locale; labels: Labels }) {
  return (
    <nav className="site-nav" aria-label={labels.primary}>
      <ScrambleText label={labels.play} href={`${originalSite}/play`} />
      <ScrambleText label={labels.about} href={localizedPath("/about", locale)} />
      <ScrambleText label={labels.resume} href={resumeUrl} />
      <LanguageSwitcher locale={locale} label={labels.language} />
    </nav>
  );
}
