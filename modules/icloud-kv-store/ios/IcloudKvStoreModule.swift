import ExpoModulesCore

public class IcloudKvStoreModule: Module {
  private let kvStore = NSUbiquitousKeyValueStore.default

  public func definition() -> ModuleDefinition {
    Name("IcloudKvStore")

    // sync with iCloud
    Function("sync") {
      return self.kvStore.synchronize()
    }

    Function("getItem") { (key: String) -> String? in
      return self.kvStore.string(forKey: key)
    }

    Function("setItem") { (key: String, value: String) in
      self.kvStore.set(value, forKey: key)
    }

    Function("removeItem") { (key: String) in
      self.kvStore.removeObject(forKey: key)
    }

    Function("isAvailable") { () -> Bool in
      return FileManager.default.ubiquityIdentityToken != nil
    }

    Function("getAllKeys") { () -> [String] in
      return self.kvStore.dictionaryRepresentation.keys.map { String($0) }
    }
  }
}
