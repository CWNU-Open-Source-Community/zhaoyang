package cn.cwnu.campus.loginverify

import java.net.URI
import org.json.JSONObject

/** A single packaged document can call a finite set of app operations. */
internal object NativeBridgePolicy {
    const val ORIGIN = "https://appassets.androidplatform.net"
    const val ENTRY = "$ORIGIN/assets/web/index.html"
    private val methods = setOf("getState", "openCampusLogin", "refreshCampus", "disconnectCampus",
        "openTimetableImport", "openLearningSync", "clearTimetable", "clearLearning",
        "openLife", "openHaile", "openLearningTask", "openExternal", "getNoticeSources", "getNotices",
        "openCampusCode", "openCampusTransactions", "openCampusElectricity", "openCampusService")
    val services = mapOf("wallet" to "card-recharge", "shield" to "card-lost", "library" to "Library",
        "electricity" to "elec", "registration" to "pay", "lab" to "Laboratory")

    private fun uri(value: String?): URI? = try { URI(value.orEmpty()) } catch (_: Exception) { null }
    fun isOrigin(value: String?): Boolean = uri(value)?.let {
        it.scheme == "https" && it.host == "appassets.androidplatform.net" && it.rawUserInfo == null &&
            (it.port == -1 || it.port == 443) && it.rawPath.orEmpty() in setOf("", "/") && it.rawQuery == null && it.rawFragment == null
    } == true
    fun isDocument(value: String?): Boolean = uri(value)?.let {
        it.scheme == "https" && it.host == "appassets.androidplatform.net" && it.rawUserInfo == null &&
            (it.port == -1 || it.port == 443) && it.rawPath == "/assets/web/index.html" && it.rawQuery == null
    } == true
    fun acceptsMessage(origin: String?, mainFrame: Boolean, document: String?): Boolean = mainFrame && isOrigin(origin) && isDocument(document)
    fun isAsset(value: String?): Boolean = uri(value)?.let {
        it.scheme == "https" && it.host == "appassets.androidplatform.net" && it.rawUserInfo == null &&
            (it.port == -1 || it.port == 443) && it.rawPath.startsWith("/assets/web/") &&
            !it.rawPath.contains("%", true) && it.path.split('/').none { part -> part == ".." || part == "." }
    } == true

    data class Request(val id: String, val method: String, val params: JSONObject)
    fun parse(text: String): Request {
        require(text.length in 1..8192) { "请求过长。" }
        val json = JSONObject(text)
        require(json.keys().asSequence().all { it in setOf("id", "method", "params") }) { "请求字段无效。" }
        val id = json.get("id") as? String ?: error("请求编号无效。")
        require(Regex("[A-Za-z0-9_-]{1,80}").matches(id)) { "请求编号无效。" }
        val method = json.getString("method")
        require(method in methods) { "不支持此操作。" }
        val params = if (!json.has("params")) JSONObject() else json.getJSONObject("params")
        val keys = when (method) {
            "openCampusService" -> setOf("id")
            "openLearningTask" -> setOf("accountId", "courseId", "classId", "taskId")
            "openExternal" -> setOf("url")
            "getNotices" -> setOf("collegeId", "refresh")
            "openLife" -> setOf("provider")
            else -> emptySet()
        }
        require(params.keys().asSequence().all { it in keys }) { "操作参数无效。" }
        return Request(id, method, params)
    }
}
