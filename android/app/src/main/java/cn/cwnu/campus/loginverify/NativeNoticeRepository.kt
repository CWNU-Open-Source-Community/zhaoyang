package cn.cwnu.campus.loginverify

import android.content.Context
import java.net.URI
import java.security.MessageDigest
import java.time.Instant
import java.time.LocalDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import org.jsoup.Jsoup
import java.io.ByteArrayInputStream
import java.util.concurrent.TimeUnit

/** Public notices use the packaged catalogue, never a URL supplied over the bridge. */
internal class NativeNoticeRepository(context: Context) {
    private val catalogue = JSONArray(context.assets.open("notice-sources.json").bufferedReader().use { it.readText() })
    private val sources = (0 until catalogue.length()).map { catalogue.getJSONObject(it) }
    private val http = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
        .connectTimeout(12, TimeUnit.SECONDS).readTimeout(12, TimeUnit.SECONDS).callTimeout(15, TimeUnit.SECONDS).build()

    fun catalogue(): JSONObject = JSONObject().put("sources", JSONArray(sources.map { source ->
        JSONObject().apply {
            listOf("id", "name", "kind", "url", "homepage").forEach { put(it, source.get(it)) }
            put("available", schoolUrl(source.optString("url")) != null)
        }
    }))

    suspend fun list(collegeId: String): JSONObject = coroutineScope {
        val academic = sources.first { it.getString("kind") == "academic" }
        val selected = mutableListOf(academic)
        if (collegeId.isNotEmpty()) selected += sources.firstOrNull { it.optString("id") == collegeId && it.optString("kind") == "college" }
            ?: throw IllegalArgumentException("请选择已支持的学院。")
        val feeds = selected.map { source -> async(Dispatchers.IO) { feed(source) } }.map { it.await() }
        val items = feeds.flatMap { it.first }.distinctBy { it.getString("id") }.sortedByDescending { it.optString("date") }
        JSONObject().put("items", JSONArray(items)).put("sources", JSONArray(feeds.map { it.second }))
            .put("updatedAt", feeds.mapNotNull { it.second.optString("updatedAt").takeIf { stamp -> stamp != "null" && stamp.isNotBlank() } }.maxOrNull() ?: JSONObject.NULL)
    }

    private fun feed(source: JSONObject): Pair<List<JSONObject>, JSONObject> {
        val items = mutableListOf<JSONObject>()
        var error: String? = null
        var updated: String? = null
        val columns = if (source.getString("kind") == "academic") listOf(source.getString("url"), "https://jwc.cwnu.edu.cn/index/gsgg.htm") else listOf(source.getString("url"))
        for (column in columns) {
            try {
                var address: String? = column
                repeat(2) {
                    if (address != null) {
                        val (html, url) = read(address!!)
                        val parsed = parse(html, source, url)
                        items += parsed.first
                        address = parsed.second
                    }
                }
                updated = Instant.now().toString()
            } catch (_: Exception) { error = "学校公告暂时无法更新，可稍后重试或查看原文。" }
        }
        val status = JSONObject().put("id", source.getString("id")).put("name", source.getString("name")).put("url", source.getString("url"))
            .put("state", if (error == null) "ready" else if (items.isEmpty()) "error" else "stale")
            .put("updatedAt", updated ?: JSONObject.NULL).put("message", error ?: JSONObject.NULL)
        return items to status
    }

    private fun read(initial: String): Pair<String, String> {
        var address = initial
        repeat(4) { redirect ->
            val url = requireNotNull(schoolUrl(address))
            http.newCall(Request.Builder().url(url.toString()).header("User-Agent", "Chaoyang-Notice-Reader/0.7 Android").header("Accept", "text/html").build()).execute().use { response ->
                if (response.code in setOf(301, 302, 303, 307, 308)) {
                    val next = schoolUrl(response.header("Location"), address)
                    check(redirect < 3 && next != null && next.host == url.host && next.scheme == "https")
                    address = next!!.toString()
                } else {
                    check(response.code == 200)
                    val body = checkNotNull(response.body)
                    check(body.contentLength() <= 2 * 1024 * 1024)
                    val bytes = body.byteStream().use { input ->
                        val output = java.io.ByteArrayOutputStream()
                        val buffer = ByteArray(8192)
                        while (true) {
                            val size = input.read(buffer); if (size < 0) break
                            check(output.size() + size <= 2 * 1024 * 1024); output.write(buffer, 0, size)
                        }
                        output.toByteArray()
                    }
                    val charset = body.contentType()?.charset()?.name()
                    return Jsoup.parse(ByteArrayInputStream(bytes), charset, address).outerHtml() to address
                }
            }
        }
        error("公告跳转过多。")
    }

