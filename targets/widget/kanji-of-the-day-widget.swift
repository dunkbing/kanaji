import WidgetKit
import SwiftUI

// "Kanji of the day": the same kanji as the Android widget and the morning
// notification. The app writes the coming 14 days to the App Group on launch
// and when it goes to the background (lib/kanji-of-the-day.ts); the widget
// only picks the entry for the current day.

// MARK: - Data

struct DailyKanji: Decodable {
    var day = ""
    var kanji = ""
    var reading = ""
    var meaning = ""
    var level = ""
}

struct KanjiOfTheDayData: Decodable {
    var label = "Kanji of the day"
    var days: [DailyKanji] = []

    static func load() -> KanjiOfTheDayData? {
        guard let json = UserDefaults(suiteName: TodaySnapshot.appGroupId)?.string(forKey: "kanjiOfTheDay"),
              let data = json.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(KanjiOfTheDayData.self, from: data)
    }

    private static let dayFormatter: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    /// The kanji for `date`'s local day. Past the written days (app not opened
    /// for two weeks), keep rotating through them, as on Android.
    func kanji(on date: Date) -> DailyKanji? {
        guard !days.isEmpty else { return nil }
        let key = Self.dayFormatter.string(from: date)
        if let match = days.first(where: { $0.day == key }) { return match }
        let index = Int(date.timeIntervalSince1970 / 86_400) % days.count
        return days[index]
    }
}

struct KanjiOfTheDayEntry: TimelineEntry {
    let date: Date
    let label: String
    let kanji: DailyKanji?
}

// MARK: - Timeline Provider

struct KanjiOfTheDayProvider: TimelineProvider {
    func placeholder(in context: Context) -> KanjiOfTheDayEntry {
        KanjiOfTheDayEntry(
            date: Date(), label: "Kanji of the day",
            kanji: DailyKanji(kanji: "学", reading: "まなぶ", meaning: "study, learning", level: "N5")
        )
    }

    func getSnapshot(in context: Context, completion: @escaping (KanjiOfTheDayEntry) -> Void) {
        guard let data = KanjiOfTheDayData.load(), let kanji = data.kanji(on: Date()) else {
            completion(placeholder(in: context))
            return
        }
        completion(KanjiOfTheDayEntry(date: Date(), label: data.label, kanji: kanji))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<KanjiOfTheDayEntry>) -> Void) {
        let data = KanjiOfTheDayData.load() ?? KanjiOfTheDayData()
        let now = Date()
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: now)
        // Now, then every midnight for the written days, so it changes without the app running
        let dates = [now] + (1...max(data.days.count, 1)).compactMap {
            calendar.date(byAdding: .day, value: $0, to: today)
        }
        let entries = dates.map { KanjiOfTheDayEntry(date: $0, label: data.label, kanji: data.kanji(on: $0)) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

// MARK: - Views

struct KanjiOfTheDayEntryView: View {
    var entry: KanjiOfTheDayEntry
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var colorScheme

    private var backgroundColor: Color {
        colorScheme == .dark ? Color(hex: "1C1C1E") : Color(hex: "F2F2F7")
    }

    private var primaryTextColor: Color {
        colorScheme == .dark ? Color.white : Color.black
    }

    private var secondaryTextColor: Color {
        colorScheme == .dark ? Color(hex: "EBEBF5").opacity(0.6) : Color(hex: "3C3C43").opacity(0.6)
    }

    private let accentColor = Color(hex: "FF6B6B")

    private var kanji: DailyKanji {
        entry.kanji ?? DailyKanji(kanji: "漢", meaning: "Open Kanaji to start")
    }

    private var link: URL? {
        guard entry.kanji != nil,
              let encoded = kanji.kanji.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed)
        else { return URL(string: "kanaji://") }
        return URL(string: "kanaji://kanji/\(encoded)")
    }

    var body: some View {
        content.widgetURL(link)
    }

    @ViewBuilder
    private var content: some View {
        switch family {
        case .accessoryRectangular:
            HStack(spacing: 8) {
                Text(kanji.kanji)
                    .font(.system(size: 34, weight: .bold))
                    .widgetAccentable()
                VStack(alignment: .leading, spacing: 1) {
                    Text(kanji.reading).font(.headline)
                    Text(kanji.meaning).font(.caption)
                }
                .lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .containerBackground(for: .widget) { Color.clear }
        case .accessoryInline:
            Text("\(kanji.kanji) \(kanji.reading) · \(kanji.meaning)")
                .containerBackground(for: .widget) { Color.clear }
        default:
            smallWidget
        }
    }

    private var smallWidget: some View {
        VStack(spacing: 2) {
            Text(entry.label)
                .font(.system(size: 12, weight: .semibold))
                .foregroundColor(secondaryTextColor)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            Spacer(minLength: 0)
            Text(kanji.kanji)
                .font(.system(size: 52, weight: .bold))
                .foregroundColor(primaryTextColor)
                .minimumScaleFactor(0.5)
                .lineLimit(1)
            Text(kanji.reading)
                .font(.system(size: 14, weight: .medium))
                .foregroundColor(accentColor)
                .lineLimit(1)
            Text(kanji.meaning)
                .font(.system(size: 11))
                .foregroundColor(secondaryTextColor)
                .multilineTextAlignment(.center)
                .lineLimit(2)
            Spacer(minLength: 0)
            if !kanji.level.isEmpty {
                Text(kanji.level)
                    .font(.system(size: 9, weight: .semibold))
                    .foregroundColor(.white)
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .background(accentColor)
                    .cornerRadius(4)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .containerBackground(backgroundColor, for: .widget)
    }
}

// MARK: - Widget Definition

struct KanajiKanjiOfTheDayWidget: Widget {
    let kind: String = "KanajiKanjiOfTheDayWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: KanjiOfTheDayProvider()) { entry in
            KanjiOfTheDayEntryView(entry: entry)
        }
        .configurationDisplayName("Kanji of the day")
        .description("A new kanji every day, the same as the morning notification")
        .supportedFamilies([.systemSmall, .accessoryRectangular, .accessoryInline])
    }
}

// MARK: - Previews

#Preview("Small", as: .systemSmall) {
    KanajiKanjiOfTheDayWidget()
} timeline: {
    KanjiOfTheDayEntry(
        date: .now, label: "Kanji of the day",
        kanji: DailyKanji(kanji: "学", reading: "まなぶ", meaning: "study, learning", level: "N5")
    )
}

#Preview("Rectangular", as: .accessoryRectangular) {
    KanajiKanjiOfTheDayWidget()
} timeline: {
    KanjiOfTheDayEntry(
        date: .now, label: "Kanji of the day",
        kanji: DailyKanji(kanji: "学", reading: "まなぶ", meaning: "study, learning", level: "N5")
    )
}
