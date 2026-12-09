import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { pageMetadata } from "@/i18n/metadata";
import { routing } from "@/i18n/routing";
import { getLocale, getTranslations } from "next-intl/server";
import { IntroColumns, type IntroCopy } from "@/components/intro-columns";
import { parseRich } from "@/components/intro-morph";
import { PlayfulAbout } from "@/components/playful-about";
import { PortfolioCursorList } from "@/components/portfolio-cursor-list";
import { Carrot } from "@/components/carrot/carrot";
import { portfolioSections, projectRegistry, projectMessageKey } from "@/lib/carrot/project-links";

const projects = [
  { id: "coming-soon", number: "01", href: projectRegistry["coming-soon"].href, image: null },
  { id: "muji", number: "02", href: projectRegistry.muji.href, image: "/images/muji-preview.png" },
  { id: "redline", number: "03", href: projectRegistry.redline.href, image: "/images/redline-preview.jpg" },
  { id: "nypl", number: "04", href: projectRegistry.nypl.href, image: "/images/nypl-preview.png" },
] as const;

const previewSources = {
  equation: "/images/equation.png",
  worldBuilding: "/images/world-building.jpeg",
  apple: "/images/apple.jpg",
  ghibli: "/images/ghibli%20meme.jpg",
  bauhaus: "/images/bauhaus%20chair.jpg",
} as const;

export default async function HomePage() {
  const [locale, t, english, japanese] = await Promise.all([
    getLocale(),
    getTranslations("home"),
    getTranslations({ locale: "en", namespace: "home" }),
    getTranslations({ locale: "ja", namespace: "home" }),
  ]);
  // Both languages travel with the page so the intro can morph between them
  // without waiting for the route change.
  const introCopy = Object.fromEntries(
    (["first", "second", "third"] as const).map((key) => [
      key,
      { en: parseRich(english.raw(key)), ja: parseRich(japanese.raw(key)) },
    ]),
  ) as IntroCopy;
  const previews = Object.fromEntries(
    Object.entries(previewSources).map(([id, src]) => [id, { src, alt: t(`previewAlt.${id}`) }]),
  );

  return (
    <main id="main-content" lang={locale} className="homepage" tabIndex={-1}>
      <section className="intro" aria-labelledby={portfolioSections.introduction.elementId}>
        <h1 data-locale-text="intro-title" id={portfolioSections.introduction.elementId}>{t("title")}</h1>
        <PlayfulAbout previews={previews}>
          <IntroColumns locale={locale === "ja" ? "ja" : "en"} copy={introCopy} />
        </PlayfulAbout>
      </section>

      <section className="selected-works" aria-labelledby={portfolioSections["selected-works"].elementId}>
        <h2 data-locale-text id={portfolioSections["selected-works"].elementId} tabIndex={-1}>
          {t("selectedWorks")} <span data-scramble-ignore>(01-04)</span>
        </h2>
        <PortfolioCursorList
          projects={projects.map((project) => ({
            ...project,
            title: t(`projects.${projectMessageKey(project.id)}.title`),
            category: t(`projects.${projectMessageKey(project.id)}.category`),
          }))}
          viewProject={t("viewProject")}
        />
      </section>
      <Carrot />
    </main>
  );
}

export async function generateMetadata({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  return pageMetadata(locale, "home");
}
