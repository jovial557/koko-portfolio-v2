import type { Metadata } from "next";
import { Figtree, IBM_Plex_Mono, Instrument_Sans, Instrument_Serif, Noto_Sans_JP } from "next/font/google";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { notFound } from "next/navigation";
import { getMessages, getTranslations } from "next-intl/server";
import { SiteNavigation } from "@/components/site-navigation";
import { routing } from "@/i18n/routing";
import "../globals.css";

const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree" });
const instrumentSans = Instrument_Sans({ subsets: ["latin"], variable: "--font-instrument-sans" });
const instrumentSerif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: "italic", variable: "--font-instrument-serif" });
const ibmPlexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: "400", variable: "--font-ibm-plex-mono" });

const notoSansJP = Noto_Sans_JP({ weight: "400", preload: false, variable: "--font-noto-sans-jp" });

export const metadata: Metadata = { metadataBase: new URL("https://konatsukoko.com") };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

// Apply a saved preference before the page paints. Without one the site opens in light mode.
const initializeTheme = `try {
  const theme = localStorage.getItem("koko-theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {}`;

export default async function RootLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const [t, messages] = await Promise.all([
    getTranslations({ locale, namespace: "navigation" }),
    getMessages({ locale }),
  ]);
  const labels = {
    language: t("language"),
    primary: t("primary"),
    home: t("home"),
    menu: t("menu"),
    play: t("play"),
    about: t("about"),
    resume: t("resume"),
    theme: t("theme"),
    newYork: t("newYork"),
    tokyo: t("tokyo"),
  };

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      // The Japanese font variable is always present so the English page can set
      // Japanese text in it while the intro morphs; its files only load once used.
      className={`${figtree.variable} ${instrumentSans.variable} ${instrumentSerif.variable} ${ibmPlexMono.variable} ${notoSansJP.variable}`}
    >
      <body>
        <script dangerouslySetInnerHTML={{ __html: initializeTheme }} />
        <a data-locale-text className="skip-link" href="#main-content">{t("skip")}</a>
        <SiteNavigation locale={locale} labels={labels} />
        <NextIntlClientProvider locale={locale} messages={{ carrot: messages.carrot, about: messages.about, home: { projects: messages.home.projects } }}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
