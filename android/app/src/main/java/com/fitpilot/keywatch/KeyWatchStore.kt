package com.fitpilot.keywatch

import android.content.Context

/** What the background check needs between runs, kept in the app's private storage. */
internal class KeyWatchStore(context: Context) {
  private val prefs = context.getSharedPreferences("fitpilot_key_watch", Context.MODE_PRIVATE)

  var apiKey: String
    get() = prefs.getString(KEY_API_KEY, "") ?: ""
    set(value) = prefs.edit().putString(KEY_API_KEY, value).apply()

  var model: String
    get() = prefs.getString(KEY_MODEL, "") ?: ""
    set(value) = prefs.edit().putString(KEY_MODEL, value).apply()

  /** True once the user knows the current key isn't working (from the app or a notification). */
  var userTold: Boolean
    get() = prefs.getBoolean(KEY_USER_TOLD, false)
    set(value) = prefs.edit().putBoolean(KEY_USER_TOLD, value).apply()

  private companion object {
    const val KEY_API_KEY = "apiKey"
    const val KEY_MODEL = "model"
    const val KEY_USER_TOLD = "userTold"
  }
}
