import WidgetKit
import SwiftUI

// "Today" widget: reviews due now, reviews done today and the day streak.
// The app writes a snapshot to the App Group on launch and whenever it goes to
// the background (lib/widget-snapshot.ts); the widget never opens the user
// store itself. Due times of upcoming reviews are in the snapshot, so the count
// grows through the day without the app running.
// ponytail: only reviews falling due within 48h of the last snapshot are known;
// anything later appears once the app is opened again.

// MARK: - Snapshot

struct TodaySnapshot: Decodable {
    struct Labels: Decodable {
        var title = "Today"
        var due = "Due"
        var reviewedToday = "Reviewed today"
        var dayStreak = "Day streak"
        var dueCount = "{due} due"
        var streakCount = "{streak}-day streak"
    }

    var updatedAt: Double = 0
    var dueNow = 0
    var upcoming: [Double] = []
    var todayReviews = 0
    var streak = 0
    var lastReviewDay: String?
    var labels = Labels()

    static let appGroupId = "group.kanaji.db99.dev.kanajiIOS"

    static func load() -> TodaySnapshot? {
        guard let json = UserDefaults(suiteName: appGroupId)?.string(forKey: "todaySnapshot"),
              let data = json.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(TodaySnapshot.self, from: data)
    }

    private static let dayFormatter: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    /// Counts as they stand at `date`.
    func stats(at date: Date) -> TodayStats {
        let ms = date.timeIntervalSince1970 * 1000
        let due = dueNow + upcoming.filter { $0 <= ms }.count

        let calendar = Calendar.current
        let updated = Date(timeIntervalSince1970: updatedAt / 1000)
        let reviewed = calendar.isDate(updated, inSameDayAs: date) ? todayReviews : 0

        // The streak holds while the last review was today or yesterday
        var activeStreak = 0
        if let day = lastReviewDay, let last = Self.dayFormatter.date(from: day) {
            let gap = calendar.dateComponents(
                [.day], from: calendar.startOfDay(for: last), to: calendar.startOfDay(for: date)
            ).day ?? Int.max
            if gap <= 1 { activeStreak = streak }
        }
        return TodayStats(due: due, reviewedToday: reviewed, streak: activeStreak)
    }
}

struct TodayStats {
    let due: Int
    let reviewedToday: Int
    let streak: Int
}

struct TodayEntry: TimelineEntry {
    let date: Date
    let stats: TodayStats
    let labels: TodaySnapshot.Labels
}

// MARK: - Timeline Provider

struct TodayProvider: TimelineProvider {
    func placeholder(in context: Context) -> TodayEntry {
        TodayEntry(date: Date(), stats: TodayStats(due: 12, reviewedToday: 8, streak: 5), labels: .init())
    }

    func getSnapshot(in context: Context, completion: @escaping (TodayEntry) -> Void) {
        guard let snapshot = TodaySnapshot.load() else {
            completion(placeholder(in: context))
            return
        }
        completion(TodayEntry(date: Date(), stats: snapshot.stats(at: Date()), labels: snapshot.labels))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<TodayEntry>) -> Void) {
        let snapshot = TodaySnapshot.load() ?? TodaySnapshot()
        let now = Date()
        let calendar = Calendar.current
        let tomorrow = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now))!
        let dayAfter = calendar.date(byAdding: .day, value: 1, to: tomorrow)!

        // An entry whenever a review falls due (to the minute, capped), plus the
        // next two midnights so "today" and the streak roll over.
        var dates: Set<Date> = [now, tomorrow, dayAfter]
        for ms in snapshot.upcoming {
            let date = Date(timeIntervalSince1970: (ms / 60000).rounded(.up) * 60)
            guard date > now, date < dayAfter else { continue }
            dates.insert(date)
            if dates.count >= 60 { break }
        }
        let entries = dates.sorted().map {
            TodayEntry(date: $0, stats: snapshot.stats(at: $0), labels: snapshot.labels)
        }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

// MARK: - Views

struct TodayWidgetEntryView: View {
    var entry: TodayEntry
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
    private let streakColor = Color(hex: "FF9500")
    private let doneColor = Color(hex: "34C759")

    private var stats: TodayStats { entry.stats }

    private var dueText: String {
        entry.labels.dueCount.replacingOccurrences(of: "{due}", with: "\(stats.due)")
    }

    private var streakText: String {
        entry.labels.streakCount.replacingOccurrences(of: "{streak}", with: "\(stats.streak)")
    }

    var body: some View {
        content
            .widgetURL(URL(string: "kanaji://practice"))
    }

