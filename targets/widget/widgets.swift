import WidgetKit
import SwiftUI

// MARK: - Timeline Provider

struct Provider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> WordEntry {
        WordEntry(
            date: Date(),
            configuration: ConfigurationAppIntent(),
            wordData: WordData(
                word: "日本語",
                reading: "にほんご",
                meaning: "Japanese language",
                jlptLevel: "N5",
                deepLinkURL: nil
            )
        )
    }

    func snapshot(for configuration: ConfigurationAppIntent, in context: Context) async -> WordEntry {
        let wordData = fetchWordData(for: configuration)
        return WordEntry(date: Date(), configuration: configuration, wordData: wordData)
    }

    func timeline(for configuration: ConfigurationAppIntent, in context: Context) async -> Timeline<WordEntry> {
        var entries: [WordEntry] = []
        let currentDate = Date()

        // Generate entries based on refresh interval
        let refreshInterval = configuration.refreshInterval.minutes
        let entryCount = 24 * 60 / refreshInterval // Entries for 24 hours

        for i in 0..<min(entryCount, 50) { // Cap at 50 entries
            let entryDate = Calendar.current.date(byAdding: .minute, value: i * refreshInterval, to: currentDate)!
            let wordData = fetchWordData(for: configuration)
            let entry = WordEntry(date: entryDate, configuration: configuration, wordData: wordData)
            entries.append(entry)
        }

        return Timeline(entries: entries, policy: .atEnd)
    }

    private func fetchWordData(for configuration: ConfigurationAppIntent) -> WordData {
        // Check if database is available
        guard DatabaseHelper.shared.isDatabaseAvailable else {
            return WordData(
                word: "開く",
                reading: "ひらく",
                meaning: "Open Kanaji app to sync",
                jlptLevel: "",
                deepLinkURL: URL(string: "kanaji://")
            )
        }

        // Fetch based on display mode
        switch configuration.displayMode {
        case .word:
            if let vocab = DatabaseHelper.shared.getRandomWord() {
                return WordData(
                    word: vocab.kanji,
                    reading: vocab.reading,
                    meaning: vocab.meaning,
                    jlptLevel: vocab.jlptLevel,
                    deepLinkURL: URL(string: "kanaji://vocab/\(vocab.id)")
                )
            }
        case .kanji:
            if let kanji = DatabaseHelper.shared.getRandomKanji() {
                let reading = kanji.kunReadings.first ?? kanji.onReadings.first ?? ""
                // Link to vocab if available, otherwise kanji detail
                let deepLink: URL?
                if let vocabId = kanji.vocabId {
                    deepLink = URL(string: "kanaji://vocab/\(vocabId)")
                } else {
                    let encodedChar = kanji.character.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? kanji.character
                    deepLink = URL(string: "kanaji://kanji/\(encodedChar)")
                }
                return WordData(
                    word: kanji.character,
                    reading: reading,
                    meaning: kanji.meanings.prefix(2).joined(separator: ", "),
                    jlptLevel: kanji.jlptLevel ?? "",
                    deepLinkURL: deepLink
                )
            }
        }

        // Fallback - just open the app
        return WordData(
            word: "漢字",
            reading: "かんじ",
            meaning: "Chinese characters",
            jlptLevel: "N5",
            deepLinkURL: URL(string: "kanaji://")
        )
    }
}

// MARK: - Data Models

struct WordData {
    let word: String
    let reading: String
    let meaning: String
    let jlptLevel: String
    let deepLinkURL: URL?
}

struct WordEntry: TimelineEntry {
    let date: Date
    let configuration: ConfigurationAppIntent
    let wordData: WordData
}

// MARK: - Widget Views

struct KanajiWidgetEntryView: View {
    var entry: Provider.Entry
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var colorScheme

    // Theme colors
    private var backgroundColor: Color {
        colorScheme == .dark ? Color(hex: "1C1C1E") : Color(hex: "F2F2F7")
    }

    private var cardColor: Color {
        colorScheme == .dark ? Color(hex: "2C2C2E") : Color.white
    }

    private var primaryTextColor: Color {
        colorScheme == .dark ? Color.white : Color.black
    }

    private var secondaryTextColor: Color {
        colorScheme == .dark ? Color(hex: "EBEBF5").opacity(0.6) : Color(hex: "3C3C43").opacity(0.6)
    }

    private var accentColor: Color {
        Color(hex: "FF6B6B") // Coral red accent
    }

    var body: some View {
        Group {
            switch family {
            case .systemSmall:
                smallWidget
            case .systemMedium:
                mediumWidget
            case .systemLarge:
                largeWidget
            default:
                smallWidget
            }
        }
        .widgetURL(entry.wordData.deepLinkURL)
    }

    // MARK: - Small Widget

