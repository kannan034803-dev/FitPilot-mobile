package com.fitpilot.keywatch

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.work.OneTimeWorkRequest
import androidx.work.WorkManager

/**
 * Debug builds only: runs the background key check now, instead of waiting hours for the periodic one.
 *
 *   adb shell am broadcast -n com.fitpilot/.keywatch.DebugKeyCheckReceiver
 *
 * Only adb and the system can send this: the receiver requires the DUMP permission (debug manifest).
 */
class DebugKeyCheckReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    WorkManager.getInstance(context).enqueue(OneTimeWorkRequest.from(KeyCheckWorker::class.java))
  }
}
