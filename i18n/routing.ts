import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["en", "ja"],
  defaultLocale: "en",
  localePrefix: "as-needed",
});

export type Locale = (typeof routing.locales)[number];


export function localizedPath(path: string, locale: Locale) {
  const base = path.replace(/^\/(?:en|ja)(?=\/|$)/, "") || "/";
  return locale === "ja" ? (base === "/" ? "/ja" : `/ja${base}`) : base;
}
