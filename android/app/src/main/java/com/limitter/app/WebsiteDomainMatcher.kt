package com.limitter.app

object WebsiteDomainMatcher {

    // The list of supported browsers lives in BrowserRegistry (one place to edit).
    fun isBrowser(packageName: String): Boolean = BrowserRegistry.isBrowser(packageName)

    private val ADDRESS = Regex(
        "^([a-z][a-z0-9+.-]*://)?[\\p{L}\\p{N}_-]+(\\.[\\p{L}\\p{N}_-]+)+(:\\d+)?([/?#].*)?$",
        RegexOption.IGNORE_CASE
    )

    /**
     * The web address shown by an address bar, or null for a hint or search words.
     * Handles a bare address ("m.youtube.com") and Firefox's spoken form
     * ("m.youtube.com. Search or enter address").
     */
    fun addressFrom(shown: CharSequence?): String? {
        val text = shown?.filterNot { Character.getType(it) == Character.FORMAT.toInt() }?.toString()?.trim() ?: return null
        val candidate = text.substringBefore(". ").trim()
        return if (ADDRESS.matches(candidate)) candidate else null
    }

    fun extractDomain(url: String): String? {
        var cleaned = url.trim().lowercase()
        if (cleaned.isEmpty()) return null

        // Strip protocol
        val protocolEnd = cleaned.indexOf("://")
        if (protocolEnd >= 0) {
            cleaned = cleaned.substring(protocolEnd + 3)
        }

        // Strip www.
        if (cleaned.startsWith("www.")) {
            cleaned = cleaned.substring(4)
        }

        // Strip path, query and fragment
        val slashIndex = cleaned.indexOfAny(charArrayOf('/', '?', '#'))
        if (slashIndex >= 0) {
            cleaned = cleaned.substring(0, slashIndex)
        }

        // Strip port
        val colonIndex = cleaned.indexOf(':')
        if (colonIndex >= 0) {
            cleaned = cleaned.substring(0, colonIndex)
        }

        return if (cleaned.isNotEmpty() && cleaned.contains('.')) cleaned else null
    }

    fun matchesDomain(currentUrl: String, targetDomain: String): Boolean {
        val current = extractDomain(currentUrl) ?: return false
        val target = extractDomain(targetDomain) ?: return false
        return current == target || current.endsWith(".$target")
    }
}
