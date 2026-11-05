package cn.cwnu.campus.loginverify

import androidx.core.net.toUri
import java.net.URI

internal data class LearningIdentity(val courseId: String, val classId: String, val accountKey: String)
internal data class LearningContext(val identity: LearningIdentity, val name: String)

internal object LearningPolicy {
    const val ENTRY = "https://i.chaoxing.com/base"
    private val navigationHosts = setOf("i.chaoxing.com", "passport2.chaoxing.com", "mooc1-1.chaoxing.com", "mooc2-ans.chaoxing.com", "mooc1.chaoxing.com")
    private fun trusted(url: String?): URI? = try {
        URI(url ?: "").takeIf { it.scheme == "https" && it.rawUserInfo == null && (it.port == -1 || it.port == 443) }
    } catch (_: Exception) { null }
    fun allowsNavigation(url: String?): Boolean = trusted(url)?.let { it.host in navigationHosts && it.rawPath != "/mooc-ans/mooc2/work/task" } ?: false
    fun allowsResource(url: String?): Boolean = trusted(url)?.let { it.host == "chaoxing.com" || it.host?.endsWith(".chaoxing.com") == true } ?: false
    fun isHome(url: String?): Boolean = trusted(url)?.let { it.host == "mooc2-ans.chaoxing.com" && it.rawPath == "/mooc2-ans/mycourse/stu" } ?: false
    fun isWorkList(url: String?): Boolean = trusted(url)?.let { it.host == "mooc1.chaoxing.com" && it.rawPath == "/mooc2/work/list" } ?: false
    fun isInteraction(url: String?): Boolean = trusted(url)?.let { it.host == "mooc1-1.chaoxing.com" && it.rawPath == "/visit/interaction" } ?: false
    fun isCourseEntry(url: String?): Boolean = trusted(url)?.let { it.host == "mooc1-1.chaoxing.com" && it.rawPath == "/mooc-ans/visit/stucoursemiddle" } ?: false
    fun isPreview(url: String?): Boolean = trusted(url)?.let {
        it.host == "mooc1.chaoxing.com" && it.rawPath == "/mooc-ans/mooc2/work/preview" && it.rawFragment == null &&
            url.orEmpty().toUri().getQueryParameters("enc").singleOrNull()?.isNotBlank() == true
    } ?: false
    fun allowsCapture(url: String?): Boolean = isHome(url) || isWorkList(url) || isInteraction(url) || trusted(url)?.let { it.host == "i.chaoxing.com" && it.rawPath == "/base" } == true
    fun identity(url: String?, home: Boolean = false): LearningIdentity? {
        if (!(if (home) isHome(url) || isCourseEntry(url) else isWorkList(url) || isTask(url) || isPreview(url))) return null
        return try {
            val uri = url.orEmpty().toUri()
            val names = if (home) listOf("courseid", "clazzid", "cpi") else listOf("courseId", "classId", "cpi")
            val values = names.map { key -> uri.getQueryParameters(key).singleOrNull()?.takeIf(::validId) ?: return null }
            LearningIdentity(values[0], values[1], values[2])
        } catch (_: Exception) { null }
    }
    fun isTask(url: String?): Boolean = trusted(url)?.let {
        it.host == "mooc1.chaoxing.com" && it.rawPath == "/mooc-ans/mooc2/work/task" && it.rawFragment == null &&
            listOf("answerId", "enc").all { key -> url.orEmpty().toUri().getQueryParameters(key).singleOrNull()?.let { value ->
                value.isNotBlank() && value.none { c -> c.code < 32 }
            } == true }
    } ?: false
    fun taskId(url: String?): String? = if (!isTask(url)) null else try {
        url.orEmpty().toUri().getQueryParameters("workId").singleOrNull()?.takeIf(::validId)
    } catch (_: Exception) { null }
    fun previewTaskId(url: String?): String? = if (!isPreview(url)) null else try {
        url.orEmpty().toUri().getQueryParameters("workId").singleOrNull()?.takeIf(::validId)
    } catch (_: Exception) { null }
    fun isSyncLink(value: String?): Boolean = try {
        URI(value ?: "").let { it.scheme == "cwnu" && it.host == "learning" && it.rawPath == "/sync" && it.rawUserInfo == null &&
            it.port == -1 && it.rawQuery == null && it.rawFragment == null }
    } catch (_: Exception) { false }
    fun validId(value: String): Boolean = value.length in 1..160 && value.none { it.code <= 32 }
}
