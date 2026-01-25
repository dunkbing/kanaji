import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, BookOpen, Pen, Volume2 } from "lucide-react";
import { getCharacter, getCharacterRadicals } from "@/db/character-repository";
import { StrokeDisplay } from "@/components/stroke-display";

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

type Props = {
  params: Promise<{ locale: string; char: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, char } = await params;
  const decodedChar = decodeURIComponent(char);
  const character = await getCharacter(decodedChar);

  if (!character) {
    return { title: "Character Not Found" };
  }

  const meanings = character.meanings.slice(0, 3).join(", ");
  const title = `${character.character} - ${meanings} | Kanaji`;
  const description =
    locale === "vi"
      ? `Học chữ ${character.character} với nghĩa: ${character.meaningsVi.join(", ") || meanings}. Số nét: ${character.strokeCount}.`
      : `Learn ${character.character} with meanings: ${meanings}. Stroke count: ${character.strokeCount}.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
    },
  };
}

export default async function CharacterDetailPage({ params }: Props) {
  const { locale, char } = await params;
  const decodedChar = decodeURIComponent(char);

  const [character, radicals] = await Promise.all([
    getCharacter(decodedChar),
    getCharacterRadicals(decodedChar),
  ]);

  if (!character) {
    notFound();
  }

  const isVietnamese = locale === "vi";

  return (
    <div className="min-h-screen" style={{ background: colors.background }}>
      {/* Header */}
      <header
        className="sticky top-0 z-50 backdrop-blur-md"
        style={{
          background: `${colors.surface}cc`,
          borderBottom: `1px solid ${colors.border}`,
        }}
      >
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center gap-4">
          <Link
            href={`/${locale}`}
            className="p-2 rounded-lg hover:bg-gray-100 transition-colors"
            aria-label="Back to home"
          >
            <ArrowLeft className="w-5 h-5" style={{ color: colors.text }} />
          </Link>
          <h1 className="text-xl font-bold" style={{ color: colors.text }}>
            {character.character}
          </h1>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-8">
        {/* Download CTA */}
        <section
          className="rounded-2xl p-6 mb-8 text-center"
          style={{
            background: `linear-gradient(135deg, ${colors.primaryLight}, ${colors.tertiaryLight})`,
          }}
        >
          <p className="mb-4" style={{ color: colors.textMuted }}>
            {isVietnamese
              ? "Tải ứng dụng Kanaji để luyện tập viết và học từ mới."
              : "Download the Kanaji app to practice writing and learn vocabulary."}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <a
              href="https://apps.apple.com/app/id6746691565"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-white px-6 py-3 rounded-full font-semibold shadow-lg hover:opacity-90 transition-all"
              style={{ background: colors.text }}
            >
              App Store
            </a>
            <a
              href="https://play.google.com/store/apps/details?id=kanaji.db99.dev"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-white px-6 py-3 rounded-full font-semibold shadow-lg hover:opacity-90 transition-all"
              style={{
                background: `linear-gradient(135deg, ${colors.primary}, ${colors.primaryDark})`,
              }}
            >
              Google Play
            </a>
          </div>
        </section>

        {/* Character Display */}
        <div className="flex flex-col md:flex-row gap-8 mb-8">
          {/* Stroke animation */}
          <div
            className="flex-shrink-0 rounded-2xl p-6 shadow-sm"
            style={{ background: colors.surface }}
          >
            <StrokeDisplay
              character={character.character}
              strokes={character.strokes}
              size={250}
              animated={true}
            />
            <p
              className="text-center mt-4 text-sm"
              style={{ color: colors.textMuted }}
            >
              {character.strokeCount}{" "}
              {isVietnamese
                ? "nét"
                : character.strokeCount === 1
                  ? "stroke"
                  : "strokes"}
            </p>
          </div>

          {/* Character info */}
          <div className="flex-1 space-y-6">
            {/* Main character */}
            <div className="text-center md:text-left">
              <span
                className="text-8xl md:text-9xl font-bold"
                style={{ color: colors.text }}
              >
                {character.character}
              </span>
            </div>

            {/* Classifications badges */}
            <div className="flex flex-wrap gap-2">
              {character.jlptLevel && (
                <span
                  className="px-3 py-1 rounded-full text-sm font-medium"
                  style={{
                    background: colors.primaryLight,
                    color: colors.primaryDark,
                  }}
                >
                  JLPT N{character.jlptLevel}
                </span>
              )}
              {character.grade && (
                <span
                  className="px-3 py-1 rounded-full text-sm font-medium"
                  style={{
                    background: colors.tertiaryLight,
                    color: colors.tertiary,
                  }}
                >
                  {isVietnamese
                    ? `Lớp ${character.grade}`
                    : `Grade ${character.grade}`}
                </span>
              )}
              {character.frequency && (
                <span
                  className="px-3 py-1 rounded-full text-sm font-medium"
                  style={{
                    background: colors.surfaceVariant,
                    color: colors.textMuted,
                  }}
                >
                  #{character.frequency}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Meanings Section */}
        <section
          className="rounded-2xl p-6 mb-6 shadow-sm"
          style={{ background: colors.surface }}
        >
          <h2
            className="flex items-center gap-2 text-lg font-semibold mb-4"
            style={{ color: colors.text }}
          >
            <BookOpen className="w-5 h-5" style={{ color: colors.primary }} />
            {isVietnamese ? "Nghĩa" : "Meanings"}
          </h2>
          <div className="space-y-3">
            {/* English meanings */}
            <div>
              <span
                className="text-xs font-medium uppercase tracking-wider"
                style={{ color: colors.textMuted }}
              >
                English
              </span>
              <p className="text-lg" style={{ color: colors.text }}>
                {character.meanings.join(", ")}
              </p>
            </div>
            {/* Vietnamese meanings */}
            {character.meaningsVi.length > 0 && (
              <div>
                <span
                  className="text-xs font-medium uppercase tracking-wider"
                  style={{ color: colors.textMuted }}
                >
                  Tiếng Việt
                </span>
                <p className="text-lg" style={{ color: colors.text }}>
                  {character.meaningsVi.join(", ")}
                </p>
              </div>
            )}
            {/* Hanviet */}
            {character.hanviet && (
              <div>
                <span
                  className="text-xs font-medium uppercase tracking-wider"
                  style={{ color: colors.textMuted }}
                >
                  {isVietnamese ? "Âm Hán Việt" : "Sino-Vietnamese"}
                </span>
                <p
                  className="text-lg font-medium"
                  style={{ color: colors.primary }}
                >
                  {character.hanviet}
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Readings Section */}
        <section
          className="rounded-2xl p-6 mb-6 shadow-sm"
          style={{ background: colors.surface }}
        >
          <h2
            className="flex items-center gap-2 text-lg font-semibold mb-4"
            style={{ color: colors.text }}
          >
            <Volume2 className="w-5 h-5" style={{ color: colors.primary }} />
            {isVietnamese ? "Cách đọc" : "Readings"}
          </h2>
          <div className="grid md:grid-cols-2 gap-6">
            {/* On'yomi */}
            {character.onReadings.length > 0 && (
              <div>
                <span
                  className="text-xs font-medium uppercase tracking-wider"
                  style={{ color: colors.textMuted }}
                >
                  {isVietnamese ? "Âm On (Âm Hán)" : "On'yomi (Chinese)"}
                </span>
                <p className="text-xl mt-1" style={{ color: colors.text }}>
                  {character.onReadings.join("・")}
                </p>
              </div>
            )}
            {/* Kun'yomi */}
            {character.kunReadings.length > 0 && (
              <div>
                <span
                  className="text-xs font-medium uppercase tracking-wider"
                  style={{ color: colors.textMuted }}
                >
                  {isVietnamese ? "Âm Kun (Âm Nhật)" : "Kun'yomi (Japanese)"}
                </span>
                <p className="text-xl mt-1" style={{ color: colors.text }}>
                  {character.kunReadings.join("・")}
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Radicals Section */}
        {radicals.length > 0 && (
          <section
            className="rounded-2xl p-6 mb-6 shadow-sm"
            style={{ background: colors.surface }}
          >
            <h2
              className="flex items-center gap-2 text-lg font-semibold mb-4"
              style={{ color: colors.text }}
            >
              <Pen className="w-5 h-5" style={{ color: colors.primary }} />
              {isVietnamese ? "Bộ thủ" : "Radicals"}
            </h2>
            <div className="flex flex-wrap gap-3">
              {radicals.map((r, index) => (
                <div
                  key={index}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg"
                  style={{ background: colors.surfaceVariant }}
                >
                  <span className="text-2xl" style={{ color: colors.text }}>
                    {r.radical}
                  </span>
                  <span className="text-sm" style={{ color: colors.textMuted }}>
                    {isVietnamese ? r.meaningVi || r.meaning : r.meaning}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Footer */}
      <footer
        className="py-8 px-6 mt-12"
        style={{
          background: colors.surface,
          borderTop: `1px solid ${colors.border}`,
        }}
      >
        <div className="max-w-4xl mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
          <Link
            href={`/${locale}`}
            className="text-lg font-bold"
            style={{ color: colors.text }}
          >
            Kanaji
          </Link>
          <nav className="flex items-center gap-6">
            <Link
              href={`/${locale}/privacy`}
              className="text-sm hover:opacity-80 transition-colors"
              style={{ color: colors.textMuted }}
            >
              {isVietnamese ? "Chính sách bảo mật" : "Privacy Policy"}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
