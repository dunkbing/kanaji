import CoreData
import ExpoModulesCore
import SwiftData

private let cloudKitContainer = "iCloud.kanaji.db99.dev.kanajiIOS"
private let lastSyncKey = "userStore.lastSync"

final class StoreNotConfiguredException: Exception {
  override var reason: String { "UserStore.configure() must be called before using the store" }
}

public class UserStoreModule: Module {
  private var container: ModelContainer?
  private var store: UserStoreActor?
  private var syncEnabled: Bool?
  private var remoteChangeObserver: NSObjectProtocol?
  private var cloudKitEventObserver: NSObjectProtocol?
  private var dedupeTask: Task<Void, Never>?
  private var notifyAfterDedupe = false

  private func requireStore() throws -> UserStoreActor {
    guard let store else { throw StoreNotConfiguredException() }
    return store
  }

  // Changes from other devices can bring duplicates; merge them once sync settles.
  // ponytail: dedupe scans every record, fine for tens of thousands of reviews
  // `notify`: tell JS to reload once merged (data came in from another device).
  private func scheduleDedupe(notify: Bool = false) {
    if notify { notifyAfterDedupe = true }
    dedupeTask?.cancel()
    dedupeTask = Task { @MainActor [weak self] in
      try? await Task.sleep(for: .seconds(2))
      guard !Task.isCancelled, let self, let store = self.store else { return }
      try? await store.dedupe()
      if self.notifyAfterDedupe {
        self.notifyAfterDedupe = false
        self.sendEvent("onRemoteChange")
      }
    }
  }

  // SwiftData's CloudKit mirroring posts these for every setup/import/export.
  private func handleCloudKitEvent(_ note: Notification) {
    guard
      let event = note.userInfo?[NSPersistentCloudKitContainer.eventNotificationUserInfoKey]
        as? NSPersistentCloudKitContainer.Event,
      let endDate = event.endDate, event.succeeded, event.type != .setup
    else { return }
    let ms = endDate.timeIntervalSince1970 * 1000
    UserDefaults.standard.set(ms, forKey: lastSyncKey)
    sendEvent("onSync", ["lastSync": ms])
    if event.type == .import { scheduleDedupe(notify: true) }
  }

  public func definition() -> ModuleDefinition {
    Name("UserStore")

    Events("onSync", "onRemoteChange")

    OnCreate {
      self.remoteChangeObserver = NotificationCenter.default.addObserver(
        forName: .NSPersistentStoreRemoteChange, object: nil, queue: .main
      ) { [weak self] _ in self?.scheduleDedupe() }
      self.cloudKitEventObserver = NotificationCenter.default.addObserver(
        forName: NSPersistentCloudKitContainer.eventChangedNotification, object: nil, queue: .main
      ) { [weak self] note in self?.handleCloudKitEvent(note) }
    }

    OnDestroy {
      for observer in [self.remoteChangeObserver, self.cloudKitEventObserver].compactMap({ $0 }) {
        NotificationCenter.default.removeObserver(observer)
      }
    }

    // Epoch ms of the last successful CloudKit import/export, or nil if never
    Function("lastSync") { () -> Double? in
      UserDefaults.standard.object(forKey: lastSyncKey) as? Double
    }

    // Opens the store, with or without iCloud sync. Calling it again with a
    // different setting reopens the same store file.
    AsyncFunction("configure") { (sync: Bool) async throws in
      if self.store != nil && self.syncEnabled == sync { return }
      self.store = nil
      self.container = nil

      let directory = URL.applicationSupportDirectory
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
      let configuration = ModelConfiguration(
        schema: userStoreSchema,
        url: directory.appending(path: "kanaji-user.store"),
        cloudKitDatabase: sync ? .private(cloudKitContainer) : .none)
      let container = try ModelContainer(for: userStoreSchema, configurations: configuration)
      let store = UserStoreActor(modelContainer: container)
      self.container = container
      self.store = store
      self.syncEnabled = sync
      try await store.dedupe()
    }

    AsyncFunction("listDecks") { (kind: String) async throws -> [Row] in
      try await self.requireStore().listDecks(kind)
    }
    AsyncFunction("getDeck") { (kind: String, deckId: Int) async throws -> Row? in
      try await self.requireStore().getDeck(kind, deckId)
    }
    AsyncFunction("createDeck") { (kind: String, name: String) async throws -> Int in
      try await self.requireStore().createDeck(kind, name)
    }
    AsyncFunction("renameDeck") { (kind: String, deckId: Int, name: String) async throws in
      try await self.requireStore().renameDeck(kind, deckId, name)
    }
    AsyncFunction("deleteDeck") { (kind: String, deckId: Int) async throws in
      try await self.requireStore().deleteDeck(kind, deckId)
    }

    AsyncFunction("listEntries") { (kind: String, deckId: Int) async throws -> [Row] in
      try await self.requireStore().listEntries(kind, deckId)
    }
    AsyncFunction("addEntries") { (kind: String, deckId: Int, items: [String]) async throws in
      try await self.requireStore().addEntries(kind, deckId, items)
    }
    AsyncFunction("removeEntry") { (kind: String, deckId: Int, item: String) async throws in
      try await self.requireStore().removeEntry(kind, deckId, item)
    }

    AsyncFunction("getCards") { (practiceType: Int, keys: [String]?) async throws -> [Row] in
      try await self.requireStore().getCards(practiceType, keys)
    }
    AsyncFunction("upsertCard") { (row: [String: Any]) async throws in
      try await self.requireStore().upsertCard(row)
    }
    AsyncFunction("countCardsByStatus") { () async throws -> [String: Int] in
      try await self.requireStore().countCardsByStatus()
    }

    AsyncFunction("addReview") { (row: [String: Any]) async throws in
      try await self.requireStore().addReview(row)
    }
    AsyncFunction("getReviews") { (key: String, practiceType: Int, limit: Int) async throws -> [Row] in
      try await self.requireStore().getReviews(key, practiceType, limit)
    }
    AsyncFunction("countReviews") { (since: Int, minGrade: Int) async throws -> Int in
      try await self.requireStore().countReviews(since, minGrade)
    }
    AsyncFunction("reviewDayCounts") { (since: Int, until: Int) async throws -> [String: Int] in
      try await self.requireStore().reviewDayCounts(since, until)
    }
    AsyncFunction("todayProgress") { (since: Int, practiceType: Int?) async throws -> Row in
      try await self.requireStore().todayProgress(since, practiceType)
    }

    AsyncFunction("getNote") { (key: String) async throws -> String? in
      try await self.requireStore().getNote(key)
    }
    AsyncFunction("setNote") { (key: String, text: String) async throws in
      try await self.requireStore().setNote(key, text)
    }
    AsyncFunction("searchNotes") { (query: String, limit: Int) async throws -> [Row] in
      try await self.requireStore().searchNotes(query, limit)
    }

    AsyncFunction("exportAll") { () async throws -> Row in
      try await self.requireStore().exportAll()
    }
    AsyncFunction("importAll") { (data: [String: Any]) async throws in
      let store = try self.requireStore()
      try await store.importAll(data)
      try await store.dedupe()
    }
  }
}
