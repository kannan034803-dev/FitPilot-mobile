package com.fitpilot.keywatch

import androidx.core.app.NotificationManagerCompat
import com.facebook.react.bridge.ReactApplicationContext
import com.fitpilot.specs.NativeKeyWatchSpec

/**
 * Lets the app's JavaScript (specs/NativeKeyWatch.ts, src/backgroundKeyCheck.ts) control the background
 * check that notifies the user when NVIDIA stops accepting the API key.
 */
class KeyWatchModule(reactContext: ReactApplicationContext) : NativeKeyWatchSpec(reactContext) {

  override fun configure(apiKey: String, model: String) {
    val context = reactApplicationContext
    val store = KeyWatchStore(context)
    if (store.apiKey != apiKey) {
      // A different key: what the user was told about the old one no longer applies.
      store.userTold = false
      KeyNotification.cancel(context)
    }
    store.apiKey = apiKey
    store.model = model
    if (apiKey.isBlank()) KeyCheckWorker.cancel(context) else KeyCheckWorker.schedule(context)
  }

  override fun reportKeyStatus(status: String) {
    val context = reactApplicationContext
    val store = KeyWatchStore(context)
    when (status) {
      "valid" -> {
        store.userTold = false
        KeyNotification.cancel(context)
      }
      "rejected" -> store.userTold = true
    }
  }

  override fun notificationsEnabled(): Boolean =
      NotificationManagerCompat.from(reactApplicationContext).areNotificationsEnabled()
}