    companion object {
        fun schoolUrl(raw: String?, base: String? = null): URI? = try {
            val url = if (base == null) URI(raw.orEmpty()) else URI(base).resolve(raw.orEmpty())
            url.takeIf { it.scheme == "https" && it.rawUserInfo == null && (it.port == -1 || it.port == 443) &&
                (it.host == "cwnu.edu.cn" || it.host?.endsWith(".cwnu.edu.cn") == true) }
        } catch (_: Exception) { null }
        private fun clean(value: String) = value.replace(Regex("\\s+"), " ").trim()
        fun date(value: String): String? = try {
            val match = Regex("(20\\d{2})\\s*[-/.年]\\s*(\\d{1,2})\\s*[-/.月]\\s*(\\d{1,2})(?:日|\\b)").find(clean(value)) ?: return null
            LocalDate.of(match.groupValues[1].toInt(), match.groupValues[2].toInt(), match.groupValues[3].toInt()).toString()
        } catch (_: Exception) { null }
        fun parse(html: String, source: JSONObject, address: String): Pair<List<JSONObject>, String?> {
            val document = Jsoup.parse(html, address)
            val items = linkedMapOf<String, JSONObject>()
            var candidates = 0
            var invalid = 0
            for (row in document.select(source.optString("selector", "li[id^=line_]"))) {
                val anchors = row.select("a[href]").filter { schoolUrl(it.attr("href"), address)?.path?.matches(Regex(".*/info/\\d+/\\d+\\.htm")) == true }
                if (anchors.isEmpty()) continue
                candidates++
                val anchor = anchors.firstOrNull { it.hasAttr("title") } ?: anchors.first()
                val url = schoolUrl(anchor.attr("href"), address)
                if (url == null || url.host != URI(source.getString("url")).host) { invalid++; continue }
                val format = source.optString("dateFormat")
                var date: String? = null
                if (format != "none") {
                    val selector = source.optString("dateSelector", "time,.date,.time,.time-fr,[class*=date],[class*=Date],span")
                    for (node in row.select(selector)) {
                        var value = clean(node.text())
                        if (format == "month-day-year") {
                            Regex("^(\\d{1,2})-(\\d{1,2})\\s*(20\\d{2})$").find(value)?.let { value = "${it.groupValues[3]}-${it.groupValues[1]}-${it.groupValues[2]}" }
                        }
                        date = date(value); if (date != null) break
                    }
                    if (date == null) date = date(row.clone().apply { select("a,script,style").remove() }.text())
                }
                val titleNode = if (source.has("titleSelector")) row.selectFirst(source.getString("titleSelector")) ?: anchor else anchor
                val copy = titleNode.clone().apply {
                    select("script,style,span.date,span.time,span.time-fr").remove()
                    select("span").filter { date(it.text()) != null }.forEach { it.remove() }
                }
                val attribute = clean(anchor.attr("title"))
                val title = if (attribute.isNotBlank() && !Regex("^(?:v\\.|\\$|\\{|<%)", RegexOption.IGNORE_CASE).containsMatchIn(attribute)) attribute else clean(copy.text())
                if (format != "none" && date == null || title.length !in 2..500) { invalid++; continue }
                val addressText = URI(url.scheme, url.authority, url.path, url.query, null).toString()
                val id = MessageDigest.getInstance("SHA-256").digest(addressText.toByteArray()).joinToString("") { "%02x".format(it) }.take(20)
                items[addressText] = JSONObject().put("id", "notice-$id").put("title", title).put("url", addressText).put("date", date ?: JSONObject.NULL)
                    .put("sourceId", source.getString("id")).put("source", source.getString("name")).put("kind", source.getString("kind"))
            }
            check(candidates > 0 && invalid == 0 && items.isNotEmpty()) { "公告栏目格式发生变化。" }
            val next = document.select("a[href]").firstNotNullOfOrNull { anchor ->
                if (!Regex("^(下一页|下页|下一頁|next)$", RegexOption.IGNORE_CASE).matches(clean(anchor.text()))) null
                else schoolUrl(anchor.attr("href"), address)?.takeIf { it.host == URI(source.getString("url")).host && it.path.endsWith(".htm") && !it.path.contains("/info/") && it.toString() != address }?.toString()
            }
            return items.values.toList() to next
        }
    }
}