    @ViewBuilder
    private var content: some View {
        switch family {
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: 0) {
                    Text("\(stats.due)")
                        .font(.system(size: 22, weight: .bold, design: .rounded))
                        .minimumScaleFactor(0.5)
                    Text(entry.labels.due)
                        .font(.system(size: 9, weight: .medium))
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                }
                .padding(4)
            }
            .widgetAccentable()
            .containerBackground(for: .widget) { Color.clear }
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 2) {
                Text("Kanaji")
                    .font(.headline)
                    .widgetAccentable()
                Label(dueText, systemImage: "rectangle.stack")
                Label(streakText, systemImage: "flame.fill")
                    .opacity(stats.streak > 0 ? 1 : 0.6)
            }
            .font(.caption)
            .lineLimit(1)
            .frame(maxWidth: .infinity, alignment: .leading)
            .containerBackground(for: .widget) { Color.clear }
        case .accessoryInline:
            Text(stats.streak > 0 ? "\(dueText) · \(streakText)" : dueText)
                .containerBackground(for: .widget) { Color.clear }
        case .systemMedium:
            mediumWidget
        default:
            smallWidget
        }
    }

    private var smallWidget: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(entry.labels.title)
                .font(.system(size: 13, weight: .semibold))
                .foregroundColor(secondaryTextColor)
            Spacer(minLength: 0)
            Text("\(stats.due)")
                .font(.system(size: 44, weight: .bold, design: .rounded))
                .foregroundColor(stats.due > 0 ? accentColor : primaryTextColor)
                .minimumScaleFactor(0.5)
                .lineLimit(1)
            Text(entry.labels.due)
                .font(.system(size: 12, weight: .medium))
                .foregroundColor(secondaryTextColor)
                .lineLimit(1)
            Spacer(minLength: 0)
            HStack(spacing: 10) {
                Label("\(stats.reviewedToday)", systemImage: "checkmark.circle.fill")
                    .foregroundColor(doneColor)
                Label("\(stats.streak)", systemImage: "flame.fill")
                    .foregroundColor(streakColor)
            }
            .font(.system(size: 13, weight: .semibold, design: .rounded))
            .lineLimit(1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .containerBackground(backgroundColor, for: .widget)
    }

    private var mediumWidget: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(entry.labels.title)
                .font(.system(size: 13, weight: .semibold))
                .foregroundColor(secondaryTextColor)
            HStack(alignment: .top, spacing: 8) {
                statColumn(value: stats.due, label: entry.labels.due, icon: "rectangle.stack.fill",
                           color: stats.due > 0 ? accentColor : primaryTextColor)
                statColumn(value: stats.reviewedToday, label: entry.labels.reviewedToday,
                           icon: "checkmark.circle.fill", color: doneColor)
                statColumn(value: stats.streak, label: entry.labels.dayStreak, icon: "flame.fill",
                           color: streakColor)
            }
            .frame(maxHeight: .infinity)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .containerBackground(backgroundColor, for: .widget)
    }

    private func statColumn(value: Int, label: String, icon: String, color: Color) -> some View {
        VStack(spacing: 4) {
            Image(systemName: icon)
                .font(.system(size: 16))
                .foregroundColor(color)
            Text("\(value)")
                .font(.system(size: 32, weight: .bold, design: .rounded))
                .foregroundColor(color)
                .minimumScaleFactor(0.5)
                .lineLimit(1)
            Text(label)
                .font(.system(size: 11, weight: .medium))
                .foregroundColor(secondaryTextColor)
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity)
    }
}

// MARK: - Widget Definition

struct KanajiTodayWidget: Widget {
    let kind: String = "KanajiTodayWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: TodayProvider()) { entry in
            TodayWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("Today")
        .description("Reviews due, today's reviews and your streak")
        .supportedFamilies([
            .systemSmall, .systemMedium,
            .accessoryCircular, .accessoryRectangular, .accessoryInline,
        ])
    }
}

// MARK: - Previews

#Preview("Small", as: .systemSmall) {
    KanajiTodayWidget()
} timeline: {
    TodayEntry(date: .now, stats: TodayStats(due: 12, reviewedToday: 8, streak: 5), labels: .init())
}

#Preview("Medium", as: .systemMedium) {
    KanajiTodayWidget()
} timeline: {
    TodayEntry(date: .now, stats: TodayStats(due: 12, reviewedToday: 8, streak: 5), labels: .init())
}

#Preview("Rectangular", as: .accessoryRectangular) {
    KanajiTodayWidget()
} timeline: {
    TodayEntry(date: .now, stats: TodayStats(due: 12, reviewedToday: 8, streak: 5), labels: .init())
}
