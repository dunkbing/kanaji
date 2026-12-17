import Foundation
import SwiftData

// Rows cross the JS bridge as dictionaries with the same snake_case keys as
// the SQLite tables, so both backends share one shape on the JS side.
typealias Row = [String: Any]

private func int(_ value: Any?) -> Int? { (value as? NSNumber)?.intValue }
private func double(_ value: Any?) -> Double? { (value as? NSNumber)?.doubleValue }
private func nullable(_ value: Int?) -> Any { value.map { $0 as Any } ?? NSNull() }

@ModelActor
actor UserStoreActor {
  // MARK: - Decks

  private func decks(_ kind: String) throws -> [StoredDeck] {
    try modelContext.fetch(
      FetchDescriptor<StoredDeck>(
        predicate: #Predicate { $0.kind == kind },
        sortBy: [SortDescriptor(\.position), SortDescriptor(\.deckId)]))
  }

  private func deck(_ kind: String, _ deckId: Int) throws -> StoredDeck? {
    var descriptor = FetchDescriptor<StoredDeck>(
      predicate: #Predicate { $0.kind == kind && $0.deckId == deckId })
    descriptor.fetchLimit = 1
    return try modelContext.fetch(descriptor).first
  }

  private func deckRow(_ deck: StoredDeck) -> Row {
    ["id": deck.deckId, "name": deck.name, "position": deck.position]
  }

  // Time-based so decks created on different devices never share an id.
  // ponytail: stays below JS's 2^53 safe-integer limit until about the year 2255
  private func newDeckId() -> Int {
    Int(Date().timeIntervalSince1970 * 1000) * 1000 + Int.random(in: 0..<1000)
  }

  func listDecks(_ kind: String) throws -> [Row] {
    try decks(kind).map(deckRow)
  }

  func getDeck(_ kind: String, _ deckId: Int) throws -> Row? {
    try deck(kind, deckId).map(deckRow)
  }

  func createDeck(_ kind: String, _ name: String) throws -> Int {
    let position = (try decks(kind).map(\.position).max() ?? -1) + 1
    let deck = StoredDeck(deckId: newDeckId(), kind: kind, name: name, position: position)
    modelContext.insert(deck)
    try modelContext.save()
    return deck.deckId
  }

  func renameDeck(_ kind: String, _ deckId: Int, _ name: String) throws {
    try deck(kind, deckId)?.name = name
    try modelContext.save()
  }

  func deleteDeck(_ kind: String, _ deckId: Int) throws {
    if let deck = try deck(kind, deckId) { modelContext.delete(deck) }
    try modelContext.save()
  }

  // MARK: - Deck entries

  func listEntries(_ kind: String, _ deckId: Int) throws -> [Row] {
    guard let deck = try deck(kind, deckId) else { return [] }
    return (deck.entries ?? [])
      .sorted { $0.position < $1.position }
      .map { ["item": $0.item, "position": $0.position] }
  }

  // Appends items not already in the deck
  func addEntries(_ kind: String, _ deckId: Int, _ items: [String]) throws {
    guard let deck = try deck(kind, deckId) else { return }
    let entries = deck.entries ?? []
    var existing = Set(entries.map(\.item))
    var position = (entries.map(\.position).max() ?? -1) + 1
    for item in items where !existing.contains(item) {
      let entry = StoredDeckEntry(item: item, position: position)
      modelContext.insert(entry)
      entry.deck = deck
      existing.insert(item)
      position += 1
    }
    try modelContext.save()
  }

  func removeEntry(_ kind: String, _ deckId: Int, _ item: String) throws {
    guard let deck = try deck(kind, deckId) else { return }
    for entry in deck.entries ?? [] where entry.item == item {
      modelContext.delete(entry)
    }
    try modelContext.save()
  }

  // MARK: - FSRS cards

  private func cardRow(_ card: StoredCard) -> Row {
    [
      "key": card.key, "practice_type": card.practiceType, "status": card.status,
      "stability": card.stability, "difficulty": card.difficulty, "lapses": card.lapses,
      "repeats": card.repeats, "last_review": nullable(card.lastReview),
      "interval": card.interval,
    ]
  }

  // Of duplicate cards (same key and practice type), the most recently reviewed wins
  private static func isBetter(_ a: StoredCard, than b: StoredCard) -> Bool {
    let (ra, rb) = (a.lastReview ?? -1, b.lastReview ?? -1)
    if ra != rb { return ra > rb }
    if a.repeats != b.repeats { return a.repeats > b.repeats }
    return a.uid < b.uid
  }

  private func bestCards(_ cards: [StoredCard]) -> [StoredCard] {
    var best: [String: StoredCard] = [:]
    for card in cards {
      let id = "\(card.key)|\(card.practiceType)"
      if let current = best[id], !Self.isBetter(card, than: current) { continue }
      best[id] = card
    }
    return Array(best.values)
  }

  // keys == nil returns every card of that practice type
  func getCards(_ practiceType: Int, _ keys: [String]?) throws -> [Row] {
    let cards: [StoredCard]
    if let keys {
      cards = try modelContext.fetch(
        FetchDescriptor<StoredCard>(
          predicate: #Predicate { $0.practiceType == practiceType && keys.contains($0.key) }))
    } else {
      cards = try modelContext.fetch(
        FetchDescriptor<StoredCard>(predicate: #Predicate { $0.practiceType == practiceType }))
    }
    return bestCards(cards).map(cardRow)
  }

  private func apply(_ row: Row, to card: StoredCard) {
    card.status = int(row["status"]) ?? 0
    card.stability = double(row["stability"]) ?? 0
    card.difficulty = double(row["difficulty"]) ?? 0
    card.lapses = int(row["lapses"]) ?? 0
    card.repeats = int(row["repeats"]) ?? 0
    card.lastReview = int(row["last_review"])
    card.interval = double(row["interval"]) ?? 0
  }

  func upsertCard(_ row: Row) throws {
    let key = row["key"] as? String ?? ""
    let practiceType = int(row["practice_type"]) ?? 0
    let matches = try modelContext.fetch(
      FetchDescriptor<StoredCard>(
        predicate: #Predicate { $0.key == key && $0.practiceType == practiceType })
    ).sorted(by: Self.isBetter)
    let card = matches.first ?? StoredCard(key: key, practiceType: practiceType)
    if matches.isEmpty { modelContext.insert(card) }
    for duplicate in matches.dropFirst() { modelContext.delete(duplicate) }
    apply(row, to: card)
    try modelContext.save()
  }

  // Status (as a string key) -> number of cards, across all practice types
  func countCardsByStatus() throws -> [String: Int] {
    let cards = bestCards(try modelContext.fetch(FetchDescriptor<StoredCard>()))
    return cards.reduce(into: [:]) { counts, card in counts[String(card.status), default: 0] += 1 }
  }

  // MARK: - Review history

  private func reviewRow(_ review: StoredReview) -> Row {
    [
      "key": review.key, "practice_type": review.practiceType, "timestamp": review.timestamp,
      "duration": review.duration, "grade": review.grade, "mistakes": review.mistakes,
      "deck_id": nullable(review.deckId),
    ]
  }

  private func insertReview(_ row: Row) {
    let review = StoredReview(
      key: row["key"] as? String ?? "",
      practiceType: int(row["practice_type"]) ?? 0,
      timestamp: int(row["timestamp"]) ?? 0)
    review.duration = int(row["duration"]) ?? 0
    review.grade = int(row["grade"]) ?? 0
    review.mistakes = int(row["mistakes"]) ?? 0
    review.deckId = int(row["deck_id"])
    modelContext.insert(review)
  }

  func addReview(_ row: Row) throws {
    insertReview(row)
    try modelContext.save()
  }

  func getReviews(_ key: String, _ practiceType: Int, _ limit: Int) throws -> [Row] {
    var descriptor = FetchDescriptor<StoredReview>(
      predicate: #Predicate { $0.key == key && $0.practiceType == practiceType },
      sortBy: [SortDescriptor(\.timestamp, order: .reverse)])
    descriptor.fetchLimit = limit
    return try modelContext.fetch(descriptor).map(reviewRow)
  }

  func countReviews(_ since: Int, _ minGrade: Int) throws -> Int {
    try modelContext.fetchCount(
      FetchDescriptor<StoredReview>(
        predicate: #Predicate { $0.timestamp >= since && $0.grade >= minGrade }))
  }

  // Local "yyyy-MM-dd" -> review count, matching SQLite's date(..., 'localtime')
  func reviewDayCounts(_ since: Int, _ until: Int) throws -> [String: Int] {
    var descriptor = FetchDescriptor<StoredReview>(
      predicate: #Predicate { $0.timestamp >= since && $0.timestamp <= until })
    descriptor.propertiesToFetch = [\.timestamp]
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.calendar = Calendar(identifier: .gregorian)
    formatter.timeZone = .current
    formatter.dateFormat = "yyyy-MM-dd"
    return try modelContext.fetch(descriptor).reduce(into: [:]) { counts, review in
      let day = formatter.string(
        from: Date(timeIntervalSince1970: Double(review.timestamp) / 1000))
      counts[day, default: 0] += 1
    }
  }

  // Cards reviewed since `since`, split by whether they had any review before it
  func todayProgress(_ since: Int, _ practiceType: Int?) throws -> Row {
    let reviews = try modelContext.fetch(
      FetchDescriptor<StoredReview>(predicate: #Predicate { $0.timestamp >= since }))
    var pairs = Set<String>()
    var newCards = 0
    var repeated = 0
    for review in reviews where practiceType == nil || review.practiceType == practiceType {
      guard pairs.insert("\(review.key)|\(review.practiceType)").inserted else { continue }
      let (key, type) = (review.key, review.practiceType)
      var earlier = FetchDescriptor<StoredReview>(
        predicate: #Predicate { $0.key == key && $0.practiceType == type && $0.timestamp < since })
      earlier.fetchLimit = 1
      if try modelContext.fetchCount(earlier) > 0 { repeated += 1 } else { newCards += 1 }
    }
    return ["newCardsToday": newCards, "reviewsToday": repeated]
  }

  // MARK: - Notes

  // Sync can leave two notes for one key until dedupe runs; the newest edit wins
  private static func isNewer(_ a: StoredNote, than b: StoredNote) -> Bool {
    (a.updatedAt, a.uid) > (b.updatedAt, b.uid)
  }

  private func notes(_ key: String) throws -> [StoredNote] {
    try modelContext.fetch(FetchDescriptor<StoredNote>(predicate: #Predicate { $0.key == key }))
  }

  private func noteRow(_ note: StoredNote) -> Row {
    ["key": note.key, "text": note.text, "updated_at": note.updatedAt]
  }

  // One note per key, the newest
  private func latestNotes(_ notes: [StoredNote]) -> [StoredNote] {
    var latest: [String: StoredNote] = [:]
    for note in notes where latest[note.key].map({ Self.isNewer(note, than: $0) }) ?? true {
      latest[note.key] = note
    }
    return Array(latest.values)
  }

  func getNote(_ key: String) throws -> String? {
    try notes(key).max(by: { Self.isNewer($1, than: $0) })?.text
  }

  // Empty text deletes the note
  func setNote(_ key: String, _ text: String) throws {
    let existing = try notes(key)
    let now = Int(Date().timeIntervalSince1970 * 1000)
    if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      for note in existing { modelContext.delete(note) }
    } else if let note = existing.max(by: { Self.isNewer($1, than: $0) }) {
      note.text = text
      note.updatedAt = now
      for other in existing where other !== note { modelContext.delete(other) }
    } else {
      modelContext.insert(StoredNote(key: key, text: text, updatedAt: now))
    }
    try modelContext.save()
  }

  func searchNotes(_ query: String, _ limit: Int) throws -> [Row] {
    // shortcut: filters in memory (a #Predicate can't do case-insensitive contains); fine for hundreds of notes
    let all = latestNotes(try modelContext.fetch(FetchDescriptor<StoredNote>()))
    return all
      .filter { $0.text.localizedCaseInsensitiveContains(query) }
      .sorted { $0.updatedAt > $1.updatedAt }
      .prefix(limit)
      .map(noteRow)
  }

  // MARK: - Bulk export / import

  func exportAll() throws -> Row {
    let decks = try modelContext.fetch(FetchDescriptor<StoredDeck>())
    return [
      "decks": decks.map { ["id": $0.deckId, "kind": $0.kind, "name": $0.name, "position": $0.position] },
      "entries": decks.flatMap { deck in
        (deck.entries ?? []).map {
          ["deck_id": deck.deckId, "kind": deck.kind, "item": $0.item, "position": $0.position] as Row
        }
      },
      "cards": bestCards(try modelContext.fetch(FetchDescriptor<StoredCard>())).map(cardRow),
      "reviews": try modelContext.fetch(FetchDescriptor<StoredReview>()).map(reviewRow),
      "notes": latestNotes(try modelContext.fetch(FetchDescriptor<StoredNote>())).map(noteRow),
    ]
  }

  // Merges `data` into the store: decks match by name, cards keep the most
  // recent review, review history is added if missing, notes keep the newest
  // edit. Used for the SQLite
  // migration and backup file imports.
  func importAll(_ data: Row) throws {
    var deckByName: [String: StoredDeck] = [:]
    for deck in try modelContext.fetch(FetchDescriptor<StoredDeck>()) {
      deckByName["\(deck.kind)|\(deck.name)"] = deckByName["\(deck.kind)|\(deck.name)"] ?? deck
    }
    var localDeck: [String: StoredDeck] = [:]  // "kind|incoming id" -> local deck
    for row in data["decks"] as? [Row] ?? [] {
      let kind = row["kind"] as? String ?? ""
      let name = row["name"] as? String ?? ""
      let position = int(row["position"]) ?? 0
      let deck: StoredDeck
      if let existing = deckByName["\(kind)|\(name)"] {
        existing.position = position
        deck = existing
      } else {
        deck = StoredDeck(deckId: newDeckId(), kind: kind, name: name, position: position)
        modelContext.insert(deck)
        deckByName["\(kind)|\(name)"] = deck
      }
      localDeck["\(kind)|\(int(row["id"]) ?? 0)"] = deck
    }

    var deckItems: [PersistentIdentifier: Set<String>] = [:]
    for row in data["entries"] as? [Row] ?? [] {
      guard let deck = localDeck["\(row["kind"] as? String ?? "")|\(int(row["deck_id"]) ?? 0)"]
      else { continue }
      let item = row["item"] as? String ?? ""
      var items = deckItems[deck.persistentModelID] ?? Set((deck.entries ?? []).map(\.item))
      guard items.insert(item).inserted else { continue }
      deckItems[deck.persistentModelID] = items
      let entry = StoredDeckEntry(item: item, position: int(row["position"]) ?? 0)
      modelContext.insert(entry)
      entry.deck = deck
    }

    var cards: [String: StoredCard] = [:]
    for card in bestCards(try modelContext.fetch(FetchDescriptor<StoredCard>())) {
      cards["\(card.key)|\(card.practiceType)"] = card
    }
    for row in data["cards"] as? [Row] ?? [] {
      let key = row["key"] as? String ?? ""
      let practiceType = int(row["practice_type"]) ?? 0
      if let existing = cards["\(key)|\(practiceType)"] {
        if (int(row["last_review"]) ?? 0) > (existing.lastReview ?? 0) { apply(row, to: existing) }
      } else {
        let card = StoredCard(key: key, practiceType: practiceType)
        apply(row, to: card)
        modelContext.insert(card)
        cards["\(key)|\(practiceType)"] = card
      }
    }

    var reviewIds = Set(
      try modelContext.fetch(FetchDescriptor<StoredReview>()).map {
        "\($0.key)|\($0.practiceType)|\($0.timestamp)"
      })
    for row in data["reviews"] as? [Row] ?? [] {
      let id = "\(row["key"] as? String ?? "")|\(int(row["practice_type"]) ?? 0)|\(int(row["timestamp"]) ?? 0)"
      guard reviewIds.insert(id).inserted else { continue }
      insertReview(row)
    }

    var notes: [String: StoredNote] = [:]
    for note in latestNotes(try modelContext.fetch(FetchDescriptor<StoredNote>())) {
      notes[note.key] = note
    }
    for row in data["notes"] as? [Row] ?? [] {
      let key = row["key"] as? String ?? ""
      let text = row["text"] as? String ?? ""
      let updatedAt = int(row["updated_at"]) ?? 0
      guard !key.isEmpty, !text.isEmpty else { continue }
      if let existing = notes[key] {
        if updatedAt > existing.updatedAt {
          existing.text = text
          existing.updatedAt = updatedAt
        }
      } else {
        let note = StoredNote(key: key, text: text, updatedAt: updatedAt)
        modelContext.insert(note)
        notes[key] = note
      }
    }

    try modelContext.save()
  }

  // MARK: - Duplicate cleanup

  // CloudKit can't enforce uniqueness, so two devices can each create the same
  // deck, card or review. Every device picks the same survivor, so they converge.
  func dedupe() throws {
    let decks = try modelContext.fetch(
      FetchDescriptor<StoredDeck>(sortBy: [SortDescriptor(\.deckId), SortDescriptor(\.uid)]))
    var keptDecks: [String: StoredDeck] = [:]
    for deck in decks {
      let id = "\(deck.kind)|\(deck.name)"
      guard let kept = keptDecks[id] else {
        keptDecks[id] = deck
        continue
      }
      // Lowest deckId (then uid) survives; move the duplicate's entries over before deleting it
      for entry in deck.entries ?? [] { entry.deck = kept }
      modelContext.delete(deck)
    }

    for deck in keptDecks.values {
      var seen = Set<String>()
      for entry in (deck.entries ?? []).sorted(by: { ($0.position, $0.uid) < ($1.position, $1.uid) })
      where !seen.insert(entry.item).inserted {
        modelContext.delete(entry)
      }
    }

    let cards = try modelContext.fetch(FetchDescriptor<StoredCard>())
    let keptCards = Set(bestCards(cards).map(\.persistentModelID))
    for card in cards where !keptCards.contains(card.persistentModelID) {
      modelContext.delete(card)
    }

    var seenReviews = Set<String>()
    for review in try modelContext.fetch(
      FetchDescriptor<StoredReview>(sortBy: [SortDescriptor(\.uid)]))
    where !seenReviews.insert("\(review.key)|\(review.practiceType)|\(review.timestamp)").inserted {
      modelContext.delete(review)
    }

    let notes = try modelContext.fetch(FetchDescriptor<StoredNote>())
    let keptNotes = Set(latestNotes(notes).map(\.persistentModelID))
    for note in notes where !keptNotes.contains(note.persistentModelID) {
      modelContext.delete(note)
    }

    if modelContext.hasChanges { try modelContext.save() }
  }
}
