import Foundation
import SQLite3

/// Helper class to access the Kanaji database from the widget
final class DatabaseHelper {
    static let shared = DatabaseHelper()

    private let appGroupId = "group.kanaji.db99.dev.kanajiIOS"
    private let dbName = "kanaji_data.db"

    private var db: OpaquePointer?

    private init() {}

    /// Get the shared container URL for the app group
    private var sharedContainerURL: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId)
    }

    /// Get the database path in the shared container
    private var databasePath: String? {
        guard let containerURL = sharedContainerURL else { return nil }
        return containerURL.appendingPathComponent(dbName).path
    }

    /// Check if the database exists in the shared container
    var isDatabaseAvailable: Bool {
        guard let path = databasePath else { return false }
        return FileManager.default.fileExists(atPath: path)
    }

    /// Open the database connection
    private func openDatabase() -> Bool {
        guard db == nil else { return true }
        guard let path = databasePath else { return false }

        if sqlite3_open_v2(path, &db, SQLITE_OPEN_READONLY, nil) == SQLITE_OK {
            return true
        } else {
            db = nil
            return false
        }
    }

    /// Close the database connection
    func closeDatabase() {
        if db != nil {
            sqlite3_close(db)
            db = nil
        }
    }

    /// Get a random vocabulary word with its reading and meaning
    func getRandomWord() -> VocabItem? {
        guard openDatabase(), let db = db else { return nil }

        // Query for a random word from vocab_deck_card (JLPT vocabulary)
        let query = """
            SELECT jmdict_seq, kanji, kana, definition, deck
            FROM vocab_deck_card
            WHERE kanji IS NOT NULL AND kanji != ''
            ORDER BY RANDOM()
            LIMIT 1
        """

        var statement: OpaquePointer?
        defer { sqlite3_finalize(statement) }

        guard sqlite3_prepare_v2(db, query, -1, &statement, nil) == SQLITE_OK else {
            return nil
        }

        if sqlite3_step(statement) == SQLITE_ROW {
            let id = Int(sqlite3_column_int64(statement, 0))
            let kanji = sqlite3_column_text(statement, 1).map { String(cString: $0) } ?? ""
            let kana = sqlite3_column_text(statement, 2).map { String(cString: $0) } ?? ""
            let definition = sqlite3_column_text(statement, 3).map { String(cString: $0) } ?? ""
            let deck = sqlite3_column_text(statement, 4).map { String(cString: $0) } ?? ""

            return VocabItem(
                id: id,
                kanji: kanji,
                reading: kana,
                meaning: definition,
                jlptLevel: deck.uppercased()
            )
        }

        return nil
    }

    /// Get a random kanji with its readings and meanings
    func getRandomKanji() -> KanjiEntry? {
        guard openDatabase(), let db = db else { return nil }

        // Get a random kanji
        let kanjiQuery = """
            SELECT kd.kanji
            FROM kanji_data kd
            INNER JOIN kanji_classification kc ON kd.kanji = kc.kanji
            WHERE kc.class LIKE 'n%'
            ORDER BY RANDOM()
            LIMIT 1
        """

        var statement: OpaquePointer?
        defer { sqlite3_finalize(statement) }

        guard sqlite3_prepare_v2(db, kanjiQuery, -1, &statement, nil) == SQLITE_OK else {
            return nil
        }

        guard sqlite3_step(statement) == SQLITE_ROW,
              let kanjiPtr = sqlite3_column_text(statement, 0) else {
            return nil
        }

        let kanji = String(cString: kanjiPtr)
        sqlite3_finalize(statement)
        statement = nil

        // Get readings
        var onReadings: [String] = []
        var kunReadings: [String] = []

        let readingQuery = "SELECT reading_type, reading FROM kanji_reading WHERE kanji = ?"
        guard sqlite3_prepare_v2(db, readingQuery, -1, &statement, nil) == SQLITE_OK else {
            return nil
        }

        sqlite3_bind_text(statement, 1, kanji, -1, nil)

        while sqlite3_step(statement) == SQLITE_ROW {
            let type = sqlite3_column_text(statement, 0).map { String(cString: $0) } ?? ""
            let reading = sqlite3_column_text(statement, 1).map { String(cString: $0) } ?? ""

            if type == "on" {
                onReadings.append(reading)
            } else if type == "kun" {
                kunReadings.append(reading)
            }
        }

        sqlite3_finalize(statement)
        statement = nil

        // Get meanings
        var meanings: [String] = []

        let meaningQuery = "SELECT meaning FROM kanji_meaning WHERE kanji = ? ORDER BY priority LIMIT 3"
        guard sqlite3_prepare_v2(db, meaningQuery, -1, &statement, nil) == SQLITE_OK else {
            return nil
        }

        sqlite3_bind_text(statement, 1, kanji, -1, nil)

        while sqlite3_step(statement) == SQLITE_ROW {
            if let meaningPtr = sqlite3_column_text(statement, 0) {
                meanings.append(String(cString: meaningPtr))
            }
        }

        sqlite3_finalize(statement)
        statement = nil

        // Get JLPT level
        var jlptLevel: String? = nil

        let classQuery = "SELECT class FROM kanji_classification WHERE kanji = ? AND class LIKE 'n%' LIMIT 1"
        guard sqlite3_prepare_v2(db, classQuery, -1, &statement, nil) == SQLITE_OK else {
            return KanjiEntry(
                character: kanji,
                onReadings: onReadings,
                kunReadings: kunReadings,
                meanings: meanings,
                jlptLevel: nil,
                vocabId: nil
            )
        }

        sqlite3_bind_text(statement, 1, kanji, -1, nil)

        if sqlite3_step(statement) == SQLITE_ROW {
            if let classPtr = sqlite3_column_text(statement, 0) {
                jlptLevel = String(cString: classPtr).uppercased()
            }
        }

        sqlite3_finalize(statement)
        statement = nil

        // Find a vocab entry containing this kanji
        var vocabId: Int? = nil

        let vocabQuery = "SELECT jmdict_seq FROM vocab_deck_card WHERE kanji LIKE ? LIMIT 1"
        guard sqlite3_prepare_v2(db, vocabQuery, -1, &statement, nil) == SQLITE_OK else {
            return KanjiEntry(
                character: kanji,
                onReadings: onReadings,
                kunReadings: kunReadings,
                meanings: meanings,
                jlptLevel: jlptLevel,
                vocabId: nil
            )
        }

        let likePattern = "%\(kanji)%"
        sqlite3_bind_text(statement, 1, likePattern, -1, nil)

        if sqlite3_step(statement) == SQLITE_ROW {
            vocabId = Int(sqlite3_column_int64(statement, 0))
        }

        return KanjiEntry(
            character: kanji,
            onReadings: onReadings,
            kunReadings: kunReadings,
            meanings: meanings,
            jlptLevel: jlptLevel,
            vocabId: vocabId
        )
    }
}

/// A vocabulary word item from the database
struct VocabItem {
    let id: Int
    let kanji: String
    let reading: String
    let meaning: String
    let jlptLevel: String
}

/// A kanji entry
struct KanjiEntry {
    let character: String
    let onReadings: [String]
    let kunReadings: [String]
    let meanings: [String]
    let jlptLevel: String?
    let vocabId: Int? // ID of a vocab entry containing this kanji
}
