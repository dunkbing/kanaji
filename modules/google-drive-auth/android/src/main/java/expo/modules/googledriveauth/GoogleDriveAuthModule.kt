package expo.modules.googledriveauth

import android.app.Activity
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.Scope
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val REQUEST_CODE = 41827
private const val APPDATA_SCOPE = "https://www.googleapis.com/auth/drive.appdata"

// Access token for the app's hidden Drive folder, via Google's AuthorizationClient.
// The Android OAuth clients (package + signing SHA-1) live in the "kanaji" GCP project.
class GoogleDriveAuthModule : Module() {
  private var pending: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("GoogleDriveAuth")

    // interactive = false only returns a token if access was already granted (null otherwise)
    AsyncFunction("authorize") { interactive: Boolean, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("ERR_ACTIVITY", "No activity", null)
        return@AsyncFunction
      }
      val request = AuthorizationRequest.builder()
        .setRequestedScopes(listOf(Scope(APPDATA_SCOPE)))
        .build()
      Identity.getAuthorizationClient(activity).authorize(request)
        .addOnSuccessListener { result ->
          val intent = result.pendingIntent
          if (!result.hasResolution() || intent == null) {
            promise.resolve(result.accessToken)
          } else if (!interactive) {
            promise.resolve(null)
          } else {
            pending?.reject("ERR_SUPERSEDED", "Another sign-in started", null)
            pending = promise
            try {
              activity.startIntentSenderForResult(intent.intentSender, REQUEST_CODE, null, 0, 0, 0, null)
            } catch (e: Exception) {
              pending = null
              promise.reject("ERR_AUTH", e.message ?: "Could not open Google sign-in", e)
            }
          }
        }
        .addOnFailureListener { promise.reject("ERR_AUTH", it.message ?: "Authorization failed", it) }
    }

    OnActivityResult { activity, payload ->
      if (payload.requestCode != REQUEST_CODE) return@OnActivityResult
      val promise = pending ?: return@OnActivityResult
      pending = null
      if (payload.resultCode != Activity.RESULT_OK) {
        promise.resolve(null) // closed or declined
        return@OnActivityResult
      }
      try {
        val result = Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(payload.data)
        promise.resolve(result.accessToken)
      } catch (e: Exception) {
        promise.reject("ERR_AUTH", e.message ?: "Authorization failed", e)
      }
    }
  }
}
