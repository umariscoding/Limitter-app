package com.limitter.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.util.Log
import android.text.SpannableStringBuilder
import android.text.style.ForegroundColorSpan
import android.text.Spanned
import android.graphics.Color
import androidx.core.app.NotificationCompat

object NotificationHelper {
    const val CHANNEL_ID = "limitter_tracking"
    const val NOTIFICATION_ID = 1001

    fun createChannel(context: Context) {
        // NotificationChannel only exists on API 26+ (minSdk may be lower).
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Limitter Tracking",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Shows real-time usage and remaining time for your limits"
            setShowBadge(false)
            setSound(null, null)
            enableVibration(false)
        }
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        nm.createNotificationChannel(channel)
    }

    private fun formatTime(totalSeconds: Int): String {
        val h = totalSeconds / 3600
        val m = (totalSeconds % 3600) / 60
        val s = totalSeconds % 60
        return when {
            h > 0 && m > 0 -> "${h}h ${m}m"
            h > 0 -> "${h}h"
            m > 0 && s > 0 -> "${m}m ${s}s"
            m > 0 -> "${m}m"
            else -> "${s}s"
        }
    }

    private fun pct(used: Int, total: Int): Int {
        if (total <= 0) return 100
        return minOf(100, (used.toLong() * 100 / total).toInt())
    }

    private fun styledLine(name: String, detail: String, detailColor: Int): SpannableStringBuilder {
        val ssb = SpannableStringBuilder()
        ssb.append(name)
        ssb.append("  ")
        val start = ssb.length
        ssb.append(detail)
        ssb.setSpan(ForegroundColorSpan(detailColor), start, ssb.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        return ssb
    }

    /**
     * Never throws: startForeground() needs a Notification within seconds of the service
     * starting, so if the rich notification cannot be built we fall back to a minimal one.
     */
    fun build(context: Context, foregroundPkg: String?): Notification {
        return try {
            buildFull(context, foregroundPkg)
        } catch (e: Exception) {
            Log.e("NotificationHelper", "Failed to build full notification, using fallback", e)
            NotificationCompat.Builder(context, CHANNEL_ID)
                .setContentTitle("Limitter")
                .setContentText("Running in background")
                .setSmallIcon(R.drawable.ic_notif_shield)
                .setOngoing(true)
                .setSilent(true)
                .setShowWhen(false)
                .build()
        }
    }

    private fun buildFull(context: Context, foregroundPkg: String?): Notification {
        val now = System.currentTimeMillis()

        val activeOrBlockedTimers = TimerStateManager.activeTimers.values
            .filter { it.status == "active" || it.status == "blocked" }

        val ranked = activeOrBlockedTimers
            .sortedWith(compareByDescending<TimerStateManager.TimerEntry> { it.status == "active" }
                .thenByDescending { it.status == "blocked" }
                .thenByDescending { it.usedSeconds })
            .take(4)

        val currentApp = ranked.firstOrNull { it.status == "active" }
        val blockedCount = activeOrBlockedTimers.count { it.status == "blocked" }

        val liveUsed = if (currentApp != null) {
            val liveSession = if (currentApp.lastActiveTimestamp > 0)
                maxOf(0, ((now - currentApp.lastActiveTimestamp) / 1000).toInt()) else 0
            minOf(currentApp.durationSeconds, currentApp.usedSeconds + liveSession)
        } else 0

        val title: String
        val subtitle: String
        val progressMax: Int
        val progressCurrent: Int

        if (currentApp != null) {
            // An app/site is actively being used — show live countdown
            val remaining = maxOf(0, currentApp.durationSeconds - liveUsed)
            title = currentApp.appName
            subtitle = "${formatTime(remaining)} remaining · ${pct(liveUsed, currentApp.durationSeconds)}% used"
            progressMax = currentApp.durationSeconds
            progressCurrent = liveUsed
        } else if (blockedCount > 0) {
            // One or more limits hit but no app currently in use — just show what's blocked
            title = "${blockedCount} limit${if (blockedCount > 1) "s" else ""} reached"
            subtitle = "Open the app to override or see details"
            progressMax = 0
            progressCurrent = 0
        } else {
            // Nothing active or blocked — show a silent, minimal notification
            title = "Limitter"
            subtitle = "Running in background"
            progressMax = 0
            progressCurrent = 0
        }

        val inbox = NotificationCompat.InboxStyle()
        val hasInboxContent = ranked.isNotEmpty()

        for (t in ranked) {
            val liveSession = if (t.status == "active" && t.lastActiveTimestamp > 0)
                maxOf(0, ((now - t.lastActiveTimestamp) / 1000).toInt()) else 0
            val used = minOf(t.durationSeconds, t.usedSeconds + liveSession)
            val remaining = maxOf(0, t.durationSeconds - used)
            val percent = pct(used, t.durationSeconds)

            val line = when (t.status) {
                "active" -> styledLine(
                    t.appName,
                    "${formatTime(remaining)} left · ${percent}%",
                    Color.parseColor("#059669")
                )
                "blocked" -> styledLine(
                    t.appName,
                    "Limit reached",
                    Color.parseColor("#DC2626")
                )
                else -> {
                    if (t.usedSeconds > 0)
                        styledLine(
                            t.appName,
                            "${formatTime(used)} / ${formatTime(t.durationSeconds)}",
                            Color.parseColor("#64748B")
                        )
                    else
                        styledLine(
                            t.appName,
                            "${formatTime(t.durationSeconds)} limit",
                            Color.parseColor("#64748B")
                        )
                }
            }
            inbox.addLine(line)
        }

        val extraCount = activeOrBlockedTimers.size - 4
        if (extraCount > 0) {
            inbox.setSummaryText("+$extraCount more")
        }

        val launchIntent = try {
            context.packageManager.getLaunchIntentForPackage(context.packageName)
        } catch (e: Exception) {
            null
        }
        val pendingIntent = if (launchIntent != null) {
            PendingIntent.getActivity(context, 0, launchIntent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        } else null

        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(subtitle)
            .setSmallIcon(R.drawable.ic_notif_shield)
            .setColor(Color.parseColor("#10B981"))
            .setColorized(false)
            .setOngoing(true)
            .setSilent(true)
            .setShowWhen(false)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)

        // Only attach expanded inbox style when there's real content to show
        if (hasInboxContent) {
            builder.setStyle(inbox)
        }

        if (pendingIntent != null) {
            builder.setContentIntent(pendingIntent)
        }

        if (progressMax > 0) {
            builder.setProgress(progressMax, progressCurrent, false)
        }

        // Let the user override directly from the notification, reusing the
        // same limitter://override deep link the app already handles
        // end-to-end (see App.tsx parseOverrideLink). Prefer the app
        // currently in use; if nothing is in foreground but something is
        // blocked (e.g. user backed out after hitting the limit), fall back
        // to the first blocked entry so "limit reached" notifications still
        // get an actionable button instead of just "open the app" text.
        val overrideTarget = currentApp ?: ranked.firstOrNull { it.status == "blocked" }
        if (overrideTarget != null) {
            val overrideUri = Uri.parse(
                "limitter://override?package=${Uri.encode(overrideTarget.packageName)}&appName=${Uri.encode(overrideTarget.appName)}"
            )
            val overrideIntent = Intent(Intent.ACTION_VIEW, overrideUri).setPackage(context.packageName)
            val overridePendingIntent = PendingIntent.getActivity(
                context,
                overrideUri.hashCode(),
                overrideIntent,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            )
            builder.addAction(0, "Override", overridePendingIntent)
        }

        return builder.build()
    }

    fun update(context: Context, foregroundPkg: String?) {
        try {
            val nm = context.getSystemService(NotificationManager::class.java) ?: return
            nm.notify(NOTIFICATION_ID, build(context, foregroundPkg))
        } catch (e: Exception) {
            // SecurityException etc. (e.g. POST_NOTIFICATIONS denied) must never crash the poll loop.
            Log.w("NotificationHelper", "notify failed", e)
        }
    }
}
