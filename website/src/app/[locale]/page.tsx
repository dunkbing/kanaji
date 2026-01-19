import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Apple, Play, ChevronDown } from "lucide-react";
import { FloatingKanji } from "@/components/floating-kanji";
import { LanguageSwitcher } from "@/components/language-switcher";

const colors = {
  primary: "#4A7C59",
  primaryLight: "#E8F5E9",
  primaryDark: "#2E5A3A",
  tertiary: "#C17F59",
  tertiaryLight: "#FDEEE6",
  background: "#F9F6F0",
  surface: "#FFFFFF",
  surfaceVariant: "#F3EFE7",
  text: "#3D3D3D",
  textMuted: "#6B6B6B",
  border: "#D4CFC4",
};

const screenshots = ["1", "2", "3", "4", "5", "6", "7", "8"];

export default function LandingPage() {
  const t = useTranslations();

  return (
    <div className="min-h-screen" style={{ background: colors.background }}>
      {/* Header */}
      <header
        className="fixed top-0 left-0 right-0 z-50 backdrop-blur-md"
        style={{
          background: `${colors.surface}cc`,
          borderBottom: `1px solid ${colors.border}`,
        }}
      >
        <div className="max-w-6xl mx-auto px-6 py-4 flex justify-between items-center">
          <Link href="/" className="flex items-center gap-3">
            <Image
              src="/kanaji-icon.png"
              alt="Kanaji"
              width={40}
              height={40}
              className="rounded-xl"
            />
            <span className="text-xl font-bold" style={{ color: colors.text }}>
              Kanaji
            </span>
          </Link>
          <nav className="flex items-center gap-6">
            <LanguageSwitcher />
            <Link
              href="/privacy"
              className="font-medium transition-colors hover:opacity-80"
              style={{ color: colors.textMuted }}
            >
              {t("nav.privacy")}
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="relative min-h-screen flex items-center justify-center overflow-hidden pt-20">
          <FloatingKanji />

          <div className="relative z-10 max-w-4xl mx-auto px-6 text-center">
            {/* Logo */}
            <div className="mb-8 flex justify-center">
              <Image
                src="/kanaji-icon.png"
                alt="Kanaji"
                width={112}
                height={112}
                className="rounded-3xl"
              />
            </div>

            {/* App Name */}
            <h1
              className="text-5xl md:text-7xl font-bold mb-4 tracking-tight"
              style={{ color: colors.text }}
            >
              {t("hero.title")}
            </h1>
            <p
              className="text-xl md:text-2xl font-medium mb-6"
              style={{ color: colors.primary }}
            >
              {t("hero.subtitle")}
            </p>

            {/* Tagline */}
            <p
              className="text-lg md:text-xl mb-4 max-w-2xl mx-auto leading-relaxed"
              style={{ color: colors.textMuted }}
            >
              {t("hero.tagline")}
            </p>
            <p
              className="text-base mb-10 max-w-xl mx-auto"
              style={{ color: colors.textMuted }}
            >
              {t("hero.description")}
            </p>

            {/* CTA Buttons */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <a
                href="https://apps.apple.com/app/id6746691565"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-3 text-white px-8 py-4 rounded-full text-lg font-semibold shadow-xl hover:shadow-2xl hover:scale-105 transition-all duration-300"
                style={{ background: colors.text }}
              >
                <Apple className="w-6 h-6" />
                {t("hero.appStore")}
              </a>
              <a
                href="https://play.google.com/store/apps/details?id=kanaji.db99.dev"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-3 text-white px-8 py-4 rounded-full text-lg font-semibold shadow-xl hover:shadow-2xl hover:scale-105 transition-all duration-300"
                style={{
                  background: `linear-gradient(135deg, ${colors.primary}, ${colors.primaryDark})`,
                }}
              >
                <Play className="w-6 h-6" />
                {t("hero.playStore")}
              </a>
            </div>

            {/* Scroll Indicator */}
            <div className="mt-20 animate-bounce">
              <ChevronDown
                className="w-6 h-6 mx-auto"
                style={{ color: colors.textMuted }}
              />
            </div>
          </div>
        </section>

        {/* Screenshots Section */}
        <section
          id="screenshots"
          className="py-24 px-6"
          style={{ background: colors.surfaceVariant }}
        >
          <div className="max-w-7xl mx-auto">
            <div className="text-center mb-16">
              <h2
                className="text-4xl font-bold mb-4"
                style={{ color: colors.text }}
              >
                {t("screenshots.title")}
              </h2>
              <p
                className="text-lg max-w-2xl mx-auto"
                style={{ color: colors.textMuted }}
              >
                {t("screenshots.subtitle")}
              </p>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6 md:gap-8">
              {screenshots.map((src) => (
                <div key={src} className="flex flex-col gap-4">
                  <div
                    className="rounded-2xl overflow-hidden shadow-lg hover:shadow-xl transition-shadow duration-300"
                    style={{ background: colors.surface }}
                  >
                    <Image
                      src={`/screenshots/${src}.webp`}
                      alt={t(`screenshots.captions.${src}`)}
                      width={300}
                      height={600}
                      className="w-full h-auto"
                      loading="lazy"
                    />
                  </div>
                  <p
                    className="text-sm text-center font-medium leading-snug"
                    style={{ color: colors.textMuted }}
                  >
                    {t(`screenshots.captions.${src}`)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA Section */}
        <section
          className="py-24 px-6"
          style={{
            background: `linear-gradient(135deg, ${colors.primaryLight}, ${colors.tertiaryLight})`,
          }}
        >
          <div className="max-w-4xl mx-auto text-center">
            <h2
              className="text-3xl font-bold mb-6"
              style={{ color: colors.text }}
            >
              {t("cta.title")}
            </h2>
            <p
              className="text-lg mb-10 max-w-xl mx-auto"
              style={{ color: colors.textMuted }}
            >
              {t("cta.description")}
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <a
                href="https://apps.apple.com/app/id6746691565"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-3 text-white px-7 py-3 rounded-full font-semibold shadow-xl hover:opacity-90 transition-all duration-300"
                style={{ background: colors.text }}
              >
                <Apple className="w-5 h-5" />
                {t("cta.appStore")}
              </a>
              <a
                href="https://play.google.com/store/apps/details?id=kanaji.db99.dev"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-3 text-white px-7 py-3 rounded-full font-semibold shadow-xl hover:opacity-90 transition-all duration-300"
                style={{
                  background: `linear-gradient(135deg, ${colors.primary}, ${colors.primaryDark})`,
                }}
              >
                <Play className="w-5 h-5" />
                {t("cta.playStore")}
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer
        className="py-12 px-6"
        style={{
          background: colors.surface,
          borderTop: `1px solid ${colors.border}`,
        }}
      >
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row justify-between items-center gap-6">
          <div className="flex items-center gap-3">
            <Image
              src="/kanaji-icon.png"
              alt="Kanaji"
              width={40}
              height={40}
              className="rounded-xl"
            />
            <span className="text-lg font-bold" style={{ color: colors.text }}>
              Kanaji
            </span>
          </div>
          <nav className="flex items-center gap-6">
            <Link
              href="/privacy"
              className="transition-colors hover:opacity-80"
              style={{ color: colors.textMuted }}
            >
              {t("footer.privacy")}
            </Link>
            <a
              href="https://db99.dev"
              className="transition-colors hover:opacity-80"
              style={{ color: colors.textMuted }}
            >
              {t("footer.developer")}
            </a>
          </nav>
          <p className="text-sm" style={{ color: colors.textMuted }}>
            {t("footer.madeWith")}
          </p>
        </div>
      </footer>
    </div>
  );
}
