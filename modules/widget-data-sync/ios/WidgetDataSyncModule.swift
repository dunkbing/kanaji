import ExpoModulesCore
import WidgetKit

public class WidgetDataSyncModule: Module {
    private let appGroupId = "group.kanaji.db99.dev.kanajiIOS"
    private let dbName = "kanaji_data.db"

    public func definition() -> ModuleDefinition {
        Name("WidgetDataSync")

        // Sync the database to the App Group container
        AsyncFunction("syncDatabase") { () -> Bool in
            return await self.syncDatabaseToAppGroup()
        }

        // Refresh the widget timeline
        Function("refreshWidget") {
            if #available(iOS 14.0, *) {
                WidgetCenter.shared.reloadAllTimelines()
            }
        }

        // Store the "Today" widget snapshot (JSON) and reload that widget
        Function("setTodaySnapshot") { (json: String) in
            UserDefaults(suiteName: self.appGroupId)?.set(json, forKey: "todaySnapshot")
            WidgetCenter.shared.reloadTimelines(ofKind: "KanajiTodayWidget")
        }

        // Store the "Kanji of the day" days (JSON) and reload that widget
        Function("setKanjiOfTheDay") { (json: String) in
            UserDefaults(suiteName: self.appGroupId)?.set(json, forKey: "kanjiOfTheDay")
            WidgetCenter.shared.reloadTimelines(ofKind: "KanajiKanjiOfTheDayWidget")
        }

        // Check if the database exists in the App Group
        Function("isDatabaseSynced") { () -> Bool in
            return self.isDatabaseInAppGroup()
        }

        // Get the App Group container path (for debugging)
        Function("getAppGroupPath") { () -> String? in
            return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: self.appGroupId)?.path
        }
    }

    private func syncDatabaseToAppGroup() async -> Bool {
        guard let appGroupURL = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId) else {
            print("[WidgetDataSync] Failed to get App Group container URL")
            return false
        }

        // Get the source database path (expo-sqlite stores in Documents/SQLite/)
        let documentsURL = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
        guard let sourceURL = documentsURL?.appendingPathComponent("SQLite").appendingPathComponent(dbName) else {
            print("[WidgetDataSync] Failed to construct source path")
            return false
        }

        let destinationURL = appGroupURL.appendingPathComponent(dbName)

        // Check if source exists
        guard FileManager.default.fileExists(atPath: sourceURL.path) else {
            print("[WidgetDataSync] Source database does not exist at: \(sourceURL.path)")
            return false
        }

        do {
            // Remove existing file if it exists
            if FileManager.default.fileExists(atPath: destinationURL.path) {
                try FileManager.default.removeItem(at: destinationURL)
            }

            // Copy the database
            try FileManager.default.copyItem(at: sourceURL, to: destinationURL)

            print("[WidgetDataSync] Successfully synced database to App Group")

            // Refresh widget timeline after sync
            if #available(iOS 14.0, *) {
                WidgetCenter.shared.reloadAllTimelines()
            }

            return true
        } catch {
            print("[WidgetDataSync] Failed to sync database: \(error.localizedDescription)")
            return false
        }
    }

    private func isDatabaseInAppGroup() -> Bool {
        guard let appGroupURL = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId) else {
            return false
        }

        let dbURL = appGroupURL.appendingPathComponent(dbName)
        return FileManager.default.fileExists(atPath: dbURL.path)
    }
}
