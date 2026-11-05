package cn.cwnu.campus.loginverify

import java.net.URI
import java.net.URLDecoder
import java.util.Locale

internal enum class LifeProvider { XIAODING, HAILE }
internal data class LifeDevice(val provider: LifeProvider, val id: String, val raw: String) {
    val mac: String get() = id.chunked(2).joinToString(":")
}
internal data class LifeLink(val provider: LifeProvider, val device: LifeDevice?)

internal object LifePolicy {
    const val HAILE_LOGIN = "https://h5.haier-ioc.com/#/pages/login/login"
    private val water = Regex("KLCXKJ-Water,B,([0-9a-f]{12})", RegexOption.IGNORE_CASE)
    private val washer = Regex("/barCode/([A-Za-z0-9][A-Za-z0-9_-]{3,63})")
    private fun uri(value: String?): URI? = try { URI(value ?: "") } catch (_: Exception) { null }
    fun parseCode(value: String?): LifeDevice? {
        if (value == null || value.length > 2048) return null
        val raw = value.trim()
        water.matchEntire(raw)?.let {
            val id = it.groupValues[1].uppercase(Locale.ROOT)
            if (id == "000000000000" || id == "FFFFFFFFFFFF") return null
            return LifeDevice(LifeProvider.XIAODING, id, "KLCXKJ-Water,B,$id")
        }
        val url = uri(raw) ?: return null
        val match = washer.matchEntire(url.rawPath.orEmpty()) ?: return null
        if (!url.scheme.equals("https", true) || !url.host.equals("bcw.haier.net", true) || url.rawUserInfo != null ||
            url.port !in listOf(-1, 443) || url.rawQuery != null || url.rawFragment != null ||
            raw.any { it.isWhitespace() || it == '\\' }) return null
        val id = match.groupValues[1]
        return LifeDevice(LifeProvider.HAILE, id, "https://bcw.haier.net/barCode/$id")
    }
    fun parseLink(value: String?): LifeLink? {
        if (value == null || value.length > 8192) return null
        val url = uri(value) ?: return null
        if (url.scheme != "cwnu" || url.host != "life" || url.rawUserInfo != null || url.port != -1 || url.rawFragment != null) return null
        val provider = when (url.rawPath) { "/device" -> LifeProvider.XIAODING; "/haile" -> LifeProvider.HAILE; else -> return null }
        if (url.rawQuery == null) return LifeLink(provider, null)
        val query = url.rawQuery
        if (!query.startsWith("code=") || query.contains('&') || query.contains(';')) return null
        val code = try { URLDecoder.decode(query.substring(5), "UTF-8") } catch (_: Exception) { return null }
        val device = parseCode(code) ?: return null
        return LifeLink(provider, device).takeIf { device.provider == provider }
    }
    fun allowsHaileNavigation(value: String?): Boolean = uri(value)?.let {
        it.scheme == "https" && it.host == "h5.haier-ioc.com" && it.rawUserInfo == null && it.port in listOf(-1, 443)
    } ?: false
    fun allowsHaileResource(value: String?): Boolean = uri(value)?.let {
        it.scheme == "https" && it.rawUserInfo == null && it.port in listOf(-1, 443) &&
            it.host in setOf("h5.haier-ioc.com", "yshz-user.haier-ioc.com", "static.haier-ioc.com")
    } ?: false
}
