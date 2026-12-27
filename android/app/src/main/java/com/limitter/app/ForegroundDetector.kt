package com.limitter.app

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.util.Log

object ForegroundDetector {
    private const val TAG = "FgDetector"

    // Activities currently resumed ("package/class"), kept up to date from usage events.
    // In split-screen (Android 10+) both apps are resumed at the same time.
    private val resumed = mutableSetOf<String>()
    private var lastQueryTime = 0L

    /** Apps in use right now; more than one in split-screen. Needs no accessibility service. */
    fun resumedPackages(context: Context): Set<String> {
        try {
            val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
            val now = System.currentTimeMillis()
            // Overlap by a few seconds: events can be reported late. Replaying is harmless
            // because the last event for each activity wins.
            val from = if (lastQueryTime == 0L) now - 10 * 60_000 else lastQueryTime - 5_000
            val events = usm.queryEvents(from, now)
            val event = UsageEvents.Event()
            while (events.hasNextEvent()) {
                events.getNextEvent(event)
                val key = "${event.packageName}/${event.className}"
                when (event.eventType) {
                    UsageEvents.Event.ACTIVITY_RESUMED -> resumed.add(key)
                    // Not ACTIVITY_STOPPED: it always follows a pause, and can arrive after a new
                    // copy of the same screen has resumed.
                    UsageEvents.Event.ACTIVITY_PAUSED -> resumed.remove(key)
                    UsageEvents.Event.DEVICE_SHUTDOWN -> resumed.clear()
                }
            }
            lastQueryTime = now
        } catch (e: Exception) {
            Log.e(TAG, "resumedPackages failed", e)
        }
        return resumed.map { it.substringBefore('/') }.toSet()
    }

    fun detect(context: Context): Pair<String, Long>? {
        try {
            val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
            val now = System.currentTimeMillis()

            try {
                val events = usm.queryEvents(now - 10 * 60_000, now)
                val event = UsageEvents.Event()
                var lastForegroundPkg: String? = null
                var lastForegroundTime: Long = 0

                while (events.hasNextEvent()) {
                    events.getNextEvent(event)
                    if (event.eventType == UsageEvents.Event.ACTIVITY_RESUMED) {
                        if (event.timeStamp > lastForegroundTime) {
                            lastForegroundTime = event.timeStamp
                            lastForegroundPkg = event.packageName
                        }
                    }
                }

                if (lastForegroundPkg != null) {
                    return Pair(lastForegroundPkg, lastForegroundTime)
                }
            } catch (e: Exception) {
                Log.e(TAG, "queryEvents failed", e)
            }

            val stats = usm.queryUsageStats(
                UsageStatsManager.INTERVAL_DAILY,
                now - 5 * 60 * 1000,
                now
            )
            if (!stats.isNullOrEmpty()) {
                val top = stats.maxByOrNull { it.lastTimeUsed }
                if (top != null) {
                    return Pair(top.packageName, top.lastTimeUsed)
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "detect failed", e)
        }
        return null
    }
}
