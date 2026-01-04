import Expo
import React
import ReactAppDependencyProvider

@UIApplicationMain
public class AppDelegate: ExpoAppDelegate {
  var window: UIWindow?

  var reactNativeDelegate: ExpoReactNativeFactoryDelegate?
  var reactNativeFactory: RCTReactNativeFactory?

  public override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let delegate = ReactNativeDelegate()
    let factory = ExpoReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory
    bindReactNativeFactory(factory)

#if os(iOS) || os(tvOS)
    window = UIWindow(frame: UIScreen.main.bounds)
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)
#endif

    // Hide title bar for iOS app running on Mac ("Designed for iPad")
    if ProcessInfo.processInfo.isiOSAppOnMac {
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
        self.hideTitleBarOnMac()
      }
    }

    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  private func hideTitleBarOnMac() {
    guard ProcessInfo.processInfo.isiOSAppOnMac,
          let nsApp = NSClassFromString("NSApplication")?.value(forKey: "sharedApplication") as? NSObject,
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

  // Linking API
  public override func application(
    _ app: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    return super.application(app, open: url, options: options) || RCTLinkingManager.application(app, open: url, options: options)
  }

  // Universal Links
  public override func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    let result = RCTLinkingManager.application(application, continue: userActivity, restorationHandler: restorationHandler)
    return super.application(application, continue: userActivity, restorationHandler: restorationHandler) || result
  }
}

class ReactNativeDelegate: ExpoReactNativeFactoryDelegate {
  // Extension point for config-plugins

  override func sourceURL(for bridge: RCTBridge) -> URL? {
    // needed to return the correct URL for expo-dev-client.
    bridge.bundleURL ?? bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    return RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: ".expo/.virtual-metro-entry")
#else
    return Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
