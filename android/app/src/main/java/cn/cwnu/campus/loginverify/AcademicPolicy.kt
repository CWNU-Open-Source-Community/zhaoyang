package cn.cwnu.campus.loginverify

import java.net.URI

/** Academic login has its own policy; the campus card policy remains narrower. */
internal object AcademicPolicy {
    const val PORTAL_URL = "https://www.cwnu.edu.cn/"
    const val VPN_ENTRY = "https://webvpn.cwnu.edu.cn/https/513935263772404239354537256e6837646bb81f707253b998243222fed1896e02"
    // Observed official WebVPN mapping for jwxt, not an arbitrary proxy destination.
    const val VPN_ACADEMIC = "/https/513935263772404239354537256e68376b74a107323f47a0837f7923ef8ac463/"
    private const val TABLE = "/student/for-std/course-table"

    private fun trusted(url: String?): URI? = try {
        URI(url ?: "").takeIf {
            it.scheme == "https" && it.rawUserInfo == null && (it.port == -1 || it.port == 443) &&
                (it.host == "cwnu.edu.cn" || it.host?.endsWith(".cwnu.edu.cn") == true)
        }
    } catch (_: Exception) { null }

    fun allowsNavigation(url: String?): Boolean = trusted(url) != null

    fun allowsCapture(url: String?): Boolean = trusted(url)?.let {
        val path = it.rawPath
        when (it.host) {
            "jwxt.cwnu.edu.cn" -> path == TABLE || path == "$TABLE/"
            "webvpn.cwnu.edu.cn" -> path == VPN_ACADEMIC.dropLast(1) + TABLE || path == VPN_ACADEMIC.dropLast(1) + TABLE + "/"
            else -> false
        }
    } ?: false
}
