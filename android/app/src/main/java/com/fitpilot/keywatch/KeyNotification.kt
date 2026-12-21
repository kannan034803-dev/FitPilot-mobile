package com.fitpilot.keywatch

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.fitpilot.R

/** The "NVIDIA key not working" notification. Tapping it opens FitPilot, which explains the fix. */
internal object KeyNotification {
  private const val CHANNEL_ID = "nvidia-key"
  private const val NOTIFICATION_ID = 1001

  /** Shows the notification. Returns false if FitPilot isn't allowed to post notifications. */
  @SuppressLint("MissingPermission") // checked below
  fun show(context: Context): Boolean {
    val manager = NotificationManagerCompat.from(context)
    if (!manager.areNotificationsEnabled()) return false
    if (Build.VERSION.SDK_INT >= 33 &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED) {
      return false
    }

    manager.createNotificationChannel(
        NotificationChannelCompat.Builder(CHANNEL_ID, NotificationManagerCompat.IMPORTANCE_DEFAULT)
            .setName("NVIDIA key problems")
            .setDescription(
                "Tells you when FitPilot's NVIDIA API key stops working, for example after it expires.")
            .build())

    val openApp =
        context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
    val onTap =
        openApp?.let {
          PendingIntent.getActivity(
              context, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }

    val notification =
        NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_key_warning)
            .setContentTitle("NVIDIA key not working")
            .setContentText("FitPilot's API key was rejected. It has probably expired.")
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .bigText(
                        "FitPilot's NVIDIA API key was rejected, so AI coaching is paused. It has " +
                            "probably expired or been revoked. Open FitPilot to see how to fix it."))
            .setContentIntent(onTap)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_ERROR)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build()
    manager.notify(NOTIFICATION_ID, notification)
    return true
  }

  fun cancel(context: Context) {
    NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
  }
}
