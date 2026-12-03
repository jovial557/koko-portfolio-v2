import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { pageMetadata } from "@/i18n/metadata";
import { routing } from "@/i18n/routing";
import { getLocale, getTranslations } from "next-intl/server";
import { Inter } from "next/font/google";
import FilmDiary from "@/components/about/film-diary";
import TextsCloud from "@/components/about/texts-cloud";
import styles from "./about.module.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-film-diary" });

export default async function AboutPage() {
  const [locale, t] = await Promise.all([getLocale(), getTranslations("about")]);
  return (
    <main id="main-content" lang={locale} tabIndex={-1} className={`${styles.about} ${inter.variable}`}>
      <section aria-labelledby="film-diary-heading">
        <h1 className={styles.heading} id="film-diary-heading" data-locale-text>{t("drag")}</h1>
        <div className={styles.clip}>
          <div className={styles.diary}>
            <FilmDiary />
          </div>
        </div>
      </section>
      <section className={styles.toolbox} aria-labelledby="toolbox-heading">
        <h2 id="toolbox-heading" className={styles.toolboxHeading} data-locale-text>{t("toolbox")}</h2>
        <TextsCloud words={[
          t("skills.product"), t("skills.artDirection"), "Figma", "FLORA",
          t("skills.creativeTechnology"), "Codex", "Claude", t("skills.research"),
          t("skills.interaction"), "ElevenLabs", "Figma Weave", "Jitter",
          "Adobe Creative Suite", "Vercel",
        ]} />
      </section>
    </main>
  );
}

export async function generateMetadata({ params }: PageProps<"/[locale]/about">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  return pageMetadata(locale, "about");
}
