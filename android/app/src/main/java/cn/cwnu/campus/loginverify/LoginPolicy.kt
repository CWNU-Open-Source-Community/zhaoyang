package cn.cwnu.campus.loginverify

import java.net.URI
import java.math.BigDecimal

internal object LoginPolicy {
    const val SCHOOL_ORIGIN = "https://mobile.cwnu.edu.cn"
    const val LOGIN_URL = "$SCHOOL_ORIGIN/berserker-auth/cas/login/wisedu?targetUrl=https%3A%2F%2Fmobile.cwnu.edu.cn%2Fplat%2F%3Fname%3DloginTransit"
    private val hosts = setOf("mobile.cwnu.edu.cn", "authserver.cwnu.edu.cn")

    private fun trustedUri(url: String?): URI? = try {
        URI(url ?: "").takeIf {
            it.scheme == "https" && it.host in hosts && it.rawUserInfo == null &&
                (it.port == -1 || it.port == 443)
        }
    } catch (_: Exception) { null }

    fun allowsNavigation(url: String?): Boolean = trustedUri(url) != null

    fun allowsCapture(url: String?): Boolean = trustedUri(url)?.let {
        it.host == "mobile.cwnu.edu.cn" &&
            (it.rawPath == "/plat/shouyeUser" || it.rawPath == "/plat/shouyeUser/")
    } ?: false

    fun acceptsToken(value: String): Boolean =
        value.length in 1..16_384 && value.all { it.code in 33..126 }
}

internal object BalanceRules {
    private fun add(a: Long, b: Long): Long {
        if ((b > 0 && a > Long.MAX_VALUE - b) || (b < 0 && a < Long.MIN_VALUE - b)) throw ArithmeticException()
        return a + b
    }
    fun fen(value: Any?): Long? = when (value) {
        null -> null
        else -> try {
            value.toString().trim().takeIf { it.isNotEmpty() }?.let { BigDecimal(it).longValueExact() }
        } catch (_: NumberFormatException) { null }
        catch (_: ArithmeticException) { null }
    }

    fun calculate(type: String, physical: Long?, pending: Long?, electronic: Long?): Long? = try {
        when (type) {
            "0" -> if (physical != null && pending != null && electronic != null)
                add(add(physical, pending), electronic) else null
            "1" -> electronic
            "2" -> if (physical != null && pending != null) add(physical, pending) else null
            else -> null
        }
    } catch (_: ArithmeticException) { null }
}
