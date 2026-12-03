import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { localizedPath, type Locale } from "./routing";

export async function pageMetadata(locale: Locale, page: "home" | "about"): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: `metadata.${page}` });
  const path = page === "home" ? "/" : "/about";
  const en = localizedPath(path, "en");
  const ja = localizedPath(path, "ja");
  return {
    title: t("title"),
    description: t("description"),
    alternates: { canonical: localizedPath(path, locale), languages: { en, ja, "x-default": en } },
  };
}
