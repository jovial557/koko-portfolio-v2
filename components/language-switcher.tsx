"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLayoutEffect } from "react";
import { localizedPath, type Locale } from "@/i18n/routing";
import { queueLocaleScramble, resumeLocaleScramble } from "./locale-scramble";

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

  return (
    <div className="language-switcher" role="group" aria-label={label}>
      {(["en", "ja"] as const).map((next, index) => (
        <span key={next}>
          {index > 0 && <span className="language-divider" aria-hidden="true">/</span>}
          <Link
            href={localizedPath(pathname, next)}
            lang={next}
            hrefLang={next}
            aria-label={next === "en" ? "English" : "日本語"}
            aria-current={locale === next ? "true" : undefined}
            prefetch={false}
            scroll={false}
            onNavigate={(event) => {
              event.preventDefault();
              change(next);
            }}
          >
            {next === "en" ? "EN" : "JP"}
          </Link>
        </span>
      ))}
    </div>
  );
}
