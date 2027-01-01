package com.limitter.app

import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.ReadableType
import com.facebook.react.bridge.WritableNativeArray
import com.facebook.react.bridge.WritableNativeMap

class LimitterModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "LimitterModule"

    override fun getConstants(): MutableMap<String, Any> =
        hashMapOf("appVersion" to BuildConfig.VERSION_NAME, "manufacturer" to Build.MANUFACTURER)

    /**
     * Null-safe string read: ReadableMap.getString throws if the JS value is a number (or any
     * other non-string type), which previously rejected the whole command.
     */
    private fun ReadableMap.safeString(key: String): String? {
        return try {
            if (!hasKey(key) || isNull(key)) return null
            when (getType(key)) {
                ReadableType.String -> getString(key)
                ReadableType.Number -> {
                    val d = getDouble(key)
                    if (d == Math.floor(d) && !d.isInfinite()) d.toLong().toString() else d.toString()
                }
                ReadableType.Boolean -> getBoolean(key).toString()
                else -> null
            }
        } catch (_: Exception) {
            null
        }
    }

    @ReactMethod
    fun checkPermissions(promise: Promise) {
        try {
            val map = WritableNativeMap()
            map.putBoolean("usage", PermissionChecker.hasUsageStats(reactContext))
            map.putBoolean("overlay", PermissionChecker.hasOverlay(reactContext))
            map.putBoolean("batteryOptimized", PermissionChecker.isBatteryOptimized(reactContext))
            map.putBoolean("accessibility", PermissionChecker.hasAccessibility(reactContext))
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("PERMISSION_CHECK_ERROR", e.message, e)
        }
    }

    private fun openSystemSettings(action: String, data: Uri? = null, promise: Promise) {
        try {
            val intent = Intent(action)
            if (data != null) intent.data = data
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            reactContext.startActivity(intent)
            promise.resolve(null)
        } catch (e: Exception) {
            promise.reject("OPEN_SETTINGS_ERROR", e.message, e)
        }
    }

    // Tries each intent in order and stops at the first that opens. Settings
    // screens differ by Android version and phone maker, so every direct
    // (per-app) attempt falls back to the general screen rather than failing.
    private fun startFirst(promise: Promise, vararg intents: Intent) {
        for (intent in intents) {
            try {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                reactContext.startActivity(intent)
                promise.resolve(null)
                return
            } catch (e: Exception) {
                Log.w("LimitterModule", "Settings intent ${intent.action} failed: ${e.message}")
            }
        }
        openSystemSettings(Settings.ACTION_SETTINGS, null, promise)
    }

    @ReactMethod
    fun openUsageAccessSettings(promise: Promise) {
        // With the package in the data URI, Settings opens Limitter's own
        // "App usage data" page (one switch) instead of the list of all apps.
        val pkg = Uri.parse("package:${reactContext.packageName}")
        startFirst(
            promise,
            Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, pkg),
            Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS),
        )
    }

    @ReactMethod
    fun openOverlaySettings(promise: Promise) {
        // Android 11 and later ignore the package here and always show the full
        // app list (the per-app overlay action is reserved for system apps and
        // throws a SecurityException for us), so the user picks Limitter there.
        val pkg = Uri.parse("package:${reactContext.packageName}")
        startFirst(
            promise,
            Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkg),
            Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION),
        )
    }

    @ReactMethod
    fun requestBatteryOptimizationExemption(promise: Promise) {
        openSystemSettings(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${reactContext.packageName}"), promise)
    }

    // Phone makers keep their "auto start" list on a screen of their own. Android has no
    // standard way to open it, so fall back to the app's info page.
    @ReactMethod
    fun openAutostartSettings(promise: Promise) {
        val screens = listOf(
            "com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity",
            "com.coloros.safecenter" to "com.coloros.safecenter.startupapp.StartupAppListActivity",
            "com.coloros.safecenter" to "com.coloros.safecenter.permission.startup.StartupAppListActivity",
            "com.oppo.safe" to "com.oppo.safe.permission.startup.StartupAppListActivity",
            "com.vivo.permissionmanager" to "com.vivo.permissionmanager.activity.BgStartUpManagerActivity",
            "com.iqoo.secure" to "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager",
            "com.huawei.systemmanager" to "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
            "com.hihonor.systemmanager" to "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
        ).map { (pkg, screen) -> Intent().setComponent(ComponentName(pkg, screen)) }
        val appInfo = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${reactContext.packageName}"))
        startFirst(promise, *screens.toTypedArray(), appInfo)
    }

    @ReactMethod
    fun openApplicationDetailsSettings(promise: Promise) {
        openSystemSettings(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${reactContext.packageName}"), promise)
    }

    @ReactMethod
    fun sendCommand(command: String, params: ReadableMap?, promise: Promise) {
        try {
            if (params == null) {
                promise.resolve("OK")
                return
            }
            if (!PermissionChecker.hasUsageStats(reactContext)) {
                promise.resolve("PERMISSION_USAGE_REQUIRED")
                return
            }
            if (!PermissionChecker.hasOverlay(reactContext)) {
                promise.resolve("PERMISSION_OVERLAY_REQUIRED")
                return
            }

            when (command) {
                "START_TIMERS" -> {
                    val appsArray = params.getArray("apps") ?: run {
                        promise.resolve("OK")
                        return
                    }

                    val jsonArray = JSONArray()
                    for (i in 0 until appsArray.size()) {
                        val app = appsArray.getMap(i) ?: continue
                        val obj = JSONObject()
                        obj.put("package", app.safeString("package") ?: "")
                        obj.put("appName", app.safeString("appName") ?: "")
                        obj.put("duration", app.safeString("duration") ?: "0")
                        obj.put("usedSeconds", app.safeString("usedSeconds") ?: "0")
                        jsonArray.put(obj)
                    }

                    val intent = Intent(reactContext, LimitterForegroundService::class.java).apply {
                        action = LimitterForegroundService.ACTION_START_TIMERS
                        putExtra(LimitterForegroundService.EXTRA_APPS_JSON, jsonArray.toString())
                    }
                    ContextCompat.startForegroundService(reactContext, intent)
                    promise.resolve("OK")
                }
                "START_WEBSITE_TIMERS" -> {
                    val websitesArray = params.getArray("websites") ?: run {
                        promise.resolve("OK")
                        return
                    }

                    val jsonArray = JSONArray()
                    for (i in 0 until websitesArray.size()) {
                        val site = websitesArray.getMap(i) ?: continue
                        val obj = JSONObject()
                        obj.put("domain", site.safeString("domain") ?: "")
                        obj.put("duration", site.safeString("duration") ?: "0")
                        obj.put("usedSeconds", site.safeString("usedSeconds") ?: "0")
                        jsonArray.put(obj)
                    }

                    val intent = Intent(reactContext, LimitterForegroundService::class.java).apply {
                        action = LimitterForegroundService.ACTION_START_WEBSITE_TIMERS
                        putExtra(LimitterForegroundService.EXTRA_WEBSITES_JSON, jsonArray.toString())
                    }
                    ContextCompat.startForegroundService(reactContext, intent)
                    promise.resolve("OK")
                }
                "BLOCK_APP" -> {
                    val pkg = params.safeString("package") ?: ""
                    if (pkg.isNotEmpty()) {
                        TimerStateManager.markBlocked(pkg)
                        // Also flip timer.status to "blocked" so the poll loop catches it.
                        // markBlocked only updates blockedPackages (a dead set); the actual
                        // blocking decision in pollForegroundApp reads timer.status.
                        val timer = TimerStateManager.activeTimers[pkg]
                        if (timer != null && timer.status != "blocked") {
                            TimerStateManager.activeTimers[pkg] = timer.copy(
                                usedSeconds = timer.durationSeconds,
                                status = "blocked",
                                lastActiveTimestamp = 0
                            )
                        }
                    }
                    promise.resolve("OK")
                }
                "UNBLOCK_APP" -> {
                    val pkg = params.safeString("package") ?: ""
                    if (pkg.isNotEmpty()) {
                        TimerStateManager.blockedPackages.remove(pkg)
                        val timer = TimerStateManager.activeTimers[pkg]
                        if (timer != null && timer.status == "blocked") {
                            TimerStateManager.activeTimers[pkg] = timer.copy(
                                usedSeconds = 0,
                                status = "waiting",
                                lastActiveTimestamp = 0
                            )
                            TimerStateManager.persistToPrefs(reactContext)
                        }
                    }
                    promise.resolve("OK")
                }
                "PRUNE_TIMERS" -> {
                    // keys = every target that still has a limit. Anything else (including a
                    // blocked app whose limit was deleted) is dropped from the native state.
                    val keysArray = params.getArray("keys")
                    val keep = HashSet<String>()
                    if (keysArray != null) {
                        for (i in 0 until keysArray.size()) {
                            keysArray.getString(i)?.let { keep.add(it.lowercase()) }
                        }
                    }
                    TimerStateManager.pruneTo(keep)
                    TimerStateManager.persistToPrefs(reactContext)
                    promise.resolve("OK")
                }
                "STOP" -> {
                    val intent = Intent(reactContext, LimitterForegroundService::class.java).apply {
                        action = LimitterForegroundService.ACTION_STOP
                        putExtra(LimitterForegroundService.EXTRA_KEEP_BLOCKED, params.safeString("keepBlocked") == "true")
                    }
                    try {
                        reactContext.startService(intent)
                    } catch (e: Exception) {
                        // IllegalStateException when the app is in the background: the service is
                        // not running anyway, so just clear the in-memory/persisted state.
                        Log.w("LimitterModule", "STOP startService failed, clearing state directly", e)
                        if (params.safeString("keepBlocked") == "true") TimerStateManager.clearUnblocked() else TimerStateManager.clearAll()
                        TimerStateManager.persistToPrefs(reactContext)
                    }
                    promise.resolve("OK")
                }
                else -> promise.resolve("OK")
            }
        } catch (e: Exception) {
            Log.e("LimitterModule", "sendCommand error", e)
            promise.reject("SEND_COMMAND_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun startClockTimer(params: ReadableMap, promise: Promise) {
        try {
            val appsArray = params.getArray("apps") ?: run {
                promise.resolve("OK")
                return
            }

            val jsonArray = JSONArray()
            for (i in 0 until appsArray.size()) {
                val app = appsArray.getMap(i) ?: continue
                val hour = app.getInt("hour")
                val minute = app.getInt("minute")

                val now = java.util.Calendar.getInstance()
                val target = java.util.Calendar.getInstance().apply {
                    set(java.util.Calendar.HOUR_OF_DAY, hour)
                    set(java.util.Calendar.MINUTE, minute)
                    set(java.util.Calendar.SECOND, 0)
                }
                if (target.timeInMillis <= now.timeInMillis) {
                    target.add(java.util.Calendar.DAY_OF_MONTH, 1)
                }
                val durationSeconds = ((target.timeInMillis - now.timeInMillis) / 1000).toInt()

                val obj = JSONObject()
                obj.put("package", app.safeString("package") ?: "")
                obj.put("appName", app.safeString("appName") ?: "")
                obj.put("duration", durationSeconds.toString())
                obj.put("clockHour", hour)
                obj.put("clockMinute", minute)
                jsonArray.put(obj)
            }

            val intent = Intent(reactContext, LimitterForegroundService::class.java).apply {
                action = LimitterForegroundService.ACTION_START_TIMERS
                putExtra(LimitterForegroundService.EXTRA_APPS_JSON, jsonArray.toString())
            }
            ContextCompat.startForegroundService(reactContext, intent)
            promise.resolve("OK")
        } catch (e: Exception) {
            promise.reject("CLOCK_TIMER_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun openAccessibilitySettings(promise: Promise) {
        openSystemSettings(Settings.ACTION_ACCESSIBILITY_SETTINGS, null, promise)
    }

    @ReactMethod
    fun startWebsiteTimer(params: ReadableMap, promise: Promise) {
        try {
            if (!PermissionChecker.hasOverlay(reactContext)) {
                promise.resolve("PERMISSION_OVERLAY_REQUIRED")
                return
            }
            if (!PermissionChecker.hasAccessibility(reactContext)) {
                promise.resolve("PERMISSION_ACCESSIBILITY_REQUIRED")
                return
            }

            val websiteUrl = params.safeString("websiteUrl") ?: ""
            val domain = WebsiteDomainMatcher.extractDomain(websiteUrl)
            if (domain.isNullOrEmpty()) {
                promise.resolve("INVALID_URL")
                return
            }

            val durationSeconds: Int
            var clockH = -1
            var clockM = -1
            if (params.hasKey("blockAtTimestampMs")) {
                val targetMs = params.getDouble("blockAtTimestampMs").toLong()
                val nowMs = System.currentTimeMillis()
                durationSeconds = if (targetMs > nowMs) ((targetMs - nowMs) / 1000).toInt() else 0
                val targetCal = java.util.Calendar.getInstance().apply { timeInMillis = targetMs }
                clockH = targetCal.get(java.util.Calendar.HOUR_OF_DAY)
                clockM = targetCal.get(java.util.Calendar.MINUTE)
            } else {
                durationSeconds = params.getInt("durationSeconds")
            }

            if (durationSeconds <= 0) {
                promise.resolve("INVALID_DURATION")
                return
            }

            val jsonArray = JSONArray()
            val obj = JSONObject()
            obj.put("domain", domain)
            obj.put("duration", durationSeconds.toString())
            if (clockH >= 0) {
                obj.put("clockHour", clockH)
                obj.put("clockMinute", clockM)
            }
            jsonArray.put(obj)

            val intent = Intent(reactContext, LimitterForegroundService::class.java).apply {
                action = LimitterForegroundService.ACTION_START_WEBSITE_TIMERS
                putExtra(LimitterForegroundService.EXTRA_WEBSITES_JSON, jsonArray.toString())
            }
            ContextCompat.startForegroundService(reactContext, intent)
            promise.resolve("OK")
        } catch (e: Exception) {
            promise.reject("WEBSITE_TIMER_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getActiveTimers(promise: Promise) {
        try {
            // Do NOT gate on LimitterForegroundService.isRunning(). The service can be killed
            // by Android (memory / battery optimization) while the JS process stays alive, and
            // TimerStateManager.activeTimers is a process-wide singleton that still holds the
            // correct blocked/active state. If the whole process was restarted and the service
            // hasn't been re-created yet, lazy-restore from SharedPreferences so the dashboard
            // refresh reflects the persisted state.
            if (TimerStateManager.activeTimers.isEmpty()) {
                TimerStateManager.loadFromPrefs(reactContext)
            }

            val now = System.currentTimeMillis()
            val result = WritableNativeArray()
            for ((pkg, timer) in TimerStateManager.activeTimers) {
                val map = WritableNativeMap()
                map.putString("package", pkg)
                map.putString("name", timer.appName)
                // Factor in the currently-running session so remainingSeconds reflects
                // real-time usage. Matches the math used by NotificationHelper.
                val liveSessionSeconds = if (timer.status == "active" && timer.lastActiveTimestamp > 0) {
                    maxOf(0, ((now - timer.lastActiveTimestamp) / 1000).toInt())
                } else {
                    0
                }
                val remaining = maxOf(0, timer.durationSeconds - timer.usedSeconds - liveSessionSeconds)
                map.putInt("remainingSeconds", remaining)
                map.putInt("liveTimerUsageBudgetSeconds", timer.durationSeconds)
                map.putString("status", timer.status)
                result.pushMap(map)
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.resolve(WritableNativeArray())
        }
    }

    @ReactMethod
    fun getWebsiteBlockerStatus(promise: Promise) {
        try {
            val overlay = PermissionChecker.hasOverlay(reactContext)
            val accessibility = PermissionChecker.hasAccessibility(reactContext)
            val map = WritableNativeMap()
            map.putBoolean("overlayEnabled", overlay)
            map.putBoolean("accessibilityEnabled", accessibility)
            map.putBoolean("ready", overlay && accessibility)
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("WEBSITE_BLOCKER_STATUS_ERROR", e.message, e)
        }
    }
}
