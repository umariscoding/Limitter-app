package com.limitter.app

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Browser
import android.provider.Settings
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Works out which websites and apps are on screen, and covers the blocked ones:
 *  - a blocked website: only the page is covered, in full screen or in split-screen
 *  - a blocked app in split-screen, a floating window or picture-in-picture: its window is
 *    covered. (A blocked app in full screen gets BlockOverlayActivity from the poll loop.)
 *
 * Everything is decided from what is on screen right now, in [sync]:
 *  - no web page on screen (new tab page, tab switcher, typing an address) -> not on a site
 *  - web page + address bar showing an address                             -> on that site
 *  - web page, address bar scrolled out of view                            -> still on the last site
 *
 * sync() runs on browser events and on every poll of LimitterForegroundService. All of it
 * runs on the main thread.
 */
class WebsiteAccessibilityService : AccessibilityService() {

    companion object {
        private const val TAG = "WebsiteA11y"
        private const val MAX_NODES = 500
        private const val EVENT_DELAY_MS = 150L
        private const val MAX_FOCUS_RETAKES = 3

        /** Addresses of the pages on screen; more than one in split-screen. */
        @Volatile var urlsOnScreen: Set<String> = emptySet()
            private set
        /** Apps with a window on screen, including split-screen, floating and picture-in-picture. */
        @Volatile var appsOnScreen: Set<String> = emptySet()
            private set
        /** Apps on screen in a window smaller than the display. */
        @Volatile var appsInSmallWindows: Set<String> = emptySet()
            private set
        @Volatile var isRunning: Boolean = false
            private set

        @Volatile private var instance: WebsiteAccessibilityService? = null

        /** Re-reads the screen and shows or removes block panels to match. */
        fun refresh() { instance?.sync() }

        fun hideBlocks() { instance?.removeAll() }
    }

    private class AppWindow(val info: AccessibilityWindowInfo, val root: AccessibilityNodeInfo, val pkg: String) {
        val id = info.id
        val bounds = Rect().also { info.getBoundsInScreen(it) }
        var scan: Scan? = null
    }

    /** One area of the screen that has to be covered. */
    private class Cover(val windowId: Int, val name: String, val target: String, val pkg: String, val bounds: Rect) {
        val isWebsite = target != pkg
    }

    private class Panel(val view: View, val target: String)

    private val handler = Handler(Looper.getMainLooper())
    private val syncRunnable = Runnable { syncPending = false; sync() }
    private var syncPending = false

    // Last address seen per browser, for when the address bar is scrolled out of view.
    private val lastUrl = mutableMapOf<String, String>()
    // Page area per browser while its address bar was visible: window bounds to page bounds.
    private val lastPageBounds = mutableMapOf<String, Pair<Rect, Rect>>()

    private val panels = mutableMapOf<Int, Panel>() // by window id
    private var focusRequest: AudioFocusRequest? = null
    private var focusRetakes = 0

    override fun onServiceConnected() {
        super.onServiceConnected()
        isRunning = true
        instance = this
        Log.w(TAG, "WebsiteAccessibilityService connected")
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return
        // Browser events always matter. Other apps' events matter only while a panel is up,
        // so that it comes down as soon as the blocked window leaves the screen.
        if (!BrowserRegistry.isBrowser(event.packageName?.toString()) && panels.isEmpty()) return
        // A window moved, opened or closed while a panel is up: follow it straight away.
        if (event.eventType == AccessibilityEvent.TYPE_WINDOWS_CHANGED && panels.isNotEmpty()) {
            handler.removeCallbacks(syncRunnable)
            syncPending = false
            sync()
            return
        }
        // Pages fire many events a second; handle them in batches.
        if (syncPending) return
        syncPending = true
        handler.postDelayed(syncRunnable, EVENT_DELAY_MS)
    }

    override fun onInterrupt() {
        Log.w(TAG, "WebsiteAccessibilityService interrupted")
    }

