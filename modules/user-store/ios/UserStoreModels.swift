import Foundation
import SwiftData

// CloudKit sync rules: every property needs a default, relationships must be
// optional, and unique constraints aren't allowed. Duplicates that sync can
// create are merged by UserStoreActor.dedupe().

@Model
final class StoredDeck {
  // Same on every device once synced; breaks ties when merging duplicates
  var uid: String = UUID().uuidString
  // Numeric id the JS side uses (routes, review history); `id` is taken by PersistentModel
  var deckId: Int = 0
  var kind: String = ""  // "letter" | "vocab"
  var name: String = ""
  var position: Int = 0
  @Relationship(deleteRule: .cascade, inverse: \StoredDeckEntry.deck)
  var entries: [StoredDeckEntry]? = []

  init(deckId: Int, kind: String, name: String, position: Int) {
    self.deckId = deckId
    self.kind = kind
    self.name = name
    self.position = position
  }
}

@Model
final class StoredDeckEntry {
  // Same on every device once synced; breaks ties when merging duplicates
  var uid: String = UUID().uuidString
  var item: String = ""  // character, or expression id for vocab decks
  var position: Int = 0
  var deck: StoredDeck?

  init(item: String, position: Int) {
    self.item = item
    self.position = position
  }
}

@Model
final class StoredCard {
  // Same on every device once synced; breaks ties when merging duplicates
  var uid: String = UUID().uuidString
  var key: String = ""
  var practiceType: Int = 0
  var status: Int = 0
  var stability: Double = 0
  var difficulty: Double = 0
  var lapses: Int = 0
  var repeats: Int = 0
  var lastReview: Int?
  var interval: Double = 0

  init(key: String, practiceType: Int) {
    self.key = key
    self.practiceType = practiceType
  }
}

@Model
final class StoredReview {
  // Same on every device once synced; breaks ties when merging duplicates
  var uid: String = UUID().uuidString
  var key: String = ""
  var practiceType: Int = 0
  var timestamp: Int = 0
  var duration: Int = 0
  var grade: Int = 0
  var mistakes: Int = 0
  var deckId: Int?

  init(key: String, practiceType: Int, timestamp: Int) {
    self.key = key
    self.practiceType = practiceType
    self.timestamp = timestamp
  }
}

// The user's note on a kanji/kana (key = character) or word (key = "vocab_<id>")
@Model
final class StoredNote {
  // Same on every device once synced; breaks ties when merging duplicates
  var uid: String = UUID().uuidString
  var key: String = ""
  var text: String = ""
  var updatedAt: Int = 0

  init(key: String, text: String, updatedAt: Int) {
    self.key = key
    self.text = text
    self.updatedAt = updatedAt
  }
}

let userStoreSchema = Schema([
  StoredDeck.self, StoredDeckEntry.self, StoredCard.self, StoredReview.self, StoredNote.self,
])
