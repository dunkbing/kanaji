import ExpoModulesCore
import ImageIO
import Vision

public class TextScanModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TextScan")

    AsyncFunction("recognize") { (uri: String, promise: Promise) in
      guard let url = URL(string: uri) else {
        promise.reject("ERR_URI", "Bad image URI")
        return
      }
      let request = VNRecognizeTextRequest { request, error in
        if let error {
          promise.reject("ERR_OCR", error.localizedDescription)
          return
        }
        let observations = request.results as? [VNRecognizedTextObservation] ?? []
        let lines = observations.compactMap { $0.topCandidates(1).first?.string }
        promise.resolve(lines.joined(separator: "\n"))
      }
      request.recognitionLevel = .accurate
      request.recognitionLanguages = ["ja-JP"]

      // Camera photos are stored sideways with an EXIF orientation tag
      var orientation = CGImagePropertyOrientation.up
      if let source = CGImageSourceCreateWithURL(url as CFURL, nil),
        let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
        let raw = props[kCGImagePropertyOrientation] as? UInt32,
        let value = CGImagePropertyOrientation(rawValue: raw)
      {
        orientation = value
      }

      DispatchQueue.global(qos: .userInitiated).async {
        do {
          try VNImageRequestHandler(url: url, orientation: orientation).perform([request])
        } catch {
          promise.reject("ERR_OCR", error.localizedDescription)
        }
      }
    }
  }
}
