import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/components/language-switcher";

const colors = {
  primary: "#4A7C59",
  background: "#F9F6F0",
  surface: "#FFFFFF",
  text: "#3D3D3D",
  textMuted: "#6B6B6B",
  border: "#D4CFC4",
};

export default function PrivacyPage() {
  const t = useTranslations("privacy");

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
          </nav>
        </div>
      </header>

      {/* Content */}
      <main className="pt-24 pb-16 px-6">
        <div
          className="max-w-2xl mx-auto p-8 rounded-2xl"
          style={{ background: colors.surface }}
        >
          <h1
            className="text-3xl font-bold mb-4"
            style={{ color: colors.primary }}
          >
            {t("title")}
          </h1>
          <p className="italic mb-8" style={{ color: colors.textMuted }}>
            {t("lastUpdated")}
          </p>

          <section className="mb-6">
            <h2
              className="text-xl font-semibold mb-3"
              style={{ color: colors.primary }}
            >
              {t("personalInfo.title")}
            </h2>
            <p style={{ color: colors.text }}>{t("personalInfo.content")}</p>
          </section>

          <section className="mb-6">
            <h2
              className="text-xl font-semibold mb-3"
              style={{ color: colors.primary }}
            >
              {t("dataStorage.title")}
            </h2>
            <p style={{ color: colors.text }}>{t("dataStorage.content")}</p>
          </section>

          <section className="mb-6">
            <h2
              className="text-xl font-semibold mb-3"
              style={{ color: colors.primary }}
            >
              {t("thirdParty.title")}
            </h2>
            <p style={{ color: colors.text }}>{t("thirdParty.content")}</p>
          </section>

          <section>
            <h2
              className="text-xl font-semibold mb-3"
              style={{ color: colors.primary }}
            >
              {t("contact.title")}
            </h2>
            <p style={{ color: colors.text }}>{t("contact.content")}</p>
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer
        className="py-8 px-6"
        style={{
          background: colors.surface,
          borderTop: `1px solid ${colors.border}`,
        }}
      >
        <div className="max-w-6xl mx-auto flex justify-center items-center">
          <Link
            href="/"
            className="transition-colors hover:opacity-80"
            style={{ color: colors.textMuted }}
          >
            {t("backToHome")}
          </Link>
        </div>
      </footer>
    </div>
  );
}
