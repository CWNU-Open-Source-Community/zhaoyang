package cn.cwnu.campus.loginverify

import java.io.IOException
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import org.json.JSONObject

internal class CampusFailure(val text: String, val requiresLogin: Boolean = false) : Exception(text)

internal data class CampusSnapshot(
    val name: String,
    val department: String,
    val maskedNumber: String,
    val balanceFen: Long,
    val status: String,
    val updatedAt: String,
)

/** The only native network calls are these three fixed, read-only school endpoints. */
internal class CampusApi {
    private val paths = setOf("/berserker-base/user", "/berserker-app/ykt/tsm/queryCard", "/berserker-app/frontInfo")

    suspend fun snapshot(token: String): CampusSnapshot = coroutineScope {
        require(LoginPolicy.acceptsToken(token))
        val user = async { read("/berserker-base/user", token) }
        val cards = async { read("/berserker-app/ykt/tsm/queryCard", token) }
        val config = async { read("/berserker-app/frontInfo", token) }
        normalize(user.await(), cards.await(), config.await())
    }

    private suspend fun read(path: String, token: String): JSONObject = withContext(Dispatchers.IO) {
        require(path in paths)
        currentCoroutineContext().ensureActive()
        val connection = URL("${LoginPolicy.SCHOOL_ORIGIN}$path?synAccessSource=h5").openConnection() as HttpsURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.requestMethod = "GET"
            connection.connectTimeout = 15_000
            connection.readTimeout = 15_000
            connection.useCaches = false
            connection.setRequestProperty("synjones-auth", "bearer $token")
            connection.setRequestProperty("synAccessSource", "h5")
            connection.setRequestProperty("Accept", "application/json")
            connection.setRequestProperty("Accept-Language", "zh-CN")
            connection.setRequestProperty("User-Agent", "CWNU-Login-Verification/0.1 Android")
            when (connection.responseCode) {
                401, 403 -> throw CampusFailure("学校登录已失效，请重新完成统一认证。", true)
                200 -> Unit
                in 300..399 -> throw CampusFailure("学校要求重新认证，请重新登录。", true)
                else -> throw CampusFailure("学校服务暂时不可用，请稍后重试。")
            }
            val body = connection.inputStream.use { input ->
                val output = java.io.ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                while (true) {
                    currentCoroutineContext().ensureActive()
                    val count = input.read(buffer)
                    if (count < 0) break
                    if (output.size() + count > 2 * 1024 * 1024) throw CampusFailure("学校返回的数据过大。")
                    output.write(buffer, 0, count)
                }
                output.toString("UTF-8")
            }
            val envelope = try { JSONObject(body) } catch (_: Exception) {
                throw CampusFailure("学校返回的数据格式暂不支持，请重新登录后重试。")
            }
            when (envelope.optString("code")) {
                "401", "403" -> throw CampusFailure("学校登录已失效，请重新完成统一认证。", true)
                "200" -> Unit
                else -> throw CampusFailure("学校未返回可用数据，请稍后重试。")
            }
            if (envelope.optBoolean("success", true).not()) throw CampusFailure("学校未返回可用数据。")
            envelope.optJSONObject("data") ?: throw CampusFailure("学校返回的数据格式暂不支持。")
        } catch (failure: IOException) {
            currentCoroutineContext().ensureActive()
            throw CampusFailure("无法连接学校服务，请检查网络后重试。")
        } finally { connection.disconnect() }
    }

    private fun normalize(user: JSONObject, data: JSONObject, config: JSONObject): CampusSnapshot {
        if (data.optString("retcode") != "0") throw CampusFailure("未查询到可用校园卡。")
        val cards = data.optJSONArray("card") ?: throw CampusFailure("未查询到可用校园卡。")
        val account = user.opt("cardAccount")?.takeUnless { it == JSONObject.NULL }?.toString()
        val owned = (0 until cards.length()).mapNotNull { cards.optJSONObject(it) }
        val card = owned.firstOrNull { account != null && it.optString("account") == account }
            ?: owned.singleOrNull()
            ?: throw CampusFailure("校园卡数量或归属需要进一步适配。")
        val rawConfig = config.opt("getEcardConfig")
        val wallet = try {
            when (rawConfig) {
                is JSONObject -> rawConfig
                is String -> JSONObject(rawConfig)
                else -> null
            }
        } catch (_: Exception) { null }
        val balance = BalanceRules.calculate(
            wallet?.optString("type") ?: "",
            BalanceRules.fen(card.opt("db_balance")),
            BalanceRules.fen(card.opt("unsettle_amount")),
            BalanceRules.fen(card.opt("elec_accamt")),
        ) ?: throw CampusFailure("学校金额字段或钱包配置需要进一步适配。")
        val sno = user.optString("sno").ifEmpty { card.optString("sno") }
        return CampusSnapshot(
            name = user.optString("name").ifEmpty { card.optString("name", "校园卡用户") },
            department = user.optString("departmentName").ifEmpty { user.optString("professionName") },
            maskedNumber = if (sno.length > 6) sno.take(4) + "*".repeat((sno.length - 6).coerceAtMost(8)) + sno.takeLast(2)
                else if (sno.isNotEmpty()) "身份已验证" else "",
            balanceFen = balance,
            status = when {
                card.optInt("lostflag") == 1 -> "已挂失"
                card.optInt("freezeflag") == 1 -> "已冻结"
                else -> "已连接"
            },
            updatedAt = java.time.Instant.now().toString(),
        )
    }
}
