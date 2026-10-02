import ExpoModulesCore
import FoundationModels

final class ModelUnavailableException: Exception {
  override var reason: String { "Apple Intelligence is not available on this device" }
}

public class OnDeviceModelModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OnDeviceModel")

    // True when Apple Intelligence is ready on this device and supports `language`
    Function("isAvailable") { (language: String) -> Bool in
      guard #available(iOS 26.0, *) else { return false }
      let model = SystemLanguageModel.default
      guard case .available = model.availability else { return false }
      return model.supportsLocale(Locale(identifier: language))
    }

    AsyncFunction("respond") { (instructions: String, prompt: String) async throws -> String in
      guard #available(iOS 26.0, *) else { throw ModelUnavailableException() }
      let session = LanguageModelSession(instructions: instructions)
      return try await session.respond(to: prompt).content
    }
  }
}
