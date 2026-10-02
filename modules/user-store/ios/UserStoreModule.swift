import CoreData
import ExpoModulesCore
import SwiftData

private let cloudKitContainer = "iCloud.kanaji.db99.dev.kanajiIOS"

final class StoreNotConfiguredException: Exception {
  override var reason: String { "UserStore.configure() must be called before using the store" }
}

public class UserStoreModule: Module {
  private var container: ModelContainer?
  private var store: UserStoreActor?
  private var syncEnabled: Bool?
  private var remoteChangeObserver: NSObjectProtocol?
  private var dedupeTask: Task<Void, Never>?

  private func requireStore() throws -> UserStoreActor {
    guard let store else { throw StoreNotConfiguredException() }
    return store
  }

  // Changes from other devices can bring duplicates; merge them once sync settles.
  // ponytail: dedupe scans every record, fine for tens of thousands of reviews
  private func scheduleDedupe() {
    dedupeTask?.cancel()
    dedupeTask = Task { [weak self] in
      try? await Task.sleep(for: .seconds(2))
      guard !Task.isCancelled, let store = self?.store else { return }
      try? await store.dedupe()
    }
  }

  public func definition() -> ModuleDefinition {
    Name("UserStore")

    OnCreate {
      self.remoteChangeObserver = NotificationCenter.default.addObserver(
        forName: .NSPersistentStoreRemoteChange, object: nil, queue: nil
      ) { [weak self] _ in self?.scheduleDedupe() }
    }

    OnDestroy {
      if let observer = self.remoteChangeObserver {
        NotificationCenter.default.removeObserver(observer)
      }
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
