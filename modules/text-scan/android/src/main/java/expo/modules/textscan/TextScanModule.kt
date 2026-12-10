package expo.modules.textscan

import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class TextScanModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TextScan")

    AsyncFunction("recognize") { uri: String, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject("ERR_CONTEXT", "No React context", null)
        return@AsyncFunction
      }
      // fromFilePath applies the EXIF rotation of camera photos
      val image = InputImage.fromFilePath(context, Uri.parse(uri))
      TextRecognition.getClient(JapaneseTextRecognizerOptions.Builder().build())
        .process(image)
        .addOnSuccessListener { promise.resolve(it.text) }
        .addOnFailureListener {
          promise.reject("ERR_OCR", it.message ?: "Text recognition failed", it)
        }
    }
  }
}