    override fun onDestroy() {
        handler.removeCallbacks(syncRunnable)
        removeAll()
        instance = null
        isRunning = false
        urlsOnScreen = emptySet()
        appsOnScreen = emptySet()
        appsInSmallWindows = emptySet()
        Log.w(TAG, "WebsiteAccessibilityService destroyed")
        super.onDestroy()
    }

    // ---- Deciding ---------------------------------------------------------------------------

    private fun sync() {
        try {
            val appWindows = windows.filter { it.type == AccessibilityWindowInfo.TYPE_APPLICATION }
                .mapNotNull { w -> w.root?.let { r -> r.packageName?.let { AppWindow(w, r, it.toString()) } } }
            val display = Rect().also {
                @Suppress("DEPRECATION")
                (getSystemService(WINDOW_SERVICE) as WindowManager).defaultDisplay.getRectSize(it)
            }
            // An app counts as small only if none of its windows fills the display, so that a
            // menu or dialog of a full-screen app does not make it look like split-screen.
            fun fills(w: AppWindow) = w.bounds.width() >= display.width() * 0.9 && w.bounds.height() >= display.height() * 0.85
            appsOnScreen = appWindows.map { it.pkg }.toSet()
            appsInSmallWindows = appsOnScreen - appWindows.filter { fills(it) }.map { it.pkg }.toSet()

            val urls = mutableSetOf<String>()
            val covers = mutableListOf<Cover>()
            var onBlocked = false

            for ((pkg, own) in appWindows.groupBy { it.pkg }) {
                val appName = TimerStateManager.blockedAppName(pkg)
                if (appName != null) {
                    if (pkg in appsInSmallWindows) {
                        onBlocked = true
                        own.forEach { w ->
                            covers.add(Cover(w.id, appName, pkg, pkg, withHairline(w.bounds)))
                        }
                    }
                    continue
                }
                if (!BrowserRegistry.isBrowser(pkg)) continue
                own.forEach { it.scan = scan(it.root, pkg) }
                val pages = own.filter { it.scan?.web != null }
                if (pages.isEmpty() || own.any { it.scan?.editing == true }) {
                    // New tab page, tab switcher, menu screen, or typing an address.
                    lastUrl.remove(pkg)
                    continue
                }
                for (w in pages) {
                    val page = readPage(w) ?: continue
                    urls.add(page.first)
                    val domain = TimerStateManager.blockedWebsiteFor(page.first) ?: continue
                    onBlocked = true
                    // Let the browser's own menu be used: it opens underneath the panel otherwise.
                    val menuOpen = own.any { it.id != w.id && it.scan?.web == null && Rect.intersects(it.bounds, page.second) }
                    // In split-screen the keyboard can push the address bar off the screen, which
                    // leaves only the page area visible.
                    val area = if (fills(w)) page.second else withHairline(page.second)
                    if (!menuOpen) covers.add(Cover(w.id, domain, domain, pkg, area))
                }
            }
            urlsOnScreen = urls

            // The accessibility window type (used only without the overlay permission) sits above
            // the notification shade, so there an app window must have the focus.
            val hidden = !useAppOverlay() && appWindows.none { it.info.isFocused }
            show(if (hidden) emptyList() else covers)
            if (onBlocked) holdAudioFocus() else releaseAudioFocus()
        } catch (e: Exception) {
            Log.e(TAG, "sync failed", e)
        }
    }

    /**
     * Leaves a hairline uncovered: Android stops reporting an unfocused window that is completely
     * covered, and we would lose track of it. It runs down the side, because the system bars
     * cover the top and bottom edges.
     */
    private fun withHairline(area: Rect) = Rect(area).apply { right -= 2 }

    /** Takes all panels down and lets other apps play sound again. */
    private fun removeAll() {
        show(emptyList())
        releaseAudioFocus()
    }

    // ---- Reading the screen -----------------------------------------------------------------

    private class Scan {
        var web: Rect? = null
        var addressBar: AccessibilityNodeInfo? = null
        var editing = false
        var looseAddress: String? = null
    }

