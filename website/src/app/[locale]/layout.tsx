import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import "../globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "metadata" });

  return {
    metadataBase: new URL("https://kanaji.db99.dev"),
    title: t("title"),
    description: t("description"),
    keywords:
      "japanese, kanji, learn japanese, jlpt, kanji study, japanese learning app, hiragana, katakana, stroke order, flashcards",
    authors: [{ name: "db99" }],
    applicationName: "Kanaji",
    openGraph: {
      type: "website",
      title: t("title"),
      description: t("description"),
      siteName: "Kanaji",
      locale: locale === "vi" ? "vi_VN" : "en_US",
      images: [{ url: "/kanaji-og.png" }],
    },
    twitter: {
      card: "summary_large_image",
      title: t("title"),
      description: t("description"),
      images: ["/kanaji-og.png"],
    },
    other: {
      "apple-itunes-app": "app-id=6746691565",
      "google-play-app": "app-id=kanaji.db99.dev",
    },
  };
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as "en" | "vi")) {
    notFound();
  }

  const messages = await getMessages();

  return (
    <html lang={locale}>
      <body className={`${geistSans.variable} antialiased`}>
        <NextIntlClientProvider messages={messages}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
