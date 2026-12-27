package com.limitter.app

import android.app.Service
import android.content.Intent
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log

class LimitterForegroundService : Service() {

    companion object {
        const val TAG = "LimitterSvc"
        const val POLL_INTERVAL_MS = 1000L
        private const val WINDOW_CHECK_MS = 250L
        private const val MAX_WINDOW_CHECKS = 7

        const val ACTION_START_TIMERS = "START_TIMERS"
        const val ACTION_START_WEBSITE_TIMERS = "START_WEBSITE_TIMERS"
        const val ACTION_STOP = "STOP"
        const val EXTRA_APPS_JSON = "apps_json"
        const val EXTRA_WEBSITES_JSON = "websites_json"
        const val EXTRA_KEEP_BLOCKED = "keep_blocked"
        const val URL_FRESHNESS_MS = 300_000L  // 5 minutes — browser foreground = URL unchanged

        private var instance: LimitterForegroundService? = null

        fun isRunning(): Boolean = instance != null
    }

    private val handler = Handler(Looper.getMainLooper())
    private var isPolling = false
    private var isForeground = false
    private var lastDetectedForeground: String? = null
    private var persistCounter = 0
    // When each app was last seen on screen, to end its session at the right moment.
    private val lastSeenOnScreen = mutableMapOf<String, Long>()
    private var lastSentHome = 0L
    private var checkingWindow = false
    // Grace period: when a website URL match fails temporarily, keep counting for 3 seconds
    private val websiteLastConfirmed = mutableMapOf<String, Long>()
    private val WEBSITE_GRACE_MS = 3000L