    /** Address and page area of a browser window that is showing a web page. */
    private fun readPage(w: AppWindow): Pair<String, Rect>? {
        val scan = w.scan ?: return null
        val web = scan.web ?: return null
        val bar = scan.addressBar
        if (bar != null) {
            val url = WebsiteDomainMatcher.addressFrom(bar.text) ?: WebsiteDomainMatcher.addressFrom(bar.contentDescription)
            if (url == null) {
                lastUrl.remove(w.pkg)
                return null
            }
            lastUrl[w.pkg] = url
            lastPageBounds[w.pkg] = Pair(w.bounds, Rect(web))
            return Pair(url, web)
        }
        val url = scan.looseAddress ?: lastUrl[w.pkg] ?: return null
        // Leave the address bar's strip free, so swiping down there brings it back.
        // The keyboard moves split-screen windows without resizing them.
        val known = lastPageBounds[w.pkg]
            ?.takeIf { it.first.width() == w.bounds.width() && it.first.height() == w.bounds.height() }
            ?.let { (window, page) -> Rect(page).apply { offset(w.bounds.left - window.left, w.bounds.top - window.top) } }
        val area = if (known != null) Rect(web).apply { intersect(known) }
            else Rect(web.left, web.top + dp(56), web.right, web.bottom)
        return Pair(url, area)
    }

    /** Walks the browser's own controls. Never goes inside the web page. */
    private fun scan(root: AccessibilityNodeInfo, pkg: String): Scan {
        val result = Scan()
        val queue = ArrayDeque<AccessibilityNodeInfo>().apply { add(root) }
        var seen = 0
        while (queue.isNotEmpty() && seen++ < MAX_NODES) {
            val node = queue.removeFirst()
            if (node.className == "android.webkit.WebView") {
                // Not checking isVisibleToUser: Android reports a page covered by our panel as hidden.
                val r = Rect().also { node.getBoundsInScreen(it) }
                val best = result.web
                if (!r.isEmpty && (best == null || r.width() * r.height() > best.width() * best.height())) result.web = r
                continue
            }
            val id = node.viewIdResourceName?.substringAfterLast('/')
            if (id != null && node.isVisibleToUser) {
                if (BrowserRegistry.isAddressBar(pkg, id)) {
                    if (node.isFocused) result.editing = true
                    result.addressBar = node
                } else if (BrowserRegistry.isAddressEditor(pkg, id)) {
                    result.editing = true
                }
            }
            // Safety net for a browser whose address-bar id has changed.
            if (result.looseAddress == null && node.isEditable && !node.isFocused && node.isVisibleToUser) {
                result.looseAddress = WebsiteDomainMatcher.addressFrom(node.text)
            }
            for (i in 0 until node.childCount) node.getChild(i)?.let { queue.add(it) }
        }
        return result
    }

    // ---- Block panel ------------------------------------------------------------------------

    private fun useAppOverlay() =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && Settings.canDrawOverlays(this)

    private fun show(covers: List<Cover>) {
        val wm = getSystemService(WINDOW_SERVICE) as WindowManager
        val wanted = covers.filter { it.bounds.width() > 0 && it.bounds.height() > 0 }.associateBy { it.windowId }
        for ((id, panel) in panels.toMap()) {
            if (wanted[id]?.target == panel.target) continue
            panels.remove(id)
            try { wm.removeViewImmediate(panel.view) } catch (e: Exception) { Log.e(TAG, "remove panel failed", e) }
            Log.w(TAG, "Panel removed for ${panel.target}")
        }
        for ((id, cover) in wanted) {
            val params = layoutFor(cover.bounds)
            val existing = panels[id]
            if (existing != null) {
                val p = existing.view.layoutParams as WindowManager.LayoutParams
                if (p.x != params.x || p.y != params.y || p.width != params.width || p.height != params.height) {
                    fit(existing.view, cover.bounds)
                    wm.updateViewLayout(existing.view, params)
                }
                continue
            }
            val view = buildPanel(cover)
            fit(view, cover.bounds)
            wm.addView(view, params)
            panels[id] = Panel(view, cover.target)
            Log.w(TAG, "Panel shown for ${cover.target} at ${cover.bounds}")
        }
    }

