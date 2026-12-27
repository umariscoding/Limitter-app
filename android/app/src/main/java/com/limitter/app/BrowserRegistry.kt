package com.limitter.app

/**
 * The single list of browsers Limitter can read a website address from.
 *
 * To support a new browser, or to fix one after the browser changes its layout, add or edit
 * ONE line in [BROWSERS]: the app package name and the id name(s) of its address bar.
 * Nothing else in the app needs to change.
 *
 * Find a browser's address-bar id with:  adb shell uiautomator dump  (look for the
 * resource-id of the address field), or Android Studio's Layout Inspector.
 *
 * The id is written WITHOUT the package prefix: "url_bar" means "<package>:id/url_bar".
 * The address may be in the element's text or its content description; both are read.
 */
object BrowserRegistry {

    data class Browser(
        val packageName: String,
        /** Address bar while a page is showing. List older names too; any match counts. */
        val urlBarIds: List<String>,
        /** Text field shown while typing an address, if the browser uses a separate one. */
        val editorIds: List<String> = emptyList(),
    )

    private val CHROMIUM = listOf("url_bar")

    // Checked on Firefox 162: the address is in the content description of ADDRESSBAR_URL_BOX.
    // The other two names are from older versions.
    private val FIREFOX = listOf("ADDRESSBAR_URL_BOX", "mozac_browser_toolbar_url_view", "url_bar_title")
    private val FIREFOX_EDITOR = listOf("ADDRESSBAR_SEARCH_BOX", "mozac_browser_toolbar_edit_url_view")

    private val BROWSERS = listOf(
        // Chrome and Chromium-based browsers
        Browser("com.android.chrome", CHROMIUM),
        Browser("com.chrome.beta", CHROMIUM),
        Browser("com.chrome.dev", CHROMIUM),
        Browser("com.chrome.canary", CHROMIUM),
        Browser("com.brave.browser", CHROMIUM),
        Browser("com.microsoft.emmx", CHROMIUM),
        Browser("com.vivaldi.browser", CHROMIUM),
        Browser("com.kiwibrowser.browser", CHROMIUM), // not yet verified on a device
        // Firefox
        Browser("org.mozilla.firefox", FIREFOX, FIREFOX_EDITOR),
        Browser("org.mozilla.firefox_beta", FIREFOX, FIREFOX_EDITOR),
        // Opera
        Browser("com.opera.browser", listOf("url_field")),
        Browser("com.opera.mini.native", listOf("url_field")),
        // Samsung Internet
        Browser("com.samsung.android.app.sbrowser", listOf("location_bar_edit_text")),
        Browser("com.sec.android.app.sbrowser", listOf("location_bar_edit_text")),
        // DuckDuckGo
        Browser("com.duckduckgo.mobile.android", listOf("omnibarTextInput")),
    )

    private val byPackage: Map<String, Browser> = BROWSERS.associateBy { it.packageName }

    fun isBrowser(packageName: String?): Boolean = packageName != null && byPackage.containsKey(packageName)

    fun isAddressBar(packageName: String, id: String): Boolean =
        byPackage[packageName]?.urlBarIds?.contains(id) == true

    fun isAddressEditor(packageName: String, id: String): Boolean =
        byPackage[packageName]?.editorIds?.contains(id) == true
}