    private val pollRunnable = object : Runnable {
        override fun run() {
            if (!isPolling) return
            try {
                pollForegroundApp()
            } catch (e: Exception) {
                Log.e(TAG, "Poll error", e)
            }
            if (isPolling) handler.postDelayed(this, POLL_INTERVAL_MS)
        }
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
        try {
            NotificationHelper.createChannel(this)
            if (TimerStateManager.activeTimers.isEmpty()) {
                TimerStateManager.loadFromPrefs(this)
            }
        } catch (e: Exception) {
            Log.e(TAG, "onCreate init failed", e)
        }
        Log.w(TAG, "Service CREATED, timers=${TimerStateManager.activeTimers.size}")
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Android kills the whole app if a service started with startForegroundService()
        // does not call startForeground() within a few seconds. Answer that first, on every
        // command (including STOP, a null-intent restart or an unknown action), before any
        // parsing or work that could throw or return early.
        ensureForeground()

        try {
            when (intent?.action) {
                ACTION_START_TIMERS -> {
                    val appsJson = intent.getStringExtra(EXTRA_APPS_JSON) ?: "[]"
                    TimerStateManager.addTimers(appsJson)
                    startPolling()
                    TimerStateManager.persistToPrefs(this)
                }
                ACTION_START_WEBSITE_TIMERS -> {
                    val websitesJson = intent.getStringExtra(EXTRA_WEBSITES_JSON) ?: "[]"
                    TimerStateManager.addWebsiteTimers(websitesJson)
                    startPolling()
                    TimerStateManager.persistToPrefs(this)
                }
                ACTION_STOP -> {
                    if (intent.getBooleanExtra(EXTRA_KEEP_BLOCKED, false)) {
                        TimerStateManager.clearUnblocked()
                    } else {
                        TimerStateManager.clearAll()
                    }
                    TimerStateManager.persistToPrefs(this)
                    if (TimerStateManager.activeTimers.isEmpty()) {
                        leaveForegroundAndStop(startId)
                    } else {
                        // Blocked apps must stay enforced while the refresh re-arms the rest.
                        startPolling()
                    }
                }
                else -> {
                    // Sticky restart (null intent) or unknown action: keep running only if
                    // there is something to track, otherwise shut down cleanly.
                    if (TimerStateManager.activeTimers.isEmpty()) {
                        leaveForegroundAndStop(startId)
                    } else {
                        startPolling()
                    }
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "onStartCommand error for action=${intent?.action}", e)
        }

        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        try {
            TimerStateManager.persistToPrefs(this)
        } catch (e: Exception) {
            Log.e(TAG, "persist on destroy failed", e)
        }
        stopPolling()
        instance = null
        Log.w(TAG, "Service DESTROYED")
        super.onDestroy()
    }

    private fun ensureForeground() {
        try {
            if (!isForeground) {
                startForeground(NotificationHelper.NOTIFICATION_ID, NotificationHelper.build(this, lastDetectedForeground))
                isForeground = true
            } else {
                NotificationHelper.update(this, lastDetectedForeground)
            }
        } catch (e: Exception) {
            // e.g. ForegroundServiceStartNotAllowedException when started from the background.
            // Never let it take the app down; polling still works while the process is alive.
            Log.e(TAG, "startForeground failed", e)
        }
    }

    // STOP is followed immediately by START_TIMERS on every policy refresh. stopSelf(startId)
    // only stops the service if no newer start command has arrived, so a START that is
    // already queued is not killed by the STOP that preceded it.
    private fun leaveForegroundAndStop(startId: Int) {
        stopPolling()
        try {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } catch (e: Exception) {
            Log.e(TAG, "stopForeground failed", e)
        }
        isForeground = false
        stopSelf(startId)
    }

    private fun demoteForeground() {
        if (isForeground) {
            try {
                stopForeground(STOP_FOREGROUND_REMOVE)
            } catch (e: Exception) {
                Log.e(TAG, "stopForeground failed", e)
            }
            isForeground = false
        }
    }

    private fun startPolling() {
        if (isPolling) return
        isPolling = true
        handler.post(pollRunnable)
    }

    private fun stopPolling() {
        WebsiteAccessibilityService.hideBlocks()
        isPolling = false
        handler.removeCallbacks(pollRunnable)
    }

    private fun pollForegroundApp() {
        val detection = ForegroundDetector.detect(this)
        val detected = detection?.first
        val detectedEventTs = detection?.second
        val foregroundPkg = detected ?: lastDetectedForeground
        val now = System.currentTimeMillis()
        val today = todayDate()

        if (detected != null && detected != lastDetectedForeground) {
            lastDetectedForeground = detected
        }

        if (foregroundPkg == null) return

        // Everything on screen, not only the app opened last: split-screen shows two apps, and
        // floating windows and picture-in-picture add more. The accessibility service sees all
        // of them; without it, usage events still tell us about split-screen.
        WebsiteAccessibilityService.refresh()
        val onScreen = if (WebsiteAccessibilityService.isRunning) WebsiteAccessibilityService.appsOnScreen
            else ForegroundDetector.resumedPackages(this)

        for ((pkg, timer) in TimerStateManager.activeTimers.toMap()) {
            // Skip website timers entirely — they have their own polling loop below.
            // Without this guard, the app loop's session-end branch (pkg != foregroundPkg
            // is always true for a "website:..." key) would thrash website status between
            // "active" and "waiting" every poll, preventing the website blocking check from
            // ever running.
            if (TimerStateManager.isWebsiteTimer(pkg)) continue

            if (timer.startDate != today) {
                TimerStateManager.resetForNewDay(pkg, timer, today)
                continue
            }

            if (pkg == foregroundPkg || pkg in onScreen) {
                lastSeenOnScreen[pkg] = now
                if (timer.status == "blocked") {
                    blockApp(timer.appName, pkg, foregroundPkg, onScreen)
                    continue
                }

                if (timer.status != "active") {
                    // Anchor the session to `now`, not detectedEventTs. Anchoring to the real
                    // ACTIVITY_RESUMED timestamp would make the UI skip a second at session start:
                    // the first tick sends remaining=duration (e.g. 60), then the next poll 1s
                    // later computes sessionSeconds=2 (because the event is ~1s old) and sends
                    // remaining=58. Using `now` keeps the countdown smooth (60 → 59 → 58 …).
                    // Clamped to createdAt defensively; now >= createdAt always holds.
                    val sessionStartTs = maxOf(now, timer.createdAt)
                    TimerStateManager.updateTimer(pkg, timer.copy(
                        status = "active",
                        lastActiveTimestamp = sessionStartTs
                    ))
                    val remaining = timer.durationSeconds - timer.usedSeconds
                    TimerEventModule.sendTickEvent(pkg, timer.appName, remaining, false, "active")
                } else {
                    // Ongoing session — compute from session start, no per-tick accumulation
                    val sessionSeconds = maxOf(0, ((now - timer.lastActiveTimestamp) / 1000).toInt())
                    val effectiveUsed = timer.usedSeconds + sessionSeconds
                    val remaining = timer.durationSeconds - effectiveUsed

                    if (remaining <= 0) {
                        TimerStateManager.updateTimer(pkg, timer.copy(
                            usedSeconds = timer.durationSeconds,
                            status = "blocked",
                            lastActiveTimestamp = now
                        ))
                        TimerStateManager.markBlocked(pkg)
                        Log.w(TAG, "BLOCKED: ${timer.appName} ($pkg) used=${effectiveUsed}s/${timer.durationSeconds}s")
                        TimerEventModule.sendBlockedEvent(pkg, timer.appName)
                        blockApp(timer.appName, pkg, foregroundPkg, onScreen)
                        TimerStateManager.persistToPrefs(this)
                    } else {
                        // Don't update usedSeconds — only commit on session end or block
                        TimerEventModule.sendTickEvent(pkg, timer.appName, remaining, false, "active")
                    }
                }
            } else {
                if (timer.status == "active") {
                    // Session end — use the NEW foreground app's event timestamp (≈ the instant
                    // the target went background) so we don't over-count poll/usage-stats lag.
                    // In split-screen the remaining app may have been opened long before this one
                    // was closed, so never end the session before it was last seen on screen.
                    val sessionEndTs = maxOf(detectedEventTs ?: now, lastSeenOnScreen.remove(pkg) ?: 0L)
                    val sessionSeconds = maxOf(0, ((sessionEndTs - timer.lastActiveTimestamp) / 1000).toInt())
                    val newUsed = timer.usedSeconds + sessionSeconds
                    // If this commit pushes us past the limit, transition directly to "blocked"
                    // so a subsequent dashboard refresh correctly reflects the state.
                    val newStatus = if (newUsed >= timer.durationSeconds) "blocked" else "waiting"
                    // Cap usedSeconds at the limit so the dashboard never shows "2m / 1m".
                    val cappedUsed = if (newStatus == "blocked") timer.durationSeconds else newUsed
                    TimerStateManager.updateTimer(pkg, timer.copy(
                        usedSeconds = cappedUsed,
                        status = newStatus,
                        lastActiveTimestamp = 0
                    ))
                    TimerEventModule.sendSessionEndEvent(pkg, timer.appName, sessionSeconds)
                    if (newStatus == "blocked") {
                        TimerStateManager.markBlocked(pkg)
                        TimerEventModule.sendBlockedEvent(pkg, timer.appName)
                        TimerStateManager.persistToPrefs(this)
                    }
                }
            }
        }

        // Website timer polling
        val urls = WebsiteAccessibilityService.urlsOnScreen
        val isBrowserForeground = WebsiteDomainMatcher.isBrowser(foregroundPkg) || onScreen.any { WebsiteDomainMatcher.isBrowser(it) }

        // Note: we do NOT bulk-clear websiteLastConfirmed when the browser leaves
        // foreground. Session-end below reads lastConfirmed as the anchor for
        // committed usage, so it must remain intact until the per-key session
        // ends. Individual keys are removed on their own session end (below).

        for ((key, timer) in TimerStateManager.activeTimers.toMap()) {
            if (!TimerStateManager.isWebsiteTimer(key)) continue

            if (timer.startDate != today) {
                TimerStateManager.resetForNewDay(key, timer, today)
                continue
            }

            val domain = TimerStateManager.getWebsiteDomain(key)

            // Direct URL match
            val urlMatch = urls.any { WebsiteDomainMatcher.matchesDomain(it, domain) }

            if (urlMatch) {
                websiteLastConfirmed[key] = now
            }

            // Effective: true if URL matches, OR if browser is still open and last confirmed within grace period
            val lastConfirmedAt = websiteLastConfirmed[key] ?: 0L
            val isOnSite = urlMatch || (isBrowserForeground && timer.status == "active" && (now - lastConfirmedAt) < WEBSITE_GRACE_MS)

            if (isOnSite) {
                // The panel is already up: refresh() above took care of it.
                if (timer.status == "blocked") continue

                if (timer.status != "active") {
                    // Session start
                    TimerStateManager.updateTimer(key, timer.copy(
                        status = "active",
                        lastActiveTimestamp = now
                    ))
                    val remaining = timer.durationSeconds - timer.usedSeconds
                    TimerEventModule.sendTickEvent(key, domain, remaining, false, "active")
                } else {
                    // Ongoing session — usedSeconds is NOT mutated here; we only recompute
                    // effectiveUsed locally from the single lastActiveTimestamp anchor, so
                    // there is no double counting even though this runs every poll.
                    val sessionSeconds = maxOf(0, ((now - timer.lastActiveTimestamp) / 1000).toInt())
                    val effectiveUsed = timer.usedSeconds + sessionSeconds
                    val remaining = timer.durationSeconds - effectiveUsed

                    if (remaining <= 0) {
                        TimerStateManager.updateTimer(key, timer.copy(
                            usedSeconds = timer.durationSeconds,
                            status = "blocked",
                            lastActiveTimestamp = now
                        ))
                        TimerStateManager.markBlocked(key)
                        Log.w(TAG, "BLOCKED website: $domain used=${effectiveUsed}s/${timer.durationSeconds}s")
                        TimerEventModule.sendBlockedEvent(key, domain)
                        WebsiteAccessibilityService.refresh()
                        TimerStateManager.persistToPrefs(this)
                    } else {
                        TimerEventModule.sendTickEvent(key, domain, remaining, false, "active")
                    }
                }
            } else {
                if (timer.status == "active") {
                    // Session end — anchor commit at the last moment the URL was
                    // confirmed on the target domain, NOT at `now`. Otherwise the
                    // grace-period window (up to WEBSITE_GRACE_MS) would be charged
                    // to the user even though they had already left the site, and
                    // similarly any poll lag between the user leaving and this poll
                    // detecting the absence would inflate committed usage. Falling
                    // back to `now` only if we somehow never recorded a confirmation
                    // (defensive; session start always sets it).
                    val lastConfirmedAt = websiteLastConfirmed[key] ?: 0L
                    val sessionEndTs = if (lastConfirmedAt > timer.lastActiveTimestamp) lastConfirmedAt else now
                    val sessionSeconds = maxOf(0, ((sessionEndTs - timer.lastActiveTimestamp) / 1000).toInt())
                    websiteLastConfirmed.remove(key)
                    TimerStateManager.updateTimer(key, timer.copy(
                        usedSeconds = minOf(timer.durationSeconds, timer.usedSeconds + sessionSeconds),
                        status = "waiting",
                        lastActiveTimestamp = 0
                    ))
                    TimerEventModule.sendSessionEndEvent(key, domain, sessionSeconds)
                }
            }
        }

        persistCounter++
        if (persistCounter >= 5) {
            persistCounter = 0
            TimerStateManager.persistToPrefs(this)
        }

        // Promote / demote the foreground notification based on real-time state:
        // • If any timer is active or blocked → show the persistent foreground banner
        //   (live countdown or "N limits reached") so the user always knows what's happening.
        // • If all timers are idle (waiting) → demote the foreground service so the
        //   notification banner disappears. The service continues polling in the background
        //   (no notification) so it can promote again the instant a monitored app is opened.
        val hasActiveOrBlocked = TimerStateManager.activeTimers.values
            .any { it.status == "active" || it.status == "blocked" }

        if (hasActiveOrBlocked) {
            ensureForeground()
        } else {
            demoteForeground()
        }
    }

    private fun blockApp(appName: String, pkg: String, foregroundPkg: String, onScreen: Set<String>) {
        if (WebsiteAccessibilityService.isRunning) {
            // Split-screen, floating window or picture-in-picture: the accessibility service
            // covers that window. A full-screen block screen would only fill the other half.
            if (pkg in WebsiteAccessibilityService.appsInSmallWindows) {
                WebsiteAccessibilityService.refresh()
                return
            }
            if (pkg == foregroundPkg && !checkingWindow) {
                checkingWindow = true
                blockWhenFullScreen(appName, pkg, 0, 0)
            }
            return
        }
        // Without the accessibility service we cannot cover one half. Going Home closes
        // split-screen, and the block screen then opens in full screen.
        if (onScreen.size > 1 && pkg in onScreen) {
            val now = System.currentTimeMillis()
            if (now - lastSentHome > 3_000) {
                lastSentHome = now
                try {
                    startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } catch (e: Exception) {
                    Log.e(TAG, "Failed to close split-screen", e)
                }
                handler.postDelayed({ launchBlockOverlay(appName, pkg) }, 700)
            }
            return
        }
        if (pkg == foregroundPkg) launchBlockOverlay(appName, pkg)
    }

    /**
     * Opens the block screen once the app is seen filling the screen twice in a row. An app that
     * is just opening into split-screen is reported as opened before its window is, and the block
     * screen would then land in the other half, on top of an app that is not blocked.
     */
    private fun blockWhenFullScreen(appName: String, pkg: String, seen: Int, checks: Int) {
        handler.postDelayed({
            checkingWindow = false
            WebsiteAccessibilityService.refresh() // also covers the app if it is in a small window
            val stillBlocked = isPolling && TimerStateManager.blockedAppName(pkg) != null
            if (stillBlocked && pkg !in WebsiteAccessibilityService.appsInSmallWindows) {
                val nowSeen = if (pkg in WebsiteAccessibilityService.appsOnScreen) seen + 1 else 0
                if (nowSeen >= 2) {
                    launchBlockOverlay(appName, pkg)
                } else if (checks < MAX_WINDOW_CHECKS) {
                    checkingWindow = true
                    blockWhenFullScreen(appName, pkg, nowSeen, checks + 1)
                } else if (ForegroundDetector.detect(this)?.first == pkg) {
                    launchBlockOverlay(appName, pkg) // its window cannot be read: block anyway
                }
            }
        }, WINDOW_CHECK_MS)
    }

    private fun launchBlockOverlay(appName: String, packageName: String) {
        try {
            val intent = Intent(this, BlockOverlayActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                putExtra("app_name", appName)
                putExtra("package_name", packageName)
            }
            startActivity(intent)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to launch block overlay", e)
        }
    }
}