    private fun layoutFor(bounds: Rect) = WindowManager.LayoutParams(
        bounds.width(),
        bounds.height(),
        // The normal overlay type sits below the notification shade and the keyboard.
        if (useAppOverlay()) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        else WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
        // Not focusable: Back and typing keep going to the browser.
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
            WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
        PixelFormat.OPAQUE
    ).apply {
        gravity = Gravity.TOP or Gravity.START
        x = bounds.left
        y = bounds.top
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        title = "LimitterPageBlock"
    }

    /** Drops the less important parts when the covered area is small. */
    private fun fit(view: View, bounds: Rect) {
        val panel = view as LinearLayout
        val height = bounds.height()
        panel.getChildAt(1).visibility = if (height >= dp(280)) View.VISIBLE else View.GONE
        for (i in 2 until panel.childCount) {
            panel.getChildAt(i).visibility = if (height >= dp(200) && bounds.width() >= dp(200)) View.VISIBLE else View.GONE
        }
    }

    // A video on the blocked page must not keep playing behind the panel. Taking audio focus
    // makes the browser pause it. Retaken a few times because a page may start playing late.
    private fun holdAudioFocus() {
        if (focusRequest != null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        focusRetakes = 0
        val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(
                AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE).build()
            )
            .setOnAudioFocusChangeListener({ change ->
                val current = focusRequest
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && change < 0 && current != null && focusRetakes++ < MAX_FOCUS_RETAKES) {
                    audioManager().requestAudioFocus(current)
                }
            }, handler)
            .build()
        focusRequest = request
        audioManager().requestAudioFocus(request)
    }

    private fun releaseAudioFocus() {
        val request = focusRequest ?: return
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        focusRequest = null
        audioManager().abandonAudioFocusRequest(request)
    }

    private fun audioManager() = getSystemService(AUDIO_SERVICE) as AudioManager

    private fun buildPanel(cover: Cover): View {
        fun label(value: String, size: Float, color: String, bold: Boolean) = TextView(this).apply {
            text = value
            setTextColor(Color.parseColor(color))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
            if (bold) typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }
        fun button(value: String, fill: String, onClick: () -> Unit) = label(value, 16f, "#FFFFFF", true).apply {
            setPadding(dp(28), dp(12), dp(28), dp(12))
            background = GradientDrawable().apply {
                cornerRadius = dp(24).toFloat()
                setColor(Color.parseColor(fill))
                setStroke(dp(1), Color.parseColor("#059669"))
            }
            setOnClickListener { onClick() }
        }
        fun row(top: Int) = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(top) }

        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(28), dp(16), dp(28), dp(16))
            setBackgroundColor(Color.parseColor("#064e3b"))
            isClickable = true // swallow touches so the blocked page cannot be used underneath
            addView(label("${cover.name} is blocked", 22f, "#FFFFFF", true), row(0))
            if (cover.isWebsite) {
                addView(label("You've reached today's limit for this website. Other websites and tabs still work.", 15f, "#A7F3D0", false), row(12))
                addView(button("Leave this site", "#059669") { leaveSite(cover.pkg) }, row(20))
            } else {
                addView(label("You've reached today's limit for this app.", 15f, "#A7F3D0", false), row(12))
                addView(button("Go home", "#059669") { performGlobalAction(GLOBAL_ACTION_HOME) }, row(20))
            }
            addView(button("Use override", "#064e3b") { openOverride(cover.target, cover.name) }, row(12))
        }
    }

    /** Opens a neutral page in the same browser, reusing the tab from the last time. */
    private fun leaveSite(pkg: String) {
        open(Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com")).apply {
            setPackage(pkg)
            putExtra(Browser.EXTRA_APPLICATION_ID, packageName)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        })
    }

    private fun openOverride(target: String, name: String) {
        val link = Uri.parse("limitter://override?package=${Uri.encode(target)}&appName=${Uri.encode(name)}")
        open(Intent(Intent.ACTION_VIEW, link).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        })
    }

    private fun open(intent: Intent) {
        try {
            startActivity(intent)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to open ${intent.data}", e)
        }
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics).toInt()
}
