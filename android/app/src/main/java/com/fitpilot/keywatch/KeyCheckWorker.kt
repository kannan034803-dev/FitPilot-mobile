package com.fitpilot.keywatch

import android.content.Context
import android.util.Log
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit
import org.json.JSONArray
import org.json.JSONObject

/**
 * Runs every few hours, even when FitPilot is closed, and notifies the user once if NVIDIA stops
 * accepting the API key (for example after it expires).
 */
class KeyCheckWorker(context: Context, params: WorkerParameters) : Worker(context, params) {

  override fun doWork(): Result {
    val store = KeyWatchStore(applicationContext)
    val apiKey = store.apiKey
    if (apiKey.isBlank()) {
      Log.i(TAG, "No NVIDIA key saved, nothing to check")
      return Result.success()
    }

    when (checkKey(apiKey, store.model)) {
      KeyState.REJECTED ->
          if (store.userTold) {
            Log.i(TAG, "Key rejected; the user already knows")
          } else if (KeyNotification.show(applicationContext)) {
            store.userTold = true
            Log.i(TAG, "Key rejected; notification shown")
          } else {
            Log.i(TAG, "Key rejected; notifications are off, so the app will tell the user when opened")
          }
      KeyState.VALID -> {
        store.userTold = false
        KeyNotification.cancel(applicationContext)
        Log.i(TAG, "Key works")
      }
      KeyState.UNKNOWN -> Log.i(TAG, "Couldn't check the key; will try again next time")
    }
    return Result.success()
  }

  private enum class KeyState {
    VALID,
    REJECTED,
    UNKNOWN,
  }

  /**
   * The same free check the app uses (checkApiKey in src/nvidia.ts): a chat request with no messages.
   * NVIDIA checks the key first (401/403 if refused), then rejects the empty request (400) before any
   * model runs.
   */
  private fun checkKey(apiKey: String, model: String): KeyState {
    val connection =
        try {
          URL(CHECK_URL).openConnection() as HttpURLConnection
        } catch (e: IOException) {
          return KeyState.UNKNOWN
        }
    return try {
      connection.requestMethod = "POST"
      connection.connectTimeout = TIMEOUT_MS
      connection.readTimeout = TIMEOUT_MS
      connection.doOutput = true
      connection.setRequestProperty("Authorization", "Bearer $apiKey")
      connection.setRequestProperty("Content-Type", "application/json")
      connection.setRequestProperty("Accept", "application/json")
      val body = JSONObject().put("model", model).put("messages", JSONArray()).put("max_tokens", 1)
      connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
      val status = connection.responseCode
      Log.i(TAG, "NVIDIA answered HTTP $status")
      when (status) {
        401,
        403 -> KeyState.REJECTED
        400,
        422 -> KeyState.VALID
        in 200..299 -> KeyState.VALID
        else -> KeyState.UNKNOWN
      }
    } catch (e: IOException) {
      Log.i(TAG, "No answer from NVIDIA (${e.javaClass.simpleName})")
      KeyState.UNKNOWN
    } finally {
      connection.disconnect()
    }
  }

  companion object {
    /** Logcat tag. Logs say what happened, never the key. */
    private const val TAG = "FitPilotKeyCheck"
    private const val WORK_NAME = "fitpilot-key-check"
    private const val CHECK_URL = "https://integrate.api.nvidia.com/v1/chat/completions"
    private const val TIMEOUT_MS = 15_000
    private const val INTERVAL_HOURS = 6L

    /** Starts the periodic check, unless it is already scheduled. The first run is one interval from now. */
    fun schedule(context: Context) {
      val request =
          PeriodicWorkRequest.Builder(KeyCheckWorker::class.java, INTERVAL_HOURS, TimeUnit.HOURS)
              .setConstraints(
                  Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
              .setInitialDelay(INTERVAL_HOURS, TimeUnit.HOURS)
              .build()
      WorkManager.getInstance(context)
          .enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    fun cancel(context: Context) {
      WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
    }
  }
}
