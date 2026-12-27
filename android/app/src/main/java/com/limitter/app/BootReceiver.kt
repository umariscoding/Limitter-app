package com.limitter.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.content.ContextCompat

/**
 * Restarts the limit enforcement after the phone reboots or the app is updated.
 * Without this, nothing runs until the user opens Limitter, so blocked apps open freely.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        try {
            val app = context.applicationContext
            if (TimerStateManager.activeTimers.isEmpty()) {
                TimerStateManager.loadFromPrefs(app)
            }
            if (TimerStateManager.activeTimers.isEmpty()) {
                Log.w("LimitterBoot", "Nothing to enforce after $action")
                return
            }
            Log.w("LimitterBoot", "Restarting service after $action, timers=${TimerStateManager.activeTimers.size}")
            // No action: the service's sticky-restart branch loads the saved timers and polls.
            ContextCompat.startForegroundService(app, Intent(app, LimitterForegroundService::class.java))
        } catch (e: Exception) {
            Log.e("LimitterBoot", "Could not restart service after $action", e)
        }
    }
}
