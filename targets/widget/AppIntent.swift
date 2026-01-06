import WidgetKit
import AppIntents

// MARK: - Display Mode

enum DisplayMode: String, AppEnum {
    case word = "word"
    case kanji = "kanji"

    static var typeDisplayRepresentation: TypeDisplayRepresentation {
        "Display Mode"
    }

    static var caseDisplayRepresentations: [DisplayMode: DisplayRepresentation] {
        [
            .word: DisplayRepresentation(title: "Vocabulary Word", subtitle: "Show words with readings and meanings"),
            .kanji: DisplayRepresentation(title: "Single Kanji", subtitle: "Show individual kanji characters")
        ]
    }
}

// MARK: - Refresh Interval

enum RefreshInterval: String, AppEnum {
    case fifteenMinutes = "15min"
    case thirtyMinutes = "30min"
    case oneHour = "1h"
    case twoHours = "2h"
    case fourHours = "4h"

    static var typeDisplayRepresentation: TypeDisplayRepresentation {
        "Refresh Interval"
    }

    static var caseDisplayRepresentations: [RefreshInterval: DisplayRepresentation] {
        [
            .fifteenMinutes: DisplayRepresentation(title: "Every 15 minutes"),
            .thirtyMinutes: DisplayRepresentation(title: "Every 30 minutes"),
            .oneHour: DisplayRepresentation(title: "Every hour"),
            .twoHours: DisplayRepresentation(title: "Every 2 hours"),
            .fourHours: DisplayRepresentation(title: "Every 4 hours")
        ]
    }

    var minutes: Int {
        switch self {
        case .fifteenMinutes: return 15
        case .thirtyMinutes: return 30
        case .oneHour: return 60
        case .twoHours: return 120
        case .fourHours: return 240
        }
    }

    var description: String {
        switch self {
        case .fifteenMinutes: return "15m"
        case .thirtyMinutes: return "30m"
        case .oneHour: return "1h"
        case .twoHours: return "2h"
        case .fourHours: return "4h"
        }
    }
}

// MARK: - Configuration Intent

struct ConfigurationAppIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource { "Kanaji Widget" }
    static var description: IntentDescription { "Shows a random Japanese word to help you learn" }

    @Parameter(title: "Display Mode", default: .word)
    var displayMode: DisplayMode

    @Parameter(title: "Refresh Interval", default: .oneHour)
    var refreshInterval: RefreshInterval
}
