package com.limitter.app

import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.os.Build
import android.util.Base64
import java.io.ByteArrayOutputStream

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableNativeArray
import com.facebook.react.bridge.WritableNativeMap

class AppListModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "AppListModule"

    @ReactMethod
    fun getInstalledApps(promise: Promise) {
        try {
            val pm = reactContext.packageManager
            val mainIntent = Intent(Intent.ACTION_MAIN, null).apply {
                addCategory(Intent.CATEGORY_LAUNCHER)
            }
            val resolveInfos = pm.queryIntentActivities(mainIntent, 0)

            val seen = mutableSetOf<String>()
            val result = WritableNativeArray()

            for (info in resolveInfos) {
                val packageName = info.activityInfo?.packageName ?: continue

                // Skip duplicates and our own app
                if (seen.contains(packageName)) continue
                if (packageName == reactContext.packageName) continue
                seen.add(packageName)

                val appName = try {
                    info.loadLabel(pm)?.toString() ?: packageName
                } catch (_: Exception) {
                    packageName
                }

                val map = WritableNativeMap()
                map.putString("packageName", packageName)
                map.putString("appName", appName)
                map.putBoolean("isGame", isGame(info.activityInfo?.applicationInfo))

                result.pushMap(map)
            }

            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("APP_LIST_ERROR", e.message, e)
        }
    }

    // What the app's own developer declared; older games only set the flag.
    @Suppress("DEPRECATION")
    private fun isGame(app: ApplicationInfo?): Boolean {
        if (app == null) return false
        if (app.flags and ApplicationInfo.FLAG_IS_GAME != 0) return true
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && app.category == ApplicationInfo.CATEGORY_GAME
    }

    // Icons are fetched one app at a time (and cached in JS) instead of being
    // encoded for every installed app on each list call, which made the bridge
    // payload several MB and stalled startup.
    @ReactMethod
    fun getAppIcon(packageName: String, promise: Promise) {
        try {
            val drawable = reactContext.packageManager.getApplicationIcon(packageName)
            promise.resolve(drawableToBase64(drawable))
        } catch (e: Exception) {
            promise.resolve(null)
        } catch (e: OutOfMemoryError) {
            promise.resolve(null)
        }
    }

    private fun drawableToBase64(drawable: Drawable): String? {
        return try {
            val bitmap = drawableToBitmap(drawable, 40)
            val stream = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.PNG, 80, stream)
            val bytes = stream.toByteArray()
            "data:image/png;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
        } catch (_: Exception) {
            null
        } catch (_: OutOfMemoryError) {
            null
        }
    }

    private fun drawableToBitmap(drawable: Drawable, sizeDp: Int): Bitmap {
        val density = reactContext.resources.displayMetrics.density
        val sizePx = maxOf(1, (sizeDp * density).toInt())

        if (drawable is BitmapDrawable && drawable.bitmap != null) {
            return Bitmap.createScaledBitmap(drawable.bitmap, sizePx, sizePx, true)
        }

        val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        drawable.setBounds(0, 0, canvas.width, canvas.height)
        drawable.draw(canvas)
        return bitmap
    }
}
