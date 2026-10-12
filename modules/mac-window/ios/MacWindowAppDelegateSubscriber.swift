import ExpoModulesCore

// Hide the title bar when the iOS app runs on a Mac ("Designed for iPad").
// Lives in a module so the generated AppDelegate needs no hand edits.
public class MacWindowAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    if ProcessInfo.processInfo.isiOSAppOnMac {
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
        Self.hideTitleBarOnMac()
      }
    }
    return true
  }

  private static func hideTitleBarOnMac() {
    guard let nsApp = NSClassFromString("NSApplication")?.value(forKey: "sharedApplication") as? NSObject,
          let windows = nsApp.value(forKey: "windows") as? [NSObject],
          let nsWindow = windows.first else { return }

    // Hide title and make titlebar transparent
    nsWindow.setValue(1, forKey: "titleVisibility") // .hidden
    nsWindow.setValue(true, forKey: "titlebarAppearsTransparent")
    nsWindow.setValue(0, forKey: "titlebarSeparatorStyle") // .none

    // Add fullSizeContentView style
    if let styleMask = nsWindow.value(forKey: "styleMask") as? UInt {
      nsWindow.setValue(styleMask | (1 << 15), forKey: "styleMask") // .fullSizeContentView
    }
  }
}