    private var smallWidget: some View {
        VStack(spacing: 4) {
            // Word
            Text(entry.wordData.word)
                .font(.system(size: 32, weight: .bold, design: .rounded))
                .foregroundColor(primaryTextColor)
                .minimumScaleFactor(0.5)
                .lineLimit(1)

            // Reading
            Text(entry.wordData.reading)
                .font(.system(size: 14, weight: .medium))
                .foregroundColor(accentColor)
                .lineLimit(1)

            // Meaning
            Text(entry.wordData.meaning)
                .font(.system(size: 11))
                .foregroundColor(secondaryTextColor)
                .lineLimit(2)
                .multilineTextAlignment(.center)

            Spacer(minLength: 0)

            // JLPT badge
            if !entry.wordData.jlptLevel.isEmpty {
                Text(entry.wordData.jlptLevel)
                    .font(.system(size: 9, weight: .semibold))
                    .foregroundColor(.white)
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .background(accentColor)
                    .cornerRadius(4)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .containerBackground(backgroundColor, for: .widget)
    }

    // MARK: - Medium Widget

    private var mediumWidget: some View {
        HStack(spacing: 16) {
            // Left side - Word
            VStack(alignment: .leading, spacing: 4) {
                Text(entry.wordData.word)
                    .font(.system(size: 48, weight: .bold, design: .rounded))
                    .foregroundColor(primaryTextColor)
                    .minimumScaleFactor(0.5)
                    .lineLimit(1)

                Text(entry.wordData.reading)
                    .font(.system(size: 18, weight: .medium))
                    .foregroundColor(accentColor)
            }
            .frame(minWidth: 80)

            Divider()
                .background(secondaryTextColor.opacity(0.3))

            // Right side - Meaning
            VStack(alignment: .leading, spacing: 8) {
                Text(entry.wordData.meaning)
                    .font(.system(size: 14, weight: .regular))
                    .foregroundColor(primaryTextColor)
                    .lineLimit(3)
                    .multilineTextAlignment(.leading)

                Spacer(minLength: 0)

                if !entry.wordData.jlptLevel.isEmpty {
                    HStack {
                        Text(entry.wordData.jlptLevel)
                            .font(.system(size: 10, weight: .semibold))
                            .foregroundColor(.white)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 3)
                            .background(accentColor)
                            .cornerRadius(4)

                        Spacer()

                        Image(systemName: "arrow.clockwise")
                            .font(.system(size: 10))
                            .foregroundColor(secondaryTextColor)
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .containerBackground(backgroundColor, for: .widget)
    }

    // MARK: - Large Widget

    private var largeWidget: some View {
        VStack(spacing: 16) {
            // Main word section
            VStack(spacing: 8) {
                Text(entry.wordData.word)
                    .font(.system(size: 72, weight: .bold, design: .rounded))
                    .foregroundColor(primaryTextColor)
                    .minimumScaleFactor(0.5)
                    .lineLimit(1)

                Text(entry.wordData.reading)
                    .font(.system(size: 24, weight: .medium))
                    .foregroundColor(accentColor)
            }

            Divider()
                .background(secondaryTextColor.opacity(0.3))

            // Meaning section
            VStack(spacing: 8) {
                Text("Meaning")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundColor(secondaryTextColor)
                    .textCase(.uppercase)

                Text(entry.wordData.meaning)
                    .font(.system(size: 18, weight: .regular))
                    .foregroundColor(primaryTextColor)
                    .multilineTextAlignment(.center)
                    .lineLimit(4)
            }

            Spacer(minLength: 0)

            // Footer
            HStack {
                if !entry.wordData.jlptLevel.isEmpty {
                    Text(entry.wordData.jlptLevel)
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundColor(.white)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 4)
                        .background(accentColor)
                        .cornerRadius(6)
                }

                Spacer()

                HStack(spacing: 4) {
                    Image(systemName: "clock")
                    Text("Updates \(entry.configuration.refreshInterval.description)")
                }
                .font(.system(size: 10))
                .foregroundColor(secondaryTextColor)
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .containerBackground(backgroundColor, for: .widget)
    }
}

// MARK: - Widget Definition

struct KanajiWidget: Widget {
    let kind: String = "KanajiWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: ConfigurationAppIntent.self, provider: Provider()) { entry in
            KanajiWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("Japanese Word")
        .description("Learn a new Japanese word periodically")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

// Keep the old widget name for backward compatibility
typealias widget = KanajiWidget

// MARK: - Color Extension

extension Color {
    init(hex: String) {
        let hex = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var int: UInt64 = 0
        Scanner(string: hex).scanHexInt64(&int)
        let a, r, g, b: UInt64
        switch hex.count {
        case 3: // RGB (12-bit)
            (a, r, g, b) = (255, (int >> 8) * 17, (int >> 4 & 0xF) * 17, (int & 0xF) * 17)
        case 6: // RGB (24-bit)
            (a, r, g, b) = (255, int >> 16, int >> 8 & 0xFF, int & 0xFF)
        case 8: // ARGB (32-bit)
            (a, r, g, b) = (int >> 24, int >> 16 & 0xFF, int >> 8 & 0xFF, int & 0xFF)
        default:
            (a, r, g, b) = (1, 1, 1, 0)
        }
        self.init(
            .sRGB,
            red: Double(r) / 255,
            green: Double(g) / 255,
            blue: Double(b) / 255,
            opacity: Double(a) / 255
        )
    }
}

// MARK: - Previews

#Preview("Small", as: .systemSmall) {
    KanajiWidget()
} timeline: {
    WordEntry(
        date: .now,
        configuration: ConfigurationAppIntent(),
        wordData: WordData(word: "日本語", reading: "にほんご", meaning: "Japanese language", jlptLevel: "N5", deepLinkURL: nil)
    )
}

#Preview("Medium", as: .systemMedium) {
    KanajiWidget()
} timeline: {
    WordEntry(
        date: .now,
        configuration: ConfigurationAppIntent(),
        wordData: WordData(word: "勉強", reading: "べんきょう", meaning: "study, learning, diligence", jlptLevel: "N5", deepLinkURL: nil)
    )
}

#Preview("Large", as: .systemLarge) {
    KanajiWidget()
} timeline: {
    WordEntry(
        date: .now,
        configuration: ConfigurationAppIntent(),
        wordData: WordData(word: "漢字", reading: "かんじ", meaning: "Chinese characters; kanji", jlptLevel: "N5", deepLinkURL: nil)
    )
}
